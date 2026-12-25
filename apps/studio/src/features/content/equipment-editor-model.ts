import type { JsonObject, JsonValue } from './types'

export const EQUIPMENT_STAT_NAMES = [
  'ATK',
  'DEF',
  'HP',
  'MP',
  'SPD',
  'CRIT',
  'EVA',
  'RES',
] as const

export const EQUIPMENT_LEVEL_RANGE = { min: 1, max: 100 } as const
export const EQUIPMENT_STAT_RANGE = { min: 0, max: 999 } as const

export type EquipmentStatRecord = JsonObject & {
  name: string
  value: number
}

export type EquipmentRecord = JsonObject & {
  id: string
  stats: EquipmentStatRecord[]
}

export type EquipmentCollection = {
  zh: EquipmentRecord[]
  en: EquipmentRecord[]
}

export type EquipmentSharedPatch = Partial<{
  type: string
  rarity: string
  icon: string
  level: number
  stats: EquipmentStatRecord[]
}>

type EquipmentLocalizedPatch = Partial<{
  name: string
  description: string
}>

type ParsedEquipmentCollection =
  | { collection: EquipmentCollection; error: null }
  | { collection: null; error: string }

function isJsonObject(value: JsonValue): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseStats(
  value: JsonValue | undefined,
  locale: 'Chinese' | 'English',
  itemIndex: number
): EquipmentStatRecord[] {
  if (!Array.isArray(value)) {
    throw new Error(`${locale} equipment ${itemIndex + 1} needs a stats array.`)
  }

  return value.map((entry, statIndex) => {
    if (
      !isJsonObject(entry) ||
      typeof entry.name !== 'string' ||
      typeof entry.value !== 'number'
    ) {
      throw new Error(
        `${locale} equipment ${itemIndex + 1} stat ${statIndex + 1} must contain name and value.`
      )
    }
    return {
      ...entry,
      name: entry.name,
      value: entry.value,
    }
  })
}

function parseLocaleEquipment(
  text: string,
  locale: 'Chinese' | 'English'
): EquipmentRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} equipment JSON is invalid: ${message}`)
  }

  if (!Array.isArray(value)) {
    throw new Error(`${locale} equipment must be a JSON array.`)
  }

  const equipment: EquipmentRecord[] = []
  const ids = new Set<string>()
  for (const [index, entry] of value.entries()) {
    if (!isJsonObject(entry as JsonValue)) {
      throw new Error(`${locale} equipment ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} equipment ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} equipment contains duplicate id "${id}".`)
    }
    ids.add(id)
    equipment.push({
      ...entry,
      id,
      stats: parseStats(entry.stats, locale, index),
    })
  }
  return equipment
}

export function parseEquipmentCollection(
  zhText: string,
  enText: string
): ParsedEquipmentCollection {
  try {
    const zh = parseLocaleEquipment(zhText, 'Chinese')
    const en = parseLocaleEquipment(enText, 'English')
    const zhIds = zh.map((equipment) => equipment.id)
    const enIds = en.map((equipment) => equipment.id)

    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English equipment must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }

    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Equipment JSON is invalid.',
    }
  }
}

export function normalizeEquipmentLevel(input: string): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return EQUIPMENT_LEVEL_RANGE.min
  return Math.min(
    EQUIPMENT_LEVEL_RANGE.max,
    Math.max(EQUIPMENT_LEVEL_RANGE.min, Math.trunc(value))
  )
}

export function normalizeEquipmentStatValue(input: string): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return EQUIPMENT_STAT_RANGE.min
  return Math.min(
    EQUIPMENT_STAT_RANGE.max,
    Math.max(EQUIPMENT_STAT_RANGE.min, Math.trunc(value))
  )
}

function nextEquipmentId(equipment: EquipmentRecord[]): string {
  const usedIds = new Set(equipment.map((entry) => entry.id))
  if (!usedIds.has('new-equipment')) return 'new-equipment'
  let suffix = 2
  while (usedIds.has(`new-equipment-${suffix}`)) suffix += 1
  return `new-equipment-${suffix}`
}

function emptyEquipment(id: string): EquipmentRecord {
  return {
    id,
    name: '',
    type: 'weapon',
    rarity: 'common',
    icon: '',
    level: 1,
    stats: [],
    description: '',
  }
}

export function addEquipmentPair(collection: EquipmentCollection): {
  collection: EquipmentCollection
  id: string
} {
  const id = nextEquipmentId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyEquipment(id)],
      en: [...collection.en, emptyEquipment(id)],
    },
  }
}

function patchSharedEquipment(
  equipment: EquipmentRecord,
  patch: EquipmentSharedPatch
): EquipmentRecord {
  return { ...equipment, ...patch }
}

function patchLocalizedEquipment(
  equipment: EquipmentRecord,
  patch: EquipmentLocalizedPatch
): EquipmentRecord {
  return { ...equipment, ...patch }
}

export function updateEquipmentPair(
  collection: EquipmentCollection,
  id: string,
  patches: {
    shared?: EquipmentSharedPatch
    zh?: EquipmentLocalizedPatch
    en?: EquipmentLocalizedPatch
  }
): EquipmentCollection {
  return {
    zh: collection.zh.map((equipment) =>
      equipment.id === id
        ? patchLocalizedEquipment(
            patchSharedEquipment(equipment, patches.shared ?? {}),
            patches.zh ?? {}
          )
        : equipment
    ),
    en: collection.en.map((equipment) =>
      equipment.id === id
        ? patchLocalizedEquipment(
            patchSharedEquipment(equipment, patches.shared ?? {}),
            patches.en ?? {}
          )
        : equipment
    ),
  }
}

export function renameEquipmentPair(
  collection: EquipmentCollection,
  currentId: string,
  nextIdInput: string
): EquipmentCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Equipment ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((equipment) => equipment.id === nextId)
  ) {
    throw new Error(`Equipment ID "${nextId}" already exists.`)
  }

  return {
    zh: collection.zh.map((equipment) =>
      equipment.id === currentId ? { ...equipment, id: nextId } : equipment
    ),
    en: collection.en.map((equipment) =>
      equipment.id === currentId ? { ...equipment, id: nextId } : equipment
    ),
  }
}

export function deleteEquipmentPair(
  collection: EquipmentCollection,
  id: string
): EquipmentCollection {
  return {
    zh: collection.zh.filter((equipment) => equipment.id !== id),
    en: collection.en.filter((equipment) => equipment.id !== id),
  }
}
