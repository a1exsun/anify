import type { JsonObject, JsonValue } from './types'

export const ENEMY_ATTRIBUTE_NAMES = [
  'perception',
  'agility',
  'strength',
  'intelligence',
  'charisma',
] as const

export const ENEMY_RANGES = {
  level: { min: 1, max: 100 },
  health: { min: 1, max: 99_999 },
  experience: { min: 0, max: 999_999 },
  gold: { min: 0, max: 999_999 },
  dropChance: { min: 0, max: 1 },
} as const

type EnemyAttributes = JsonObject & {
  perception: number
  agility: number
  strength: number
  intelligence: number
  charisma: number
}

type EnemyDrop = JsonObject & {
  itemId: string
  chance: number
}

export type EnemyRecord = JsonObject & {
  id: string
  attributes: EnemyAttributes
  abilities: string[]
  drops: EnemyDrop[]
}

export type EnemyCollection = {
  zh: EnemyRecord[]
  en: EnemyRecord[]
}

export type EnemySharedPatch = Partial<{
  portrait: string | undefined
  level: number
  health: number
  attributes: EnemyAttributes
  abilities: string[]
  drops: EnemyDrop[]
  experience: number
  gold: number
}>

export type EnemyLocalizedPatch = Partial<{
  name: string
  description: string
}>

type ParsedEnemyCollection =
  | { collection: EnemyCollection; error: null }
  | { collection: null; error: string }

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseAttributes(
  value: JsonValue | undefined,
  locale: 'Chinese' | 'English',
  index: number
): EnemyAttributes {
  if (!isJsonObject(value)) {
    throw new Error(`${locale} enemy ${index + 1} needs attributes.`)
  }
  for (const name of ENEMY_ATTRIBUTE_NAMES) {
    if (typeof value[name] !== 'number') {
      throw new Error(`${locale} enemy ${index + 1} needs numeric ${name}.`)
    }
  }
  return value as EnemyAttributes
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

function parseDrops(value: JsonValue | undefined, path: string): EnemyDrop[] {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array.`)
  return value.map((entry, index) => {
    if (
      !isJsonObject(entry) ||
      typeof entry.itemId !== 'string' ||
      typeof entry.chance !== 'number'
    ) {
      throw new Error(
        `${path}[${index}] must contain itemId and numeric chance.`
      )
    }
    return { ...entry, itemId: entry.itemId, chance: entry.chance }
  })
}

function parseLocaleEnemies(
  text: string,
  locale: 'Chinese' | 'English'
): EnemyRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} enemies JSON is invalid: ${message}`)
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} enemies must be a JSON array.`)
  }

  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(`${locale} enemy ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} enemy ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} enemies contain duplicate id "${id}".`)
    }
    ids.add(id)
    return {
      ...entry,
      id,
      attributes: parseAttributes(entry.attributes, locale, index),
      abilities: parseStringArray(
        entry.abilities,
        `${locale} enemy ${index + 1} abilities`
      ),
      drops: parseDrops(entry.drops, `${locale} enemy ${index + 1} drops`),
    }
  })
}

export function parseEnemyCollection(
  zhText: string,
  enText: string
): ParsedEnemyCollection {
  try {
    const zh = parseLocaleEnemies(zhText, 'Chinese')
    const en = parseLocaleEnemies(enText, 'English')
    const zhIds = zh.map((enemy) => enemy.id)
    const enIds = en.map((enemy) => enemy.id)
    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English enemies must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Enemies JSON is invalid.',
    }
  }
}

export function normalizeEnemyInteger(
  input: string,
  range: { min: number; max: number }
): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return range.min
  return Math.min(range.max, Math.max(range.min, Math.trunc(value)))
}

export function normalizeDropChance(input: string): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function nextEnemyId(enemies: EnemyRecord[]): string {
  const usedIds = new Set(enemies.map((enemy) => enemy.id))
  if (!usedIds.has('new-enemy')) return 'new-enemy'
  let suffix = 2
  while (usedIds.has(`new-enemy-${suffix}`)) suffix += 1
  return `new-enemy-${suffix}`
}

function emptyEnemy(id: string): EnemyRecord {
  return {
    id,
    name: '',
    description: '',
    level: 1,
    health: 100,
    attributes: {
      perception: 5,
      agility: 5,
      strength: 5,
      intelligence: 5,
      charisma: 5,
    },
    abilities: [],
    drops: [],
    experience: 10,
    gold: 5,
  }
}

export function addEnemyPair(collection: EnemyCollection): {
  collection: EnemyCollection
  id: string
} {
  const id = nextEnemyId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyEnemy(id)],
      en: [...collection.en, emptyEnemy(id)],
    },
  }
}

function applyPatch(
  enemy: EnemyRecord,
  patch: EnemySharedPatch | EnemyLocalizedPatch
): EnemyRecord {
  const next = { ...enemy }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateEnemyPair(
  collection: EnemyCollection,
  id: string,
  patches: {
    shared?: EnemySharedPatch
    zh?: EnemyLocalizedPatch
    en?: EnemyLocalizedPatch
  }
): EnemyCollection {
  return {
    zh: collection.zh.map((enemy) =>
      enemy.id === id
        ? applyPatch(applyPatch(enemy, patches.shared ?? {}), patches.zh ?? {})
        : enemy
    ),
    en: collection.en.map((enemy) =>
      enemy.id === id
        ? applyPatch(applyPatch(enemy, patches.shared ?? {}), patches.en ?? {})
        : enemy
    ),
  }
}

export function renameEnemyPair(
  collection: EnemyCollection,
  currentId: string,
  nextIdInput: string
): EnemyCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Enemy ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((enemy) => enemy.id === nextId)
  ) {
    throw new Error(`Enemy ID "${nextId}" already exists.`)
  }
  return {
    zh: collection.zh.map((enemy) =>
      enemy.id === currentId ? { ...enemy, id: nextId } : enemy
    ),
    en: collection.en.map((enemy) =>
      enemy.id === currentId ? { ...enemy, id: nextId } : enemy
    ),
  }
}

export function deleteEnemyPair(
  collection: EnemyCollection,
  id: string
): EnemyCollection {
  return {
    zh: collection.zh.filter((enemy) => enemy.id !== id),
    en: collection.en.filter((enemy) => enemy.id !== id),
  }
}
