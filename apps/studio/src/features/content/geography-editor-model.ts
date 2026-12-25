import type { JsonObject, JsonValue } from './types'

export const FOG_STATES = ['hidden', 'partial', 'clear'] as const

export type RealmRecord = JsonObject & {
  id: string
  name: string
  description: string
  icon: string
  accessible: boolean
  defaultAreaId: string | null
  connectedRealms: string[]
  requirements: string[]
  mapX: number
  mapY: number
}

export type RegionRecord = JsonObject & {
  id: string
  name: string
  realmId: string
  unlocked: boolean
  requirements: string[]
  defaultAreaId: string | null
  mapX: number
  mapY: number
}

export type RealmCollection = {
  zh: RealmRecord[]
  en: RealmRecord[]
}

export type RegionCollection = {
  zh: RegionRecord[]
  en: RegionRecord[]
}

export type RealmSharedPatch = Partial<{
  icon: string
  fogState: string | undefined
  accessible: boolean
  defaultAreaId: string | null
  connectedRealms: string[]
  mapX: number
  mapY: number
}>

export type RealmLocalizedPatch = Partial<{
  name: string
  description: string
  requirements: string[]
}>

export type RegionSharedPatch = Partial<{
  realmId: string
  fogState: string | undefined
  unlocked: boolean
  defaultAreaId: string | null
  mapX: number
  mapY: number
}>

export type RegionLocalizedPatch = Partial<{
  name: string
  description: string | undefined
  requirements: string[]
}>

type ParsedRealmCollection =
  | { collection: RealmCollection; error: null }
  | { collection: null; error: string }

type ParsedRegionCollection =
  | { collection: RegionCollection; error: null }
  | { collection: null; error: string }

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseStringArray(
  value: JsonValue | undefined,
  path: string
): string[] {
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(`${path} must be a string array.`)
  }
  return value as string[]
}

function parseJsonArray(text: string, label: string): JsonObject[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${label} JSON is invalid: ${message}`)
  }
  if (!Array.isArray(value)) throw new Error(`${label} must be a JSON array.`)
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(`${label} entry ${index + 1} must be an object.`)
    }
    return entry
  })
}

function requiredId(
  entry: JsonObject,
  label: string,
  index: number,
  ids: Set<string>
): string {
  if (typeof entry.id !== 'string' || !entry.id.trim()) {
    throw new Error(`${label} ${index + 1} needs a non-empty id.`)
  }
  const id = entry.id.trim()
  if (ids.has(id)) throw new Error(`${label} contains duplicate id "${id}".`)
  ids.add(id)
  return id
}

function parseNullableString(
  value: JsonValue | undefined,
  path: string
): string | null {
  if (value !== null && typeof value !== 'string') {
    throw new Error(`${path} must be a string or null.`)
  }
  return value
}

function parseLocaleRealms(
  text: string,
  locale: 'Chinese' | 'English'
): RealmRecord[] {
  const entries = parseJsonArray(text, `${locale} realms`)
  const ids = new Set<string>()
  return entries.map((entry, index) => {
    const id = requiredId(entry, `${locale} realm`, index, ids)
    if (
      typeof entry.name !== 'string' ||
      typeof entry.description !== 'string' ||
      typeof entry.icon !== 'string' ||
      typeof entry.accessible !== 'boolean' ||
      typeof entry.mapX !== 'number' ||
      !Number.isFinite(entry.mapX) ||
      typeof entry.mapY !== 'number' ||
      !Number.isFinite(entry.mapY)
    ) {
      throw new Error(
        `${locale} realm ${index + 1} needs name, description, icon, accessible, mapX, and mapY.`
      )
    }
    return {
      ...entry,
      id,
      name: entry.name,
      description: entry.description,
      icon: entry.icon,
      accessible: entry.accessible,
      defaultAreaId: parseNullableString(
        entry.defaultAreaId,
        `${locale} realm ${index + 1} defaultAreaId`
      ),
      connectedRealms: parseStringArray(
        entry.connectedRealms,
        `${locale} realm ${index + 1} connectedRealms`
      ),
      requirements: parseStringArray(
        entry.requirements,
        `${locale} realm ${index + 1} requirements`
      ),
      mapX: entry.mapX,
      mapY: entry.mapY,
    }
  })
}

function parseLocaleRegions(
  text: string,
  locale: 'Chinese' | 'English'
): RegionRecord[] {
  const entries = parseJsonArray(text, `${locale} regions`)
  const ids = new Set<string>()
  return entries.map((entry, index) => {
    const id = requiredId(entry, `${locale} region`, index, ids)
    if (
      typeof entry.name !== 'string' ||
      typeof entry.realmId !== 'string' ||
      typeof entry.unlocked !== 'boolean' ||
      typeof entry.mapX !== 'number' ||
      !Number.isFinite(entry.mapX) ||
      typeof entry.mapY !== 'number' ||
      !Number.isFinite(entry.mapY)
    ) {
      throw new Error(
        `${locale} region ${index + 1} needs name, realmId, unlocked, mapX, and mapY.`
      )
    }
    if (
      entry.description !== undefined &&
      typeof entry.description !== 'string'
    ) {
      throw new Error(`${locale} region ${index + 1} description must be text.`)
    }
    return {
      ...entry,
      id,
      name: entry.name,
      realmId: entry.realmId,
      unlocked: entry.unlocked,
      requirements: parseStringArray(
        entry.requirements,
        `${locale} region ${index + 1} requirements`
      ),
      defaultAreaId: parseNullableString(
        entry.defaultAreaId,
        `${locale} region ${index + 1} defaultAreaId`
      ),
      mapX: entry.mapX,
      mapY: entry.mapY,
    }
  })
}

function idsAlign(
  zh: Array<{ id: string }>,
  en: Array<{ id: string }>
): boolean {
  return (
    zh.length === en.length &&
    zh.every((entry, index) => entry.id === en[index].id)
  )
}

export function parseRealmCollection(
  zhText: string,
  enText: string
): ParsedRealmCollection {
  try {
    const zh = parseLocaleRealms(zhText, 'Chinese')
    const en = parseLocaleRealms(enText, 'English')
    if (!idsAlign(zh, en)) {
      return {
        collection: null,
        error:
          'The Chinese and English realms must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error: error instanceof Error ? error.message : 'Realms JSON is invalid.',
    }
  }
}

export function parseRegionCollection(
  zhText: string,
  enText: string
): ParsedRegionCollection {
  try {
    const zh = parseLocaleRegions(zhText, 'Chinese')
    const en = parseLocaleRegions(enText, 'English')
    if (!idsAlign(zh, en)) {
      return {
        collection: null,
        error:
          'The Chinese and English regions must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Regions JSON is invalid.',
    }
  }
}

export function normalizeMapCoordinate(input: string, fallback = 0): number {
  const value = Number(input)
  return Number.isFinite(value) ? value : fallback
}

function nextId(used: string[], prefix: string): string {
  const ids = new Set(used)
  if (!ids.has(prefix)) return prefix
  let suffix = 2
  while (ids.has(`${prefix}-${suffix}`)) suffix += 1
  return `${prefix}-${suffix}`
}

function emptyRealm(id: string): RealmRecord {
  return {
    id,
    name: '',
    description: '',
    icon: '🌐',
    accessible: true,
    defaultAreaId: null,
    connectedRealms: [],
    requirements: [],
    mapX: 0,
    mapY: 0,
  }
}

function emptyRegion(id: string, realmId: string): RegionRecord {
  return {
    id,
    name: '',
    realmId,
    unlocked: true,
    requirements: [],
    defaultAreaId: null,
    mapX: 0,
    mapY: 0,
  }
}

export function addRealmPair(collection: RealmCollection): {
  collection: RealmCollection
  id: string
} {
  const id = nextId(
    collection.zh.map((realm) => realm.id),
    'new-realm'
  )
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyRealm(id)],
      en: [...collection.en, emptyRealm(id)],
    },
  }
}

export function addRegionPair(
  collection: RegionCollection,
  realmId: string
): { collection: RegionCollection; id: string } {
  const id = nextId(
    collection.zh.map((region) => region.id),
    'new-region'
  )
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyRegion(id, realmId)],
      en: [...collection.en, emptyRegion(id, realmId)],
    },
  }
}

function applyPatch<T extends JsonObject>(record: T, patch: object): T {
  const next: JsonObject = { ...record }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next as T
}

export function updateRealmPair(
  collection: RealmCollection,
  id: string,
  patches: {
    shared?: RealmSharedPatch
    zh?: RealmLocalizedPatch
    en?: RealmLocalizedPatch
  }
): RealmCollection {
  const update = (
    realm: RealmRecord,
    localized: RealmLocalizedPatch
  ): RealmRecord =>
    applyPatch(
      applyPatch(realm, patches.shared ?? {}),
      localized
    ) as RealmRecord
  return {
    zh: collection.zh.map((realm) =>
      realm.id === id ? update(realm, patches.zh ?? {}) : realm
    ),
    en: collection.en.map((realm) =>
      realm.id === id ? update(realm, patches.en ?? {}) : realm
    ),
  }
}

export function updateRegionPair(
  collection: RegionCollection,
  id: string,
  patches: {
    shared?: RegionSharedPatch
    zh?: RegionLocalizedPatch
    en?: RegionLocalizedPatch
  }
): RegionCollection {
  const update = (
    region: RegionRecord,
    localized: RegionLocalizedPatch
  ): RegionRecord =>
    applyPatch(
      applyPatch(region, patches.shared ?? {}),
      localized
    ) as RegionRecord
  return {
    zh: collection.zh.map((region) =>
      region.id === id ? update(region, patches.zh ?? {}) : region
    ),
    en: collection.en.map((region) =>
      region.id === id ? update(region, patches.en ?? {}) : region
    ),
  }
}

function validateRename(
  ids: string[],
  currentId: string,
  nextIdInput: string,
  label: string
): string {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error(`${label} ID cannot be empty.`)
  if (nextId !== currentId && ids.includes(nextId)) {
    throw new Error(`${label} ID "${nextId}" already exists.`)
  }
  return nextId
}

export function renameRealmPair(
  collection: RealmCollection,
  currentId: string,
  nextIdInput: string
): RealmCollection {
  const nextId = validateRename(
    collection.zh.map((realm) => realm.id),
    currentId,
    nextIdInput,
    'Realm'
  )
  const rename = (realm: RealmRecord): RealmRecord => ({
    ...realm,
    id: realm.id === currentId ? nextId : realm.id,
    connectedRealms: realm.connectedRealms.map((id) =>
      id === currentId ? nextId : id
    ),
  })
  return {
    zh: collection.zh.map(rename),
    en: collection.en.map(rename),
  }
}

export function renameRegionPair(
  collection: RegionCollection,
  currentId: string,
  nextIdInput: string
): RegionCollection {
  const nextId = validateRename(
    collection.zh.map((region) => region.id),
    currentId,
    nextIdInput,
    'Region'
  )
  return {
    zh: collection.zh.map((region) =>
      region.id === currentId ? { ...region, id: nextId } : region
    ),
    en: collection.en.map((region) =>
      region.id === currentId ? { ...region, id: nextId } : region
    ),
  }
}

export function deleteRealmPair(
  collection: RealmCollection,
  id: string
): RealmCollection {
  return {
    zh: collection.zh.filter((realm) => realm.id !== id),
    en: collection.en.filter((realm) => realm.id !== id),
  }
}

export function deleteRegionPair(
  collection: RegionCollection,
  id: string
): RegionCollection {
  return {
    zh: collection.zh.filter((region) => region.id !== id),
    en: collection.en.filter((region) => region.id !== id),
  }
}
