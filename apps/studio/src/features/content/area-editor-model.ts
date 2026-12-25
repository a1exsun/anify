import type { JsonObject, JsonValue } from './types'

export const AREA_TYPES = ['town', 'adventure'] as const

export type AreaRecord = JsonObject & {
  id: string
}

export type AreaCollection = {
  zh: AreaRecord[]
  en: AreaRecord[]
}

export type AreaSharedPatch = Partial<{
  type: string
  mapX: number
  mapY: number
  icon: string
  dangerLevel: number
  levelRange: string | undefined
  backgroundUrl: string | undefined
  shopItemIds: string[]
  connectedAreas: string[]
  unlocked: boolean
  realmId: string | undefined
  regionId: string | undefined
  encounterEnemyIds: string[] | undefined
}>

export type AreaLocalizedPatch = Partial<{
  name: string
}>

type ParsedAreaCollection =
  | { collection: AreaCollection; error: null }
  | { collection: null; error: string }

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseLocaleAreas(
  text: string,
  locale: 'Chinese' | 'English'
): AreaRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} areas JSON is invalid: ${message}`)
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} areas must be a JSON array.`)
  }

  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry as JsonValue)) {
      throw new Error(`${locale} area ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} area ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} areas contain duplicate id "${id}".`)
    }
    ids.add(id)
    return { ...entry, id }
  })
}

export function parseAreaCollection(
  zhText: string,
  enText: string
): ParsedAreaCollection {
  try {
    const zh = parseLocaleAreas(zhText, 'Chinese')
    const en = parseLocaleAreas(enText, 'English')
    const zhIds = zh.map((area) => area.id)
    const enIds = en.map((area) => area.id)
    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English areas must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error: error instanceof Error ? error.message : 'Areas JSON is invalid.',
    }
  }
}

export function normalizeAreaInteger(input: string, fallback = 0): number {
  const value = Number(input)
  return Number.isFinite(value) ? Math.trunc(value) : fallback
}

function nextAreaId(areas: AreaRecord[]): string {
  const usedIds = new Set(areas.map((area) => area.id))
  if (!usedIds.has('new-area')) return 'new-area'
  let suffix = 2
  while (usedIds.has(`new-area-${suffix}`)) suffix += 1
  return `new-area-${suffix}`
}

function emptyArea(id: string): AreaRecord {
  return {
    id,
    name: '',
    type: 'town',
    mapX: 0,
    mapY: 0,
    icon: '',
    dangerLevel: 1,
    connectedAreas: [],
    unlocked: true,
  }
}

export function addAreaPair(collection: AreaCollection): {
  collection: AreaCollection
  id: string
} {
  const id = nextAreaId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyArea(id)],
      en: [...collection.en, emptyArea(id)],
    },
  }
}

function applyPatch(
  area: AreaRecord,
  patch: AreaSharedPatch | AreaLocalizedPatch
): AreaRecord {
  const next = { ...area }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateAreaPair(
  collection: AreaCollection,
  id: string,
  patches: {
    shared?: AreaSharedPatch
    zh?: AreaLocalizedPatch
    en?: AreaLocalizedPatch
  }
): AreaCollection {
  return {
    zh: collection.zh.map((area) =>
      area.id === id
        ? applyPatch(applyPatch(area, patches.shared ?? {}), patches.zh ?? {})
        : area
    ),
    en: collection.en.map((area) =>
      area.id === id
        ? applyPatch(applyPatch(area, patches.shared ?? {}), patches.en ?? {})
        : area
    ),
  }
}

export function renameAreaPair(
  collection: AreaCollection,
  currentId: string,
  nextIdInput: string
): AreaCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Area ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((area) => area.id === nextId)
  ) {
    throw new Error(`Area ID "${nextId}" already exists.`)
  }
  return {
    zh: collection.zh.map((area) =>
      area.id === currentId ? { ...area, id: nextId } : area
    ),
    en: collection.en.map((area) =>
      area.id === currentId ? { ...area, id: nextId } : area
    ),
  }
}

export function deleteAreaPair(
  collection: AreaCollection,
  id: string
): AreaCollection {
  return {
    zh: collection.zh.filter((area) => area.id !== id),
    en: collection.en.filter((area) => area.id !== id),
  }
}
