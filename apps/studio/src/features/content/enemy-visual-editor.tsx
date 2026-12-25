import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  addEnemyPair,
  deleteEnemyPair,
  ENEMY_ATTRIBUTE_NAMES,
  ENEMY_RANGES,
  normalizeDropChance,
  normalizeEnemyInteger,
  renameEnemyPair,
  updateEnemyPair,
  type EnemyCollection,
  type EnemyLocalizedPatch,
  type EnemyRecord,
  type EnemySharedPatch,
} from './enemy-editor-model'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'

type EnemyVisualEditorProps = {
  collection: EnemyCollection
  catalogIds: string[]
  abilityIds: string[]
  actions?: ReactNode
  onChange: (collection: EnemyCollection) => void
}

function stringValue(enemy: EnemyRecord, key: string): string {
  return typeof enemy[key] === 'string' ? enemy[key] : ''
}

function numberValue(
  enemy: EnemyRecord,
  key: string,
  fallback: number
): number {
  return typeof enemy[key] === 'number' ? enemy[key] : fallback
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

export function EnemyVisualEditor({
  collection,
  catalogIds,
  abilityIds,
  actions,
  onChange,
}: EnemyVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((enemy) => enemy.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((enemy) => enemy.id === activeId)
  const zhEnemy = index >= 0 ? collection.zh[index] : undefined
  const enEnemy = index >= 0 ? collection.en[index] : undefined

  const addEnemy = () => {
    const result = addEnemyPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhEnemy && enEnemy) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={
            stringValue(enEnemy, 'name') ||
            stringValue(zhEnemy, 'name') ||
            zhEnemy.id
          }
          id={zhEnemy.id}
          actions={actions}
          backLabel='Back to enemies'
          onBack={() => setSelectedId('')}
        />
        <EnemyDetails
          key={activeId}
          collection={collection}
          zhEnemy={zhEnemy}
          enEnemy={enEnemy}
          catalogIds={catalogIds}
          abilityIds={abilityIds}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Enemies'
      description='Manage enemy definitions, combat attributes, and drops.'
      addLabel='Add Enemy'
      rows={collection.zh.map((enemy, enemyIndex) => ({
        id: enemy.id,
        title:
          stringValue(collection.en[enemyIndex], 'name') ||
          stringValue(enemy, 'name') ||
          enemy.id,
        searchText: `${stringValue(enemy, 'description')} ${stringValue(collection.en[enemyIndex], 'description')}`,
        cells: {
          level: `Lv. ${numberValue(enemy, 'level', 1)}`,
          abilities: Array.isArray(enemy.abilities)
            ? enemy.abilities.length
            : 0,
          drops: Array.isArray(enemy.drops) ? enemy.drops.length : 0,
        },
      }))}
      columns={[
        { key: 'level', label: 'Level', className: 'w-24' },
        {
          key: 'abilities',
          label: 'Abilities',
          className: 'w-28',
          hideable: true,
        },
        { key: 'drops', label: 'Drops', className: 'w-24', hideable: true },
      ]}
      actions={actions}
      emptyMessage='No enemies yet. Add the first bilingual enemy.'
      onAdd={addEnemy}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteEnemyPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteEnemyPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function EnemyDetails({
  collection,
  zhEnemy,
  enEnemy,
  catalogIds,
  abilityIds,
  onChange,
  onSelect,
}: {
  collection: EnemyCollection
  zhEnemy: EnemyRecord
  enEnemy: EnemyRecord
  catalogIds: string[]
  abilityIds: string[]
  onChange: (collection: EnemyCollection) => void
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhEnemy.id)
  const portrait = stringValue(zhEnemy, 'portrait')
  const previewUrl = resolveAnifyAssetUrl(portrait)
  const changeShared = (patch: EnemySharedPatch) =>
    onChange(updateEnemyPair(collection, zhEnemy.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: EnemyLocalizedPatch) =>
    onChange(updateEnemyPair(collection, zhEnemy.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameEnemyPair(collection, zhEnemy.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhEnemy.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename enemy.'
      )
    }
  }

  const remove = () => {
    onChange(deleteEnemyPair(collection, zhEnemy.id))
  }

  const updateDrop = (
    dropIndex: number,
    patch: { itemId?: string; chance?: number }
  ) => {
    changeShared({
      drops: zhEnemy.drops.map((drop, index) =>
        index === dropIndex ? { ...drop, ...patch } : drop
      ),
    })
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <datalist id='enemy-catalog-ids'>
        {catalogIds.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Enemy profile</CardTitle>
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-5'>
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
                    setIdDraft(zhEnemy.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhEnemy, 'name')}
                enValue={stringValue(enEnemy, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={stringValue(zhEnemy, 'description')}
                enValue={stringValue(enEnemy, 'description')}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field
              label='Portrait URL or Anify Assets path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                value={portrait}
                placeholder='anthromyth/img/enemy/corrupted-forest-wolf/1.png'
                onChange={(event) =>
                  changeShared({
                    portrait: optionalString(event.target.value),
                  })
                }
                onBlur={() => {
                  const normalized = normalizeAnifyAssetUrl(portrait)
                  if (normalized !== portrait) {
                    changeShared({ portrait: optionalString(normalized) })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt='Enemy portrait preview'
                  className='max-h-20 max-w-full object-contain'
                />
              ) : (
                <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                  <ImageIcon className='size-4' /> No portrait preview
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Combat</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            {(
              [
                ['Level', 'level', ENEMY_RANGES.level],
                ['Health', 'health', ENEMY_RANGES.health],
                ['Experience reward', 'experience', ENEMY_RANGES.experience],
                ['Gold reward', 'gold', ENEMY_RANGES.gold],
              ] as const
            ).map(([label, key, range]) => (
              <Field key={key} label={label}>
                <Input
                  type='number'
                  min={range.min}
                  max={range.max}
                  step={1}
                  value={numberValue(zhEnemy, key, range.min)}
                  onChange={(event) =>
                    changeShared({
                      [key]: normalizeEnemyInteger(event.target.value, range),
                    })
                  }
                />
              </Field>
            ))}
            <Field label='Ability IDs' className='md:col-span-2 xl:col-span-4'>
              <Textarea
                value={zhEnemy.abilities.join('\n')}
                className='min-h-24 font-mono text-xs'
                placeholder='one Grimoire ability ID per line'
                onChange={(event) =>
                  changeShared({
                    abilities: parseReferenceList(event.target.value),
                  })
                }
              />
              {zhEnemy.abilities.some((id) => !abilityIds.includes(id)) && (
                <p className='text-xs text-destructive'>
                  One or more IDs are missing from Grimoire.
                </p>
              )}
            </Field>
          </div>
          <div className='space-y-3 rounded-md border p-3'>
            <div>
              <Label>Attributes</Label>
              <p className='text-xs text-muted-foreground'>
                The five canonical Engine character attributes.
              </p>
            </div>
            <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-5'>
              {ENEMY_ATTRIBUTE_NAMES.map((name) => (
                <Field key={name} label={name}>
                  <Input
                    type='number'
                    step={1}
                    value={zhEnemy.attributes[name]}
                    onChange={(event) =>
                      changeShared({
                        attributes: {
                          ...zhEnemy.attributes,
                          [name]: normalizeEnemyInteger(event.target.value, {
                            min: Number.MIN_SAFE_INTEGER,
                            max: Number.MAX_SAFE_INTEGER,
                          }),
                        },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <div>
            <CardTitle className='text-base'>Drops</CardTitle>
            <p className='mt-1 text-xs text-muted-foreground'>
              Chance uses Engine probability values from 0 to 1.
            </p>
          </div>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() =>
              changeShared({
                drops: [
                  ...zhEnemy.drops,
                  { itemId: catalogIds[0] ?? 'item-id', chance: 0.1 },
                ],
              })
            }
          >
            <Plus className='size-4' /> Add drop
          </Button>
        </CardHeader>
        <CardContent className='space-y-3'>
          {zhEnemy.drops.length === 0 ? (
            <p className='rounded-md border border-dashed p-4 text-sm text-muted-foreground'>
              No item drops.
            </p>
          ) : (
            zhEnemy.drops.map((drop, index) => (
              <div
                key={index}
                className='grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto]'
              >
                <Field label='Item ID'>
                  <Input
                    list='enemy-catalog-ids'
                    className='font-mono'
                    value={drop.itemId}
                    onChange={(event) =>
                      updateDrop(index, { itemId: event.target.value.trim() })
                    }
                  />
                  {drop.itemId && !catalogIds.includes(drop.itemId) && (
                    <p className='text-xs text-destructive'>
                      Missing from Items/Equipment.
                    </p>
                  )}
                </Field>
                <Field label='Chance'>
                  <Input
                    type='number'
                    min={0}
                    max={1}
                    step={0.01}
                    value={drop.chance}
                    onChange={(event) =>
                      updateDrop(index, {
                        chance: normalizeDropChance(event.target.value),
                      })
                    }
                  />
                </Field>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  aria-label={`Delete drop ${drop.itemId}`}
                  onClick={() =>
                    changeShared({
                      drops: zhEnemy.drops.filter(
                        (_, dropIndex) => dropIndex !== index
                      ),
                    })
                  }
                >
                  <Trash2 className='size-4' />
                </Button>
              </div>
            ))
          )}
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
