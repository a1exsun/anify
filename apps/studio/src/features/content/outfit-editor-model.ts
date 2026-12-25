import type { JsonObject, JsonValue } from './types'

export const OUTFIT_RARITIES = ['common', 'rare', 'epic', 'legendary'] as const

export type OutfitRecord = JsonObject & {
  id: string
}

export type OutfitCollection = {
  zh: OutfitRecord[]
  en: OutfitRecord[]
}

export type OutfitSharedPatch = Partial<{
  characterId: string | undefined
  thumbnail: string
  portrait: string | undefined
  live2d: string | undefined
  rarity: string
}>

export type OutfitLocalizedPatch = Partial<{
  name: string
  description: string
}>

type ParsedOutfitCollection =
  | { collection: OutfitCollection; error: null }
  | { collection: null; error: string }

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseLocaleOutfits(
  text: string,
  locale: 'Chinese' | 'English'
): OutfitRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} outfits JSON is invalid: ${message}`)
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} outfits must be a JSON array.`)
  }

  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry as JsonValue)) {
      throw new Error(`${locale} outfit ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} outfit ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} outfits contain duplicate id "${id}".`)
    }
    ids.add(id)
    return { ...entry, id }
  })
}

export function parseOutfitCollection(
  zhText: string,
  enText: string
): ParsedOutfitCollection {
  try {
    const zh = parseLocaleOutfits(zhText, 'Chinese')
    const en = parseLocaleOutfits(enText, 'English')
    const zhIds = zh.map((outfit) => outfit.id)
    const enIds = en.map((outfit) => outfit.id)
    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English outfits must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Outfits JSON is invalid.',
    }
  }
}

function nextOutfitId(outfits: OutfitRecord[]): string {
  const usedIds = new Set(outfits.map((outfit) => outfit.id))
  if (!usedIds.has('new-outfit')) return 'new-outfit'
  let suffix = 2
  while (usedIds.has(`new-outfit-${suffix}`)) suffix += 1
  return `new-outfit-${suffix}`
}

function emptyOutfit(id: string): OutfitRecord {
  return {
    id,
    name: '',
    description: '',
    thumbnail: '',
    rarity: 'common',
  }
}

export function addOutfitPair(collection: OutfitCollection): {
  collection: OutfitCollection
  id: string
} {
  const id = nextOutfitId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyOutfit(id)],
      en: [...collection.en, emptyOutfit(id)],
    },
  }
}

function applyPatch(
  outfit: OutfitRecord,
  patch: OutfitSharedPatch | OutfitLocalizedPatch
): OutfitRecord {
  const next = { ...outfit }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateOutfitPair(
  collection: OutfitCollection,
  id: string,
  patches: {
    shared?: OutfitSharedPatch
    zh?: OutfitLocalizedPatch
    en?: OutfitLocalizedPatch
  }
): OutfitCollection {
  return {
    zh: collection.zh.map((outfit) =>
      outfit.id === id
        ? applyPatch(applyPatch(outfit, patches.shared ?? {}), patches.zh ?? {})
        : outfit
    ),
    en: collection.en.map((outfit) =>
      outfit.id === id
        ? applyPatch(applyPatch(outfit, patches.shared ?? {}), patches.en ?? {})
        : outfit
    ),
  }
}

export function renameOutfitPair(
  collection: OutfitCollection,
  currentId: string,
  nextIdInput: string
): OutfitCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Outfit ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((outfit) => outfit.id === nextId)
  ) {
    throw new Error(`Outfit ID "${nextId}" already exists.`)
  }
  return {
    zh: collection.zh.map((outfit) =>
      outfit.id === currentId ? { ...outfit, id: nextId } : outfit
    ),
    en: collection.en.map((outfit) =>
      outfit.id === currentId ? { ...outfit, id: nextId } : outfit
    ),
  }
}

export function deleteOutfitPair(
  collection: OutfitCollection,
  id: string
): OutfitCollection {
  return {
    zh: collection.zh.filter((outfit) => outfit.id !== id),
    en: collection.en.filter((outfit) => outfit.id !== id),
  }
}
