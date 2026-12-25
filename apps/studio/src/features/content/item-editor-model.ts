import { parseActionRule, type ActionRuleRecord } from './grimoire-editor-model'
import type { JsonObject, JsonValue } from './types'

export const ITEM_TYPES = [
  'weapon',
  'armor',
  'accessory',
  'helm',
  'boots',
  'gloves',
  'consumable',
  'material',
  'quest',
  'other',
] as const

export const ITEM_RARITIES = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
] as const

export const ITEM_PRICE_RANGE = {
  min: 1,
  max: 999_999,
} as const

export type ItemRecord = JsonObject & {
  id: string
  useAction?: ActionRuleRecord
}

export type ItemCollection = {
  zh: ItemRecord[]
  en: ItemRecord[]
}

type ItemSharedPatch = Partial<{
  type: string
  rarity: string
  icon: string
  stackable: boolean
  maxStack: number
  price: number | undefined
  useAction: ActionRuleRecord | undefined
}>

type ItemLocalizedPatch = Partial<{
  name: string
  description: string
}>

type ParsedItemCollection =
  | { collection: ItemCollection; error: null }
  | { collection: null; error: string }

export function normalizeItemPrice(input: string): number | undefined {
  if (!input.trim()) return undefined
  const value = Number(input)
  if (!Number.isFinite(value)) return ITEM_PRICE_RANGE.min
  return Math.min(
    ITEM_PRICE_RANGE.max,
    Math.max(ITEM_PRICE_RANGE.min, Math.trunc(value))
  )
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseLocaleItems(text: string, locale: 'Chinese' | 'English') {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} items JSON is invalid: ${message}`)
  }

  if (!Array.isArray(value)) {
    throw new Error(`${locale} items must be a JSON array.`)
  }

  const items: ItemRecord[] = []
  const ids = new Set<string>()
  for (const [index, entry] of value.entries()) {
    if (!isJsonObject(entry as JsonValue)) {
      throw new Error(`${locale} item ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} item ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} items contain duplicate id "${id}".`)
    }
    ids.add(id)
    const item: ItemRecord = { ...entry, id }
    const useAction = parseActionRule(
      entry.useAction,
      `${locale} item ${index + 1}.useAction`
    )
    if (useAction) item.useAction = useAction
    items.push(item)
  }
  return items
}

export function parseItemCollection(
  zhText: string,
  enText: string
): ParsedItemCollection {
  try {
    const zh = parseLocaleItems(zhText, 'Chinese')
    const en = parseLocaleItems(enText, 'English')
    const zhIds = zh.map((item) => item.id)
    const enIds = en.map((item) => item.id)

    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English items must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }

    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error: error instanceof Error ? error.message : 'Items JSON is invalid.',
    }
  }
}

function nextItemId(items: ItemRecord[]): string {
  const usedIds = new Set(items.map((item) => item.id))
  if (!usedIds.has('new-item')) return 'new-item'
  let suffix = 2
  while (usedIds.has(`new-item-${suffix}`)) suffix += 1
  return `new-item-${suffix}`
}

function emptyItem(id: string): ItemRecord {
  return {
    id,
    name: '',
    type: 'consumable',
    rarity: 'common',
    icon: '',
    description: '',
    stackable: false,
    maxStack: 100,
  }
}

export function addItemPair(collection: ItemCollection): {
  collection: ItemCollection
  id: string
} {
  const id = nextItemId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyItem(id)],
      en: [...collection.en, emptyItem(id)],
    },
  }
}

function patchSharedItem(item: ItemRecord, patch: ItemSharedPatch): ItemRecord {
  const next = { ...item }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

function patchLocalizedItem(
  item: ItemRecord,
  patch: ItemLocalizedPatch
): ItemRecord {
  return { ...item, ...patch }
}

export function updateItemPair(
  collection: ItemCollection,
  id: string,
  patches: {
    shared?: ItemSharedPatch
    zh?: ItemLocalizedPatch
    en?: ItemLocalizedPatch
  }
): ItemCollection {
  return {
    zh: collection.zh.map((item) =>
      item.id === id
        ? patchLocalizedItem(
            patchSharedItem(item, patches.shared ?? {}),
            patches.zh ?? {}
          )
        : item
    ),
    en: collection.en.map((item) =>
      item.id === id
        ? patchLocalizedItem(
            patchSharedItem(item, patches.shared ?? {}),
            patches.en ?? {}
          )
        : item
    ),
  }
}

export function renameItemPair(
  collection: ItemCollection,
  currentId: string,
  nextIdInput: string
): ItemCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Item ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((item) => item.id === nextId)
  ) {
    throw new Error(`Item ID "${nextId}" already exists.`)
  }

  return {
    zh: collection.zh.map((item) =>
      item.id === currentId ? { ...item, id: nextId } : item
    ),
    en: collection.en.map((item) =>
      item.id === currentId ? { ...item, id: nextId } : item
    ),
  }
}

export function deleteItemPair(
  collection: ItemCollection,
  id: string
): ItemCollection {
  return {
    zh: collection.zh.filter((item) => item.id !== id),
    en: collection.en.filter((item) => item.id !== id),
  }
}
