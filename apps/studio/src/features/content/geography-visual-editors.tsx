import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import {
  addRealmPair,
  addRegionPair,
  deleteRealmPair,
  deleteRegionPair,
  FOG_STATES,
  normalizeMapCoordinate,
  renameRealmPair,
  renameRegionPair,
  updateRealmPair,
  updateRegionPair,
  type RealmCollection,
  type RealmLocalizedPatch,
  type RealmRecord,
  type RealmSharedPatch,
  type RegionCollection,
  type RegionLocalizedPatch,
  type RegionRecord,
  type RegionSharedPatch,
} from './geography-editor-model'

function optionalString(value: string): string | undefined {
  return value.trim() ? value.trim() : undefined
}

function nullableString(value: string): string | null {
  return value.trim() ? value.trim() : null
}

function parseStringList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    ),
  ]
}

function stringValue(record: RealmRecord | RegionRecord, key: string): string {
  return typeof record[key] === 'string' ? record[key] : ''
}

function ReferenceList({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  )
}

function Choice({
  value,
  options,
  allowEmpty,
  onChange,
}: {
  value: string
  options: readonly string[]
  allowEmpty?: boolean
  onChange: (value: string) => void
}) {
  const choices =
    value && !options.includes(value) ? [value, ...options] : options
  return (
    <select
      value={value}
      className='h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'
      onChange={(event) => onChange(event.target.value)}
    >
      {allowEmpty && <option value=''>Not set</option>}
      {choices.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

function ReferenceField({
  label,
  value,
  list,
  values,
  source,
  nullable,
  onChange,
}: {
  label: string
  value: string
  list: string
  values: string[]
  source: string
  nullable?: boolean
  onChange: (value: string) => void
}) {
  return (
    <Field label={label}>
      <Input
        list={list}
        value={value}
        className='font-mono'
        placeholder={nullable ? 'Optional' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && !values.includes(value) && (
        <p className='text-xs text-destructive'>Missing from {source}.</p>
      )}
    </Field>
  )
}

function BooleanField({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className='flex items-start gap-3 rounded-md border p-3'>
      <Checkbox
        id={`boolean-${label}`}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <div className='space-y-1'>
        <Label htmlFor={`boolean-${label}`}>{label}</Label>
        <p className='text-xs text-muted-foreground'>{description}</p>
      </div>
    </div>
  )
}

function MapCoordinates({
  mapX,
  mapY,
  onChange,
}: {
  mapX: number
  mapY: number
  onChange: (patch: { mapX?: number; mapY?: number }) => void
}) {
  return (
    <div className='grid gap-3 sm:grid-cols-2'>
      <Field label='Map X'>
        <Input
          type='number'
          step='any'
          value={mapX}
          onChange={(event) =>
            onChange({
              mapX: normalizeMapCoordinate(event.target.value, mapX),
            })
          }
        />
      </Field>
      <Field label='Map Y'>
        <Input
          type='number'
          step='any'
          value={mapY}
          onChange={(event) =>
            onChange({
              mapY: normalizeMapCoordinate(event.target.value, mapY),
            })
          }
        />
      </Field>
    </div>
  )
}

type RealmVisualEditorProps = {
  collection: RealmCollection
  areaIds: string[]
  actions?: ReactNode
  onChange: (collection: RealmCollection) => void
}

export function RealmVisualEditor({
  collection,
  areaIds,
  actions,
  onChange,
}: RealmVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((realm) => realm.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((realm) => realm.id === activeId)
  const zhRealm = index >= 0 ? collection.zh[index] : undefined
  const enRealm = index >= 0 ? collection.en[index] : undefined

  const addRealm = () => {
    const result = addRealmPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhRealm && enRealm) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={enRealm.name || zhRealm.name || zhRealm.id}
          id={zhRealm.id}
          actions={actions}
          backLabel='Back to realms'
          onBack={() => setSelectedId('')}
        />
        <RealmDetails
          key={activeId}
          collection={collection}
          zhRealm={zhRealm}
          enRealm={enRealm}
          areaIds={areaIds}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Realms'
      description='Manage top-level world geography and realm connectivity.'
      addLabel='Add Realm'
      rows={collection.zh.map((realm, realmIndex) => ({
        id: realm.id,
        title: collection.en[realmIndex].name || realm.name || realm.id,
        searchText: `${realm.description} ${collection.en[realmIndex].description}`,
        cells: {
          fog: stringValue(realm, 'fogState') || '—',
          accessible: realm.accessible ? 'Yes' : 'No',
          areas: realm.defaultAreaId || '—',
        },
      }))}
      columns={[
        { key: 'fog', label: 'Fog State', className: 'w-32' },
        { key: 'accessible', label: 'Accessible', className: 'w-28' },
        {
          key: 'areas',
          label: 'Default Area',
          className: 'w-28',
          hideable: true,
        },
      ]}
      actions={actions}
      emptyMessage='No realms yet. Add the first bilingual realm.'
      onAdd={addRealm}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteRealmPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteRealmPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function RealmDetails({
  collection,
  zhRealm,
  enRealm,
  areaIds,
  onChange,
  onSelect,
}: RealmVisualEditorProps & {
  zhRealm: RealmRecord
  enRealm: RealmRecord
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhRealm.id)
  const realmIds = collection.zh.map((realm) => realm.id)
  const iconPreview = resolveAnifyAssetUrl(zhRealm.icon)
  const changeShared = (patch: RealmSharedPatch) =>
    onChange(updateRealmPair(collection, zhRealm.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: RealmLocalizedPatch) =>
    onChange(updateRealmPair(collection, zhRealm.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameRealmPair(collection, zhRealm.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhRealm.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename realm.'
      )
    }
  }

  const remove = () => {
    onChange(deleteRealmPair(collection, zhRealm.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <ReferenceList id='realm-area-ids' values={areaIds} />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Realm details</CardTitle>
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
                    setIdDraft(zhRealm.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={zhRealm.name}
                enValue={enRealm.name}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={zhRealm.description}
                enValue={enRealm.description}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Fog state'>
              <Choice
                value={stringValue(zhRealm, 'fogState')}
                options={FOG_STATES}
                allowEmpty
                onChange={(fogState) =>
                  changeShared({ fogState: optionalString(fogState) })
                }
              />
            </Field>
            <BooleanField
              label='Accessible'
              description='Whether Engine allows entry into this realm.'
              checked={zhRealm.accessible}
              onChange={(accessible) => changeShared({ accessible })}
            />
            <Field
              label='Icon or image URL/path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                value={zhRealm.icon}
                placeholder='🌐 or anthromyth/img/.../icon.png'
                onChange={(event) => changeShared({ icon: event.target.value })}
                onBlur={() => {
                  const normalized = normalizeAnifyAssetUrl(zhRealm.icon)
                  if (normalized !== zhRealm.icon) {
                    changeShared({ icon: normalized })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {iconPreview ? (
                <img
                  src={iconPreview}
                  alt='Realm icon preview'
                  className='max-h-20 max-w-full object-contain'
                />
              ) : zhRealm.icon ? (
                <span className='text-4xl'>{zhRealm.icon}</span>
              ) : (
                <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                  <ImageIcon className='size-4' /> No icon preview
                </div>
              )}
            </div>
            <ReferenceField
              label='Default area ID'
              value={zhRealm.defaultAreaId ?? ''}
              list='realm-area-ids'
              values={areaIds}
              source='Areas'
              nullable
              onChange={(defaultAreaId) =>
                changeShared({ defaultAreaId: nullableString(defaultAreaId) })
              }
            />
            <Field label='Connected realm IDs' className='md:col-span-2'>
              <Textarea
                value={zhRealm.connectedRealms.join('\n')}
                className='min-h-24 font-mono text-xs'
                placeholder='one Realm ID per line'
                onChange={(event) =>
                  changeShared({
                    connectedRealms: parseStringList(event.target.value),
                  })
                }
              />
              {zhRealm.connectedRealms.some((id) => !realmIds.includes(id)) && (
                <p className='text-xs text-destructive'>
                  One or more IDs are missing from Realms.
                </p>
              )}
            </Field>
            <div className='md:col-span-2'>
              <MapCoordinates
                mapX={zhRealm.mapX}
                mapY={zhRealm.mapY}
                onChange={changeShared}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Access requirements</CardTitle>
        </CardHeader>
        <CardContent>
          <BilingualField
            label='Requirements'
            required={Boolean(
              zhRealm.requirements.length || enRealm.requirements.length
            )}
            multiline
            zhValue={zhRealm.requirements.join('\n')}
            enValue={enRealm.requirements.join('\n')}
            zhPlaceholder='每行一条要求'
            enPlaceholder='One requirement per line'
            onZhChange={(requirements) =>
              changeLocalized('zh', {
                requirements: parseStringList(requirements),
              })
            }
            onEnChange={(requirements) =>
              changeLocalized('en', {
                requirements: parseStringList(requirements),
              })
            }
          />
        </CardContent>
      </Card>
    </div>
  )
}

type RegionVisualEditorProps = {
  collection: RegionCollection
  realmIds: string[]
  areaIds: string[]
  actions?: ReactNode
  onChange: (collection: RegionCollection) => void
}

export function RegionVisualEditor({
  collection,
  realmIds,
  areaIds,
  actions,
  onChange,
}: RegionVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((region) => region.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((region) => region.id === activeId)
  const zhRegion = index >= 0 ? collection.zh[index] : undefined
  const enRegion = index >= 0 ? collection.en[index] : undefined

  const addRegion = () => {
    const result = addRegionPair(collection, realmIds[0] ?? 'realm-id')
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhRegion && enRegion) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={enRegion.name || zhRegion.name || zhRegion.id}
          id={zhRegion.id}
          actions={actions}
          backLabel='Back to regions'
          onBack={() => setSelectedId('')}
        />
        <RegionDetails
          key={activeId}
          collection={collection}
          zhRegion={zhRegion}
          enRegion={enRegion}
          realmIds={realmIds}
          areaIds={areaIds}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Regions'
      description='Manage regions, realm membership, and map state.'
      addLabel='Add Region'
      rows={collection.zh.map((region, regionIndex) => ({
        id: region.id,
        title: collection.en[regionIndex].name || region.name || region.id,
        searchText: `${region.description} ${collection.en[regionIndex].description}`,
        cells: {
          realm: region.realmId || '—',
          fog: stringValue(region, 'fogState') || '—',
          unlocked: region.unlocked ? 'Yes' : 'No',
        },
      }))}
      columns={[
        { key: 'realm', label: 'Realm', className: 'w-40' },
        { key: 'fog', label: 'Fog State', className: 'w-32' },
        {
          key: 'unlocked',
          label: 'Unlocked',
          className: 'w-28',
          hideable: true,
        },
      ]}
      actions={actions}
      emptyMessage='No regions yet. Add the first bilingual region.'
      onAdd={addRegion}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteRegionPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteRegionPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function RegionDetails({
  collection,
  zhRegion,
  enRegion,
  realmIds,
  areaIds,
  onChange,
  onSelect,
}: RegionVisualEditorProps & {
  zhRegion: RegionRecord
  enRegion: RegionRecord
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhRegion.id)
  const changeShared = (patch: RegionSharedPatch) =>
    onChange(updateRegionPair(collection, zhRegion.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: RegionLocalizedPatch) =>
    onChange(updateRegionPair(collection, zhRegion.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameRegionPair(collection, zhRegion.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhRegion.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename region.'
      )
    }
  }

  const remove = () => {
    onChange(deleteRegionPair(collection, zhRegion.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <ReferenceList id='region-realm-ids' values={realmIds} />
      <ReferenceList id='region-area-ids' values={areaIds} />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Region details</CardTitle>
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
                    setIdDraft(zhRegion.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={zhRegion.name}
                enValue={enRegion.name}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required={Boolean(
                  stringValue(zhRegion, 'description') ||
                  stringValue(enRegion, 'description')
                )}
                multiline
                zhValue={stringValue(zhRegion, 'description')}
                enValue={stringValue(enRegion, 'description')}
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
            <Field label='Fog state'>
              <Choice
                value={stringValue(zhRegion, 'fogState')}
                options={FOG_STATES}
                allowEmpty
                onChange={(fogState) =>
                  changeShared({ fogState: optionalString(fogState) })
                }
              />
            </Field>
            <BooleanField
              label='Unlocked'
              description='Whether this region is currently available.'
              checked={zhRegion.unlocked}
              onChange={(unlocked) => changeShared({ unlocked })}
            />
            <ReferenceField
              label='Realm ID'
              value={zhRegion.realmId}
              list='region-realm-ids'
              values={realmIds}
              source='Realms'
              onChange={(realmId) => changeShared({ realmId })}
            />
            <ReferenceField
              label='Default area ID'
              value={zhRegion.defaultAreaId ?? ''}
              list='region-area-ids'
              values={areaIds}
              source='Areas'
              nullable
              onChange={(defaultAreaId) =>
                changeShared({ defaultAreaId: nullableString(defaultAreaId) })
              }
            />
            <div className='md:col-span-2'>
              <MapCoordinates
                mapX={zhRegion.mapX}
                mapY={zhRegion.mapY}
                onChange={changeShared}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Access requirements</CardTitle>
        </CardHeader>
        <CardContent>
          <BilingualField
            label='Requirements'
            required={Boolean(
              zhRegion.requirements.length || enRegion.requirements.length
            )}
            multiline
            zhValue={zhRegion.requirements.join('\n')}
            enValue={enRegion.requirements.join('\n')}
            zhPlaceholder='每行一条要求'
            enPlaceholder='One requirement per line'
            onZhChange={(requirements) =>
              changeLocalized('zh', {
                requirements: parseStringList(requirements),
              })
            }
            onEnChange={(requirements) =>
              changeLocalized('en', {
                requirements: parseStringList(requirements),
              })
            }
          />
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
