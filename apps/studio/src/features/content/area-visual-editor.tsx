import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  addAreaPair,
  AREA_TYPES,
  deleteAreaPair,
  normalizeAreaInteger,
  renameAreaPair,
  updateAreaPair,
  type AreaCollection,
  type AreaLocalizedPatch,
  type AreaRecord,
  type AreaSharedPatch,
} from './area-editor-model'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'

type AreaVisualEditorProps = {
  collection: AreaCollection
  realmIds: string[]
  regionIds: string[]
  actions?: ReactNode
  onChange: (collection: AreaCollection) => void
}

function stringValue(area: AreaRecord, key: string, fallback = ''): string {
  return typeof area[key] === 'string' ? area[key] : fallback
}

function numberValue(area: AreaRecord, key: string, fallback: number): number {
  return typeof area[key] === 'number' ? area[key] : fallback
}

function booleanValue(
  area: AreaRecord,
  key: string,
  fallback: boolean
): boolean {
  return typeof area[key] === 'boolean' ? area[key] : fallback
}

function stringListValue(area: AreaRecord, key: string): string[] {
  const value = area[key]
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value : undefined
}

function parseReferenceList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    ),
  ]
}

export function AreaVisualEditor({
  collection,
  realmIds,
  regionIds,
  actions,
  onChange,
}: AreaVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((area) => area.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((area) => area.id === activeId)
  const zhArea = index >= 0 ? collection.zh[index] : undefined
  const enArea = index >= 0 ? collection.en[index] : undefined

  const addArea = () => {
    const result = addAreaPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhArea && enArea) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={
            stringValue(enArea, 'name') ||
            stringValue(zhArea, 'name') ||
            zhArea.id
          }
          id={zhArea.id}
          actions={actions}
          backLabel='Back to areas'
          onBack={() => setSelectedId('')}
        />
        <AreaDetails
          key={activeId}
          collection={collection}
          zhArea={zhArea}
          enArea={enArea}
          realmIds={realmIds}
          regionIds={regionIds}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Locations'
      description='Manage world locations and their geographic relationships.'
      addLabel='Add Location'
      rows={collection.zh.map((area, areaIndex) => ({
        id: area.id,
        title:
          stringValue(collection.en[areaIndex], 'name') ||
          stringValue(area, 'name') ||
          area.id,
        searchText: `${stringValue(area, 'type')} ${stringValue(area, 'realmId')} ${stringValue(area, 'regionId')} ${stringValue(area, 'scene')}`,
        cells: {
          type: stringValue(area, 'type') || '—',
          realm: stringValue(area, 'realmId') || '—',
          region: stringValue(area, 'regionId') || '—',
        },
      }))}
      columns={[
        { key: 'type', label: 'Type', className: 'w-32' },
        { key: 'realm', label: 'Realm', hideable: true },
        { key: 'region', label: 'Region', hideable: true },
      ]}
      actions={actions}
      emptyMessage='No locations yet. Add the first bilingual location.'
      onAdd={addArea}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteAreaPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteAreaPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function AreaDetails({
  collection,
  zhArea,
  enArea,
  realmIds,
  regionIds,
  onChange,
  onSelect,
}: {
  collection: AreaCollection
  zhArea: AreaRecord
  enArea: AreaRecord
  realmIds: string[]
  regionIds: string[]
  onChange: (collection: AreaCollection) => void
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhArea.id)
  const backgroundUrl = stringValue(zhArea, 'backgroundUrl')
  const backgroundPreviewUrl = resolveAnifyAssetUrl(backgroundUrl)
  const changeShared = (patch: AreaSharedPatch) =>
    onChange(updateAreaPair(collection, zhArea.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: AreaLocalizedPatch) =>
    onChange(updateAreaPair(collection, zhArea.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameAreaPair(collection, zhArea.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhArea.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename area.'
      )
    }
  }

  const remove = () => {
    onChange(deleteAreaPair(collection, zhArea.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <datalist id='area-realm-ids'>
        {realmIds.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <datalist id='area-region-ids'>
        {regionIds.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Location details</CardTitle>
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='ID' className='md:col-span-2'>
              <Input
                value={idDraft}
                className='font-mono'
                onChange={(event) => setIdDraft(event.target.value)}
                onBlur={commitId}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') {
                    setIdDraft(zhArea.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhArea, 'name')}
                enValue={stringValue(enArea, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <Field label='Type'>
              <Select
                value={stringValue(zhArea, 'type', 'town')}
                onValueChange={(type) => changeShared({ type })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AREA_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label='Unlocked'>
              <div className='flex h-9 items-center gap-2'>
                <Switch
                  checked={booleanValue(zhArea, 'unlocked', true)}
                  onCheckedChange={(unlocked) => changeShared({ unlocked })}
                />
                <span className='text-sm text-muted-foreground'>
                  {booleanValue(zhArea, 'unlocked', true) ? 'Yes' : 'No'}
                </span>
              </div>
            </Field>
            {(['mapX', 'mapY', 'dangerLevel'] as const).map((key) => (
              <Field key={key} label={key}>
                <Input
                  type='number'
                  step={1}
                  min={key === 'dangerLevel' ? 0 : undefined}
                  value={numberValue(
                    zhArea,
                    key,
                    key === 'dangerLevel' ? 1 : 0
                  )}
                  onChange={(event) =>
                    changeShared({
                      [key]: Math.max(
                        key === 'dangerLevel' ? 0 : -Number.MAX_SAFE_INTEGER,
                        normalizeAreaInteger(event.target.value)
                      ),
                    })
                  }
                />
              </Field>
            ))}
            <Field label='Icon'>
              <Input
                value={stringValue(zhArea, 'icon')}
                placeholder='🏙️ or image URL'
                onChange={(event) => changeShared({ icon: event.target.value })}
              />
            </Field>
            <Field label='Level range'>
              <Input
                value={stringValue(zhArea, 'levelRange')}
                placeholder='1-12'
                onChange={(event) =>
                  changeShared({
                    levelRange: optionalString(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Scene ID'>
              <Input
                value={stringValue(zhArea, 'scene')}
                onChange={(event) =>
                  changeShared({ scene: optionalString(event.target.value) })
                }
              />
            </Field>
            <Field label='Realm ID'>
              <Input
                list='area-realm-ids'
                value={stringValue(zhArea, 'realmId')}
                onChange={(event) =>
                  changeShared({ realmId: optionalString(event.target.value) })
                }
              />
              {stringValue(zhArea, 'realmId') &&
                !realmIds.includes(stringValue(zhArea, 'realmId')) && (
                  <p className='text-xs text-destructive'>
                    Missing from Realms.
                  </p>
                )}
            </Field>
            <Field label='Region ID'>
              <Input
                list='area-region-ids'
                value={stringValue(zhArea, 'regionId')}
                onChange={(event) =>
                  changeShared({ regionId: optionalString(event.target.value) })
                }
              />
              {stringValue(zhArea, 'regionId') &&
                !regionIds.includes(stringValue(zhArea, 'regionId')) && (
                  <p className='text-xs text-destructive'>
                    Missing from Regions.
                  </p>
                )}
            </Field>
            <Field
              label='Background URL or Anify Assets path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                value={backgroundUrl}
                placeholder='anthromyth/img/background/example.png'
                onChange={(event) =>
                  changeShared({
                    backgroundUrl: optionalString(event.target.value),
                  })
                }
                onBlur={() => {
                  const normalized = normalizeAnifyAssetUrl(backgroundUrl)
                  if (normalized !== backgroundUrl) {
                    changeShared({ backgroundUrl: optionalString(normalized) })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {backgroundPreviewUrl ? (
                <img
                  src={backgroundPreviewUrl}
                  alt='Area background preview'
                  className='max-h-20 max-w-full object-contain'
                />
              ) : (
                <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                  <ImageIcon className='size-4' /> No background preview
                </div>
              )}
            </div>
            {[
              ['Shop item IDs (towns only)', 'shopItemIds'],
              ['Connected area IDs', 'connectedAreas'],
              ['Encounter enemy IDs', 'encounterEnemyIds'],
            ].map(([label, key]) => (
              <Field key={key} label={label} className='md:col-span-2'>
                <Textarea
                  value={stringListValue(zhArea, key).join('\n')}
                  className='min-h-20 font-mono text-xs'
                  placeholder='one ID per line'
                  onChange={(event) => {
                    const values = parseReferenceList(event.target.value)
                    changeShared({
                      [key]:
                        key === 'encounterEnemyIds' && values.length === 0
                          ? undefined
                          : values,
                    })
                  }}
                />
              </Field>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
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
