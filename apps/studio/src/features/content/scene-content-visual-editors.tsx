import { useMemo, useState, type ReactNode } from 'react'
import { Cuboid, ImageIcon, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import {
  addSceneCatalogPair,
  addScenePair,
  deleteSceneCatalogPair,
  deleteScenePair,
  finiteInput,
  renameSceneCatalogPair,
  renameScenePair,
  SCENE_CATALOG_TYPES,
  updateSceneCatalogPair,
  updateScenePair,
  type SceneCatalogCollection,
  type SceneCatalogLocalizedPatch,
  type SceneCatalogRecord,
  type SceneCatalogSharedPatch,
  type SceneCollection,
  type SceneLocalizedPatch,
  type SceneRecord,
  type SceneSharedPatch,
} from './scene-content-editor-model'

function stringValue(record: Record<string, unknown>, key: string): string {
  return typeof record[key] === 'string' ? record[key] : ''
}

function numberValue(
  record: Record<string, unknown>,
  key: string
): number | '' {
  return typeof record[key] === 'number' ? record[key] : ''
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value : undefined
}

function optionalNumber(value: string): number | undefined {
  return value.trim() ? finiteInput(value) : undefined
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}

export function SceneVisualEditor({
  collection,
  gaussianDisabled,
  onSelectedIdChange,
  onOpenGaussian,
  actions,
  onChange,
}: {
  collection: SceneCollection
  selectedId: string
  gaussianDisabled: boolean
  onSelectedIdChange: (id: string) => void
  onOpenGaussian: () => void
  actions?: ReactNode
  onChange: (collection: SceneCollection) => void
}) {
  const ids = useMemo(() => Object.keys(collection.zh).sort(), [collection.zh])
  const [editingId, setEditingId] = useState('')
  const activeId = ids.includes(editingId) ? editingId : ''
  const zhScene = collection.zh[activeId]
  const enScene = collection.en[activeId]

  const selectScene = (id: string) => {
    setEditingId(id)
    onSelectedIdChange(id)
  }

  const add = () => {
    const result = addScenePair(collection)
    onChange(result.collection)
    selectScene(result.id)
  }

  if (zhScene && enScene) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={zhScene.name || enScene.name || zhScene.id}
          id={zhScene.id}
          actions={actions}
          backLabel='Back to scenes'
          onBack={() => setEditingId('')}
        />
        <SceneDetails
          key={activeId}
          collection={collection}
          zh={zhScene}
          en={enScene}
          onChange={onChange}
          onSelect={selectScene}
          gaussianDisabled={gaussianDisabled}
          onOpenGaussian={onOpenGaussian}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Scenes'
      description='Manage Engine scenes, spawn settings, walls, and interactions.'
      addLabel='Add Scene'
      rows={ids.map((id) => {
        const scene = collection.zh[id]
        const english = collection.en[id]
        return {
          id,
          title: english.name || scene.name || id,
          searchText: `${stringValue(scene, 'description')} ${stringValue(english, 'description')}`,
          cells: {
            walls: scene.walls.length,
            interactions: scene.interactionPoints.length,
            splat: scene.splatUrl || '—',
          },
        }
      })}
      columns={[
        { key: 'walls', label: 'Walls', className: 'w-24' },
        { key: 'interactions', label: 'Interactions', className: 'w-28' },
        {
          key: 'splat',
          label: 'Gaussian Splat',
          hideable: true,
          cellClassName: 'max-w-80 truncate',
        },
      ]}
      actions={actions}
      emptyMessage='No scenes yet. Add the first bilingual scene.'
      onAdd={add}
      onOpen={selectScene}
      onDelete={(id) => onChange(deleteScenePair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteScenePair(current, id),
            collection
          )
        )
      }
    />
  )
}

function SceneDetails({
  collection,
  zh,
  en,
  onChange,
  onSelect,
  gaussianDisabled,
  onOpenGaussian,
}: {
  collection: SceneCollection
  zh: SceneRecord
  en: SceneRecord
  onChange: (collection: SceneCollection) => void
  onSelect: (id: string) => void
  gaussianDisabled: boolean
  onOpenGaussian: () => void
}) {
  const [idDraft, setIdDraft] = useState(zh.id)
  const changeShared = (patch: SceneSharedPatch) =>
    onChange(updateScenePair(collection, zh.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: SceneLocalizedPatch) =>
    onChange(updateScenePair(collection, zh.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameScenePair(collection, zh.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zh.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename scene.'
      )
    }
  }

  const remove = () => {
    onChange(deleteScenePair(collection, zh.id))
  }

  const spawn = zh.spawnPosition
  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-start justify-between gap-3'>
          <div>
            <CardTitle className='text-base'>Scene details</CardTitle>
            <p className='mt-1 text-xs text-muted-foreground'>
              Use Gaussian editor for walls and interaction points.
            </p>
          </div>
          <div className='flex gap-2'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={gaussianDisabled}
              title={
                gaussianDisabled
                  ? 'Save the current form changes before opening Gaussian editor.'
                  : undefined
              }
              onClick={onOpenGaussian}
            >
              <Cuboid className='size-4' /> Gaussian editor
            </Button>
            <Button
              type='button'
              size='sm'
              variant='destructive'
              onClick={remove}
            >
              <Trash2 className='size-4' /> Delete
            </Button>
          </div>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='Scene ID' className='md:col-span-2'>
              <Input
                value={idDraft}
                className='font-mono'
                onChange={(event) => setIdDraft(event.target.value)}
                onBlur={commitId}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') {
                    setIdDraft(zh.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={zh.name}
                enValue={en.name}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required={Boolean(
                  stringValue(zh, 'description') ||
                  stringValue(en, 'description')
                )}
                multiline
                zhValue={stringValue(zh, 'description')}
                enValue={stringValue(en, 'description')}
                onZhChange={(description) =>
                  changeLocalized('zh', {
                    description: optionalString(description),
                  })
                }
                onEnChange={(description) =>
                  changeLocalized('en', {
                    description: optionalString(description),
                  })
                }
              />
            </div>
            <Field label='Floor Y'>
              <Input
                type='number'
                step='any'
                value={zh.floorY}
                onChange={(event) =>
                  changeShared({
                    floorY: finiteInput(event.target.value, zh.floorY),
                  })
                }
              />
            </Field>
            <Field label='Ambient light (optional)'>
              <Input
                type='number'
                step='any'
                value={numberValue(zh, 'ambientLight')}
                onChange={(event) =>
                  changeShared({
                    ambientLight: optionalNumber(event.target.value),
                  })
                }
              />
            </Field>
            {(['x', 'y', 'z'] as const).map((axis) => (
              <Field key={axis} label={`Spawn ${axis.toUpperCase()}`}>
                <Input
                  type='number'
                  step='any'
                  value={spawn[axis]}
                  onChange={(event) =>
                    changeShared({
                      spawnPosition: {
                        ...spawn,
                        [axis]: finiteInput(event.target.value, spawn[axis]),
                      },
                    })
                  }
                />
              </Field>
            ))}
            <Field label='Spawn rotation (optional)'>
              <Input
                type='number'
                step='any'
                value={numberValue(zh, 'spawnRotation')}
                onChange={(event) =>
                  changeShared({
                    spawnRotation: optionalNumber(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Camera height (optional)'>
              <Input
                type='number'
                step='any'
                value={numberValue(zh, 'cameraHeight')}
                onChange={(event) =>
                  changeShared({
                    cameraHeight: optionalNumber(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Ground Y (optional)'>
              <Input
                type='number'
                step='any'
                value={numberValue(zh, 'groundY')}
                onChange={(event) =>
                  changeShared({ groundY: optionalNumber(event.target.value) })
                }
              />
            </Field>
            <Field label='Skybox (optional)' className='md:col-span-2'>
              <Input
                value={stringValue(zh, 'skybox')}
                onChange={(event) =>
                  changeShared({ skybox: optionalString(event.target.value) })
                }
              />
            </Field>
            <Field
              label='Gaussian splat URL'
              className='md:col-span-2 xl:col-span-4'
            >
              <Input
                value={zh.splatUrl}
                placeholder='/r2/gs/example_500k.spz'
                onChange={(event) =>
                  changeShared({ splatUrl: event.target.value })
                }
              />
            </Field>
          </div>
          <div className='grid gap-3 text-xs text-muted-foreground sm:grid-cols-2'>
            <p className='rounded-md border bg-muted/30 p-3'>
              Walls: <span className='font-mono'>{zh.walls.length}</span>
            </p>
            <p className='rounded-md border bg-muted/30 p-3'>
              Interaction points:{' '}
              <span className='font-mono'>{zh.interactionPoints.length}</span>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function SceneCatalogVisualEditor({
  collection,
  actions,
  sceneIds,
  gaussianDisabled,
  onOpenGaussian,
  onChange,
}: {
  collection: SceneCatalogCollection
  actions?: ReactNode
  sceneIds: string[]
  gaussianDisabled: boolean
  onOpenGaussian: (sceneId: string) => void
  onChange: (collection: SceneCatalogCollection) => void
}) {
  const ids = useMemo(() => collection.zh.map(({ id }) => id), [collection.zh])
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex(({ id }) => id === activeId)
  const zh = collection.zh[index]
  const en = collection.en[index]
  const add = () => {
    const result = addSceneCatalogPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }
  if (zh && en) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={en.name || zh.name || zh.id}
          id={zh.id}
          actions={actions}
          backLabel='Back to scene catalog'
          onBack={() => setSelectedId('')}
        />
        <SceneCatalogDetails
          sceneIds={sceneIds}
          gaussianDisabled={gaussianDisabled}
          onOpenGaussian={onOpenGaussian}
          key={activeId}
          collection={collection}
          zh={zh}
          en={en}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Scene Catalog'
      description='Manage reusable scene assets and catalog metadata.'
      addLabel='Add Catalog Scene'
      rows={collection.zh.map((entry, index) => ({
        id: entry.id,
        title: collection.en[index]?.name || entry.name || entry.id,
        searchText: `${stringValue(entry, 'description')} ${stringValue(collection.en[index], 'description')}`,
        cells: {
          type: entry.type || '—',
          thumbnail: entry.thumbnail || '—',
        },
      }))}
      columns={[
        { key: 'type', label: 'Type', className: 'w-32' },
        {
          key: 'thumbnail',
          label: 'Thumbnail',
          hideable: true,
          cellClassName: 'max-w-80 truncate',
        },
      ]}
      actions={actions}
      emptyMessage='No catalog scenes yet.'
      onAdd={add}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteSceneCatalogPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteSceneCatalogPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function SceneCatalogDetails({
  collection,
  sceneIds,
  gaussianDisabled,
  onOpenGaussian,
  zh,
  en,
  onChange,
  onSelect,
}: {
  collection: SceneCatalogCollection
  sceneIds: string[]
  gaussianDisabled: boolean
  onOpenGaussian: (sceneId: string) => void
  zh: SceneCatalogRecord
  en: SceneCatalogRecord
  onChange: (collection: SceneCatalogCollection) => void
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zh.id)
  const preview = resolveAnifyAssetUrl(zh.thumbnail)
  const changeShared = (patch: SceneCatalogSharedPatch) =>
    onChange(updateSceneCatalogPair(collection, zh.id, { shared: patch }))
  const changeLocalized = (
    locale: 'zh' | 'en',
    patch: SceneCatalogLocalizedPatch
  ) => onChange(updateSceneCatalogPair(collection, zh.id, { [locale]: patch }))
  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameSceneCatalogPair(collection, zh.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zh.id)
      toast.error(
        error instanceof Error
          ? error.message
          : 'Unable to rename catalog scene.'
      )
    }
  }
  const remove = () => {
    onChange(deleteSceneCatalogPair(collection, zh.id))
  }
  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-start justify-between gap-3'>
          <CardTitle className='text-base'>Catalog scene details</CardTitle>
          <Button
            type='button'
            variant='outline'
            disabled={gaussianDisabled || !sceneIds.includes(zh.sceneId)}
            onClick={() => onOpenGaussian(zh.sceneId)}
          >
            Gaussian editor
          </Button>
          <Button
            type='button'
            size='sm'
            variant='destructive'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='Catalog ID' className='md:col-span-2'>
              <Input
                value={idDraft}
                className='font-mono'
                onChange={(event) => setIdDraft(event.target.value)}
                onBlur={commitId}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') {
                    setIdDraft(zh.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={zh.name}
                enValue={en.name}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={zh.description}
                enValue={en.description}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Type'>
              <select
                value={zh.type}
                className='h-9 w-full rounded-md border bg-background px-3 text-sm'
                onChange={(event) => changeShared({ type: event.target.value })}
              >
                {!SCENE_CATALOG_TYPES.includes(
                  zh.type as (typeof SCENE_CATALOG_TYPES)[number]
                ) && <option value={zh.type}>{zh.type}</option>}
                {SCENE_CATALOG_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label='Unlocked'>
              <div className='flex h-9 items-center gap-2'>
                <Switch
                  checked={zh.isUnlocked}
                  onCheckedChange={(isUnlocked) => changeShared({ isUnlocked })}
                />
                <span className='text-sm text-muted-foreground'>
                  {zh.isUnlocked ? 'Yes' : 'No'}
                </span>
              </div>
            </Field>
            <Field
              label='Thumbnail URL or Anify Assets path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                value={zh.thumbnail}
                placeholder='/r2/gs/example.png'
                onChange={(event) =>
                  changeShared({ thumbnail: event.target.value })
                }
                onBlur={() => {
                  const normalized = normalizeAnifyAssetUrl(zh.thumbnail)
                  if (normalized !== zh.thumbnail)
                    changeShared({ thumbnail: normalized })
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {preview ? (
                <img
                  src={preview}
                  alt=''
                  className='max-h-24 max-w-full rounded object-contain'
                />
              ) : (
                <ImageIcon className='size-7 text-muted-foreground' />
              )}
            </div>
            <Field
              label='Scene definition'
              className='md:col-span-2 xl:col-span-4'
            >
              <select
                aria-label='Scene definition'
                value={zh.sceneId}
                className='h-9 w-full rounded-md border bg-background px-3 text-sm'
                onChange={(event) =>
                  changeShared({ sceneId: event.target.value })
                }
              >
                <option value=''>Select a scene</option>
                {sceneIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <p className='text-xs text-muted-foreground'>
                Asset and camera settings come from this scene. Edit them with
                Gaussian editor.
              </p>
            </Field>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
