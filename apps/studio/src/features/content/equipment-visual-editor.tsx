import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Plus, Trash2 } from 'lucide-react'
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
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import {
  addEquipmentPair,
  deleteEquipmentPair,
  EQUIPMENT_LEVEL_RANGE,
  EQUIPMENT_STAT_NAMES,
  EQUIPMENT_STAT_RANGE,
  normalizeEquipmentLevel,
  normalizeEquipmentStatValue,
  renameEquipmentPair,
  updateEquipmentPair,
  type EquipmentCollection,
  type EquipmentRecord,
  type EquipmentSharedPatch,
  type EquipmentStatRecord,
} from './equipment-editor-model'
import { ITEM_RARITIES, ITEM_TYPES } from './item-editor-model'

type EquipmentVisualEditorProps = {
  collection: EquipmentCollection
  actions?: ReactNode
  onChange: (collection: EquipmentCollection) => void
}

function stringValue(
  equipment: EquipmentRecord,
  key: string,
  fallback = ''
): string {
  return typeof equipment[key] === 'string' ? equipment[key] : fallback
}

function numberValue(
  equipment: EquipmentRecord,
  key: string,
  fallback: number
): number {
  return typeof equipment[key] === 'number' ? equipment[key] : fallback
}

export function EquipmentVisualEditor({
  collection,
  actions,
  onChange,
}: EquipmentVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((equipment) => equipment.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeSelectedId = ids.includes(selectedId) ? selectedId : ''

  const selectedIndex = collection.zh.findIndex(
    (equipment) => equipment.id === activeSelectedId
  )
  const zhEquipment =
    selectedIndex >= 0 ? collection.zh[selectedIndex] : undefined
  const enEquipment =
    selectedIndex >= 0 ? collection.en[selectedIndex] : undefined

  const addEquipment = () => {
    const result = addEquipmentPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhEquipment && enEquipment) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={
            stringValue(enEquipment, 'name') ||
            stringValue(zhEquipment, 'name') ||
            zhEquipment.id
          }
          id={zhEquipment.id}
          actions={actions}
          backLabel='Back to equipment'
          onBack={() => setSelectedId('')}
        />
        <EquipmentDetails
          key={activeSelectedId}
          collection={collection}
          zhEquipment={zhEquipment}
          enEquipment={enEquipment}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Equipment'
      description='Manage wearable equipment, levels, and stat bonuses.'
      addLabel='Add Equipment'
      rows={collection.zh.map((equipment, index) => ({
        id: equipment.id,
        title:
          stringValue(collection.en[index], 'name') ||
          stringValue(equipment, 'name') ||
          equipment.id,
        searchText: `${stringValue(equipment, 'description')} ${stringValue(collection.en[index], 'description')}`,
        cells: {
          type: stringValue(equipment, 'type') || '—',
          rarity: stringValue(equipment, 'rarity') || '—',
          level: `Lv. ${numberValue(equipment, 'level', 1)}`,
        },
      }))}
      columns={[
        { key: 'type', label: 'Type', className: 'w-32' },
        { key: 'rarity', label: 'Rarity', className: 'w-32' },
        { key: 'level', label: 'Level', className: 'w-24', hideable: true },
      ]}
      actions={actions}
      emptyMessage='No equipment yet. Add the first bilingual equipment entry.'
      onAdd={addEquipment}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteEquipmentPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteEquipmentPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function EquipmentDetails({
  collection,
  zhEquipment,
  enEquipment,
  onChange,
  onSelect,
}: {
  collection: EquipmentCollection
  zhEquipment: EquipmentRecord
  enEquipment: EquipmentRecord
  onChange: (collection: EquipmentCollection) => void
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhEquipment.id)
  const icon = stringValue(zhEquipment, 'icon')
  const iconPreviewUrl = resolveAnifyAssetUrl(icon)
  const stats = zhEquipment.stats
  const usedStatNames = new Set(stats.map((stat) => stat.name))
  const nextStatName = EQUIPMENT_STAT_NAMES.find(
    (name) => !usedStatNames.has(name)
  )

  const changeShared = (patch: EquipmentSharedPatch) => {
    onChange(updateEquipmentPair(collection, zhEquipment.id, { shared: patch }))
  }

  const changeLocalized = (
    locale: 'zh' | 'en',
    patch: { name?: string; description?: string }
  ) => {
    onChange(
      updateEquipmentPair(collection, zhEquipment.id, { [locale]: patch })
    )
  }

  const commitId = () => {
    try {
      const next = renameEquipmentPair(collection, zhEquipment.id, idDraft)
      const nextId = idDraft.trim()
      onChange(next)
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhEquipment.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename equipment.'
      )
    }
  }

  const updateStats = (nextStats: EquipmentStatRecord[]) => {
    changeShared({ stats: nextStats })
  }

  const deleteEquipment = () => {
    onChange(deleteEquipmentPair(collection, zhEquipment.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Equipment details</CardTitle>
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={deleteEquipment}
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
                    setIdDraft(zhEquipment.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhEquipment, 'name')}
                enValue={stringValue(enEquipment, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={stringValue(zhEquipment, 'description')}
                enValue={stringValue(enEquipment, 'description')}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Type'>
              <Select
                value={stringValue(zhEquipment, 'type', 'weapon')}
                onValueChange={(type) => changeShared({ type })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label='Rarity'>
              <Select
                value={stringValue(zhEquipment, 'rarity', 'common')}
                onValueChange={(rarity) => changeShared({ rarity })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_RARITIES.map((rarity) => (
                    <SelectItem key={rarity} value={rarity}>
                      {rarity}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label='Icon URL or Anify Assets path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                placeholder='anthromyth/img/equipments/普通长剑.png'
                value={icon}
                onChange={(event) => changeShared({ icon: event.target.value })}
                onBlur={() => {
                  const normalizedIcon = normalizeAnifyAssetUrl(icon)
                  if (normalizedIcon !== icon) {
                    changeShared({ icon: normalizedIcon })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {iconPreviewUrl ? (
                <img
                  src={iconPreviewUrl}
                  alt='Equipment icon preview'
                  className='max-h-16 max-w-full object-contain'
                />
              ) : (
                <ImageIcon className='size-4 text-muted-foreground' />
              )}
            </div>
            <Field label='Required level'>
              <Input
                type='number'
                min={EQUIPMENT_LEVEL_RANGE.min}
                max={EQUIPMENT_LEVEL_RANGE.max}
                step={1}
                value={numberValue(zhEquipment, 'level', 1)}
                onChange={(event) =>
                  changeShared({
                    level: normalizeEquipmentLevel(event.target.value),
                  })
                }
              />
            </Field>
          </div>

          <div className='space-y-3 rounded-md border p-3'>
            <div className='flex items-center justify-between gap-3'>
              <div>
                <Label>Stats</Label>
                <p className='text-xs text-muted-foreground'>
                  Engine-supported values range from {EQUIPMENT_STAT_RANGE.min}{' '}
                  to {EQUIPMENT_STAT_RANGE.max}.
                </p>
              </div>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={!nextStatName}
                onClick={() => {
                  if (!nextStatName) return
                  updateStats([
                    ...stats,
                    { name: nextStatName, value: EQUIPMENT_STAT_RANGE.min },
                  ])
                }}
              >
                <Plus className='size-4' /> Add stat
              </Button>
            </div>

            {stats.length === 0 ? (
              <p className='rounded-md border border-dashed p-3 text-sm text-muted-foreground'>
                No stat bonuses.
              </p>
            ) : (
              <div className='space-y-2'>
                {stats.map((stat, index) => (
                  <div
                    key={`${stat.name}-${index}`}
                    className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2'
                  >
                    <Select
                      value={stat.name}
                      onValueChange={(name) =>
                        updateStats(
                          stats.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, name } : entry
                          )
                        )
                      }
                    >
                      <SelectTrigger className='w-full'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EQUIPMENT_STAT_NAMES.filter(
                          (name) =>
                            name === stat.name || !usedStatNames.has(name)
                        ).map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      aria-label={`${stat.name} value`}
                      type='number'
                      min={EQUIPMENT_STAT_RANGE.min}
                      max={EQUIPMENT_STAT_RANGE.max}
                      step={1}
                      value={stat.value}
                      onChange={(event) =>
                        updateStats(
                          stats.map((entry, entryIndex) =>
                            entryIndex === index
                              ? {
                                  ...entry,
                                  value: normalizeEquipmentStatValue(
                                    event.target.value
                                  ),
                                }
                              : entry
                          )
                        )
                      }
                    />
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      aria-label={`Delete ${stat.name} stat`}
                      onClick={() =>
                        updateStats(
                          stats.filter(
                            (_entry, entryIndex) => entryIndex !== index
                          )
                        )
                      }
                    >
                      <Trash2 className='size-4' />
                    </Button>
                  </div>
                ))}
              </div>
            )}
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
