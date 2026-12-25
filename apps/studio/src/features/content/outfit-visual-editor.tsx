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
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import { Live2dAssetField } from './live2d-asset-field'
import {
  addOutfitPair,
  deleteOutfitPair,
  OUTFIT_RARITIES,
  renameOutfitPair,
  updateOutfitPair,
  type OutfitCollection,
  type OutfitLocalizedPatch,
  type OutfitRecord,
  type OutfitSharedPatch,
} from './outfit-editor-model'

type OutfitVisualEditorProps = {
  collection: OutfitCollection
  actions?: ReactNode
  onChange: (collection: OutfitCollection) => void
}

function stringValue(outfit: OutfitRecord, key: string, fallback = ''): string {
  return typeof outfit[key] === 'string' ? outfit[key] : fallback
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value : undefined
}

export function OutfitVisualEditor({
  collection,
  actions,
  onChange,
}: OutfitVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((outfit) => outfit.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((outfit) => outfit.id === activeId)
  const zhOutfit = index >= 0 ? collection.zh[index] : undefined
  const enOutfit = index >= 0 ? collection.en[index] : undefined

  const addOutfit = () => {
    const result = addOutfitPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhOutfit && enOutfit) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={
            stringValue(enOutfit, 'name') ||
            stringValue(zhOutfit, 'name') ||
            zhOutfit.id
          }
          id={zhOutfit.id}
          actions={actions}
          backLabel='Back to outfits'
          onBack={() => setSelectedId('')}
        />
        <OutfitDetails
          key={activeId}
          collection={collection}
          zhOutfit={zhOutfit}
          enOutfit={enOutfit}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Outfits'
      description='Manage character outfit images and descriptions.'
      addLabel='Add Outfit'
      rows={collection.zh.map((outfit, outfitIndex) => ({
        id: outfit.id,
        title:
          stringValue(collection.en[outfitIndex], 'name') ||
          stringValue(outfit, 'name') ||
          outfit.id,
        searchText: `${stringValue(outfit, 'description')} ${stringValue(collection.en[outfitIndex], 'description')}`,
        cells: {
          rarity: stringValue(outfit, 'rarity') || '—',
          character: stringValue(outfit, 'characterId') || '—',
        },
      }))}
      columns={[
        { key: 'rarity', label: 'Rarity', className: 'w-32' },
        { key: 'character', label: 'Character', hideable: true },
      ]}
      actions={actions}
      emptyMessage='No outfits yet. Add the first bilingual outfit.'
      onAdd={addOutfit}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteOutfitPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteOutfitPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function OutfitDetails({
  collection,
  zhOutfit,
  enOutfit,
  onChange,
  onSelect,
}: {
  collection: OutfitCollection
  zhOutfit: OutfitRecord
  enOutfit: OutfitRecord
  onChange: (collection: OutfitCollection) => void
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhOutfit.id)
  const thumbnail = stringValue(zhOutfit, 'thumbnail')
  const portrait = stringValue(zhOutfit, 'portrait')
  const changeShared = (patch: OutfitSharedPatch) =>
    onChange(updateOutfitPair(collection, zhOutfit.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: OutfitLocalizedPatch) =>
    onChange(updateOutfitPair(collection, zhOutfit.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameOutfitPair(collection, zhOutfit.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhOutfit.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename outfit.'
      )
    }
  }

  const remove = () => {
    onChange(deleteOutfitPair(collection, zhOutfit.id))
  }

  const imageField = (
    label: string,
    key: 'thumbnail' | 'portrait',
    value: string
  ) => {
    const previewUrl = resolveAnifyAssetUrl(value)
    return (
      <>
        <Field label={label} className='md:col-span-2 xl:col-span-3'>
          <Input
            value={value}
            placeholder='anthromyth/img/character/example.png'
            onChange={(event) =>
              changeShared({
                [key]:
                  key === 'portrait'
                    ? optionalString(event.target.value)
                    : event.target.value,
              })
            }
            onBlur={() => {
              const normalized = normalizeAnifyAssetUrl(value)
              if (normalized !== value) {
                changeShared({
                  [key]:
                    key === 'portrait'
                      ? optionalString(normalized)
                      : normalized,
                })
              }
            }}
          />
        </Field>
        <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${key} preview`}
              className='max-h-20 max-w-full object-contain'
            />
          ) : (
            <div className='flex items-center gap-2 text-xs text-muted-foreground'>
              <ImageIcon className='size-4' /> No preview
            </div>
          )}
        </div>
      </>
    )
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Outfit details</CardTitle>
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent>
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
                    setIdDraft(zhOutfit.id)
                    event.currentTarget.blur()
                  }
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhOutfit, 'name')}
                enValue={stringValue(enOutfit, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={stringValue(zhOutfit, 'description')}
                enValue={stringValue(enOutfit, 'description')}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Character ID'>
              <Input
                value={stringValue(zhOutfit, 'characterId')}
                onChange={(event) =>
                  changeShared({
                    characterId: optionalString(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Rarity'>
              <Select
                value={stringValue(zhOutfit, 'rarity', 'common')}
                onValueChange={(rarity) => changeShared({ rarity })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OUTFIT_RARITIES.map((rarity) => (
                    <SelectItem key={rarity} value={rarity}>
                      {rarity}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {imageField(
              'Thumbnail URL or Anify Assets path',
              'thumbnail',
              thumbnail
            )}
            <Live2dAssetField
              value={stringValue(zhOutfit, 'live2d')}
              onChange={(value) =>
                changeShared({ live2d: optionalString(value) })
              }
            />
            {imageField(
              'Portrait URL or Anify Assets path',
              'portrait',
              portrait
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
