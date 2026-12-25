import { useEffect, useMemo, useState, type ReactNode } from 'react'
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
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import { ActionEditor } from './grimoire-visual-editor'
import {
  addItemPair,
  deleteItemPair,
  ITEM_PRICE_RANGE,
  ITEM_RARITIES,
  ITEM_TYPES,
  normalizeItemPrice,
  renameItemPair,
  updateItemPair,
  type ItemCollection,
  type ItemRecord,
} from './item-editor-model'

type ItemsVisualEditorProps = {
  collection: ItemCollection
  actions?: ReactNode
  onChange: (collection: ItemCollection) => void
}

function stringValue(item: ItemRecord, key: string, fallback = ''): string {
  return typeof item[key] === 'string' ? item[key] : fallback
}

export function ItemsVisualEditor({
  collection,
  actions,
  onChange,
}: ItemsVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((item) => item.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const [idDraft, setIdDraft] = useState(selectedId)

  useEffect(() => {
    if (!selectedId || ids.includes(selectedId)) return
    setSelectedId('')
  }, [ids, selectedId])

  useEffect(() => {
    setIdDraft(selectedId)
  }, [selectedId])

  const zhItem = collection.zh.find((item) => item.id === selectedId)
  const enItem = collection.en.find((item) => item.id === selectedId)

  const changeShared = (
    patch: Parameters<typeof updateItemPair>[2]['shared']
  ) => {
    if (!selectedId) return
    onChange(updateItemPair(collection, selectedId, { shared: patch }))
  }

  const changeLocalized = (
    locale: 'zh' | 'en',
    patch: Parameters<typeof updateItemPair>[2]['zh']
  ) => {
    if (!selectedId) return
    onChange(updateItemPair(collection, selectedId, { [locale]: patch }))
  }

  const addItem = () => {
    const result = addItemPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  const commitId = () => {
    if (!selectedId || idDraft === selectedId) return
    try {
      const renamed = renameItemPair(collection, selectedId, idDraft)
      onChange(renamed)
      setSelectedId(idDraft.trim())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Invalid item ID.')
      setIdDraft(selectedId)
    }
  }

  const removeItem = () => {
    if (!selectedId) return
    onChange(deleteItemPair(collection, selectedId))
  }

  const icon = zhItem ? stringValue(zhItem, 'icon') : ''
  const iconPreviewUrl = resolveAnifyAssetUrl(icon)
  const stackable = zhItem?.stackable === true

  if (!zhItem || !enItem) {
    return (
      <EntityCollectionList
        title='Items'
        description='Manage inventory items and their gameplay behavior.'
        addLabel='Add Item'
        rows={collection.zh.map((item, index) => ({
          id: item.id,
          title:
            stringValue(collection.en[index], 'name') ||
            stringValue(item, 'name') ||
            item.id,
          searchText: `${stringValue(item, 'description')} ${stringValue(collection.en[index], 'description')}`,
          cells: {
            type: stringValue(item, 'type') || '—',
            rarity: stringValue(item, 'rarity') || '—',
            price: typeof item.price === 'number' ? item.price : '—',
          },
        }))}
        columns={[
          { key: 'type', label: 'Type', className: 'w-32' },
          { key: 'rarity', label: 'Rarity', className: 'w-32' },
          { key: 'price', label: 'Price', className: 'w-24', hideable: true },
        ]}
        actions={actions}
        emptyMessage='No items yet. Add the first bilingual item.'
        onAdd={addItem}
        onOpen={setSelectedId}
        onDelete={(id) => onChange(deleteItemPair(collection, id))}
        onDeleteMany={(deleteIds) =>
          onChange(
            deleteIds.reduce(
              (current, id) => deleteItemPair(current, id),
              collection
            )
          )
        }
      />
    )
  }

  return (
    <div className='min-w-0 space-y-4'>
      <EntityEditorHeader
        title={
          stringValue(enItem, 'name') ||
          stringValue(zhItem, 'name') ||
          zhItem.id
        }
        id={zhItem.id}
        actions={actions}
        backLabel='Back to items'
        onBack={() => setSelectedId('')}
      />
      <div className='space-y-4'>
        <BilingualRequirement />
        <Card>
          <CardHeader className='flex flex-row items-center justify-between'>
            <CardTitle className='text-base'>Item details</CardTitle>
            <Button variant='destructive' size='sm' onClick={removeItem}>
              <Trash2 className='size-4' /> Delete
            </Button>
          </CardHeader>
          <CardContent className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
            <Field label='ID'>
              <Input
                value={idDraft}
                onBlur={commitId}
                onChange={(event) => setIdDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-3'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhItem, 'name')}
                enValue={stringValue(enItem, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-3'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={stringValue(zhItem, 'description')}
                enValue={stringValue(enItem, 'description')}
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
                value={stringValue(zhItem, 'type', 'other')}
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
                value={stringValue(zhItem, 'rarity', 'common')}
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
              className='md:col-span-2'
            >
              <Input
                placeholder='anthromyth/img/items/初级治疗药水.png'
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
                  alt='Item icon preview'
                  className='max-h-16 max-w-full object-contain'
                />
              ) : (
                <ImageIcon className='size-4 text-muted-foreground' />
              )}
            </div>
            <Field label='Max stack (fixed)'>
              <Input type='number' value={stackable ? 100 : 1} disabled />
            </Field>
            <Field label='Price (optional)'>
              <Input
                type='number'
                min={ITEM_PRICE_RANGE.min}
                max={ITEM_PRICE_RANGE.max}
                step={1}
                placeholder='Not for sale'
                value={typeof zhItem.price === 'number' ? zhItem.price : ''}
                onChange={(event) =>
                  changeShared({
                    price: normalizeItemPrice(event.target.value),
                  })
                }
              />
            </Field>
            <div className='flex items-center justify-between rounded-md border px-3 py-2'>
              <div>
                <Label htmlFor='item-stackable'>Stackable</Label>
                <p className='text-xs text-muted-foreground'>
                  Once enabled, stacking cannot be disabled.
                </p>
              </div>
              <Switch
                id='item-stackable'
                checked={stackable}
                disabled={stackable}
                onCheckedChange={(checked) =>
                  changeShared({
                    stackable: checked,
                    maxStack: 100,
                  })
                }
              />
            </div>
          </CardContent>
        </Card>

        <ActionEditor
          action={zhItem.useAction}
          onChange={(useAction) => changeShared({ useAction })}
        />
      </div>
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
  children: React.ReactNode
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}
