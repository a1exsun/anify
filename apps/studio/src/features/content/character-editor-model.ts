import { isJsonObject } from './editor-values'
import type { JsonObject, JsonValue } from './types'

export const CHARACTER_ROLES = [
  'guide',
  'companion',
  'merchant',
  'quest-giver',
  'enemy',
  'npc',
] as const

export const CHARACTER_ATTRIBUTE_NAMES = [
  'perception',
  'agility',
  'strength',
  'intelligence',
  'charisma',
] as const

export const FAVORABILITY_RANGE = { min: -100, max: 100 } as const

type CharacterAttributes = JsonObject & {
  perception: number
  agility: number
  strength: number
  intelligence: number
  charisma: number
}

export type CharacterRecord = JsonObject & {
  id: string
  attributes: CharacterAttributes
}

export type CharacterCollection = {
  zh: CharacterRecord[]
  en: CharacterRecord[]
}

export type CharacterSharedPatch = Partial<{
  codexPluginId: string | undefined
  aliases: string[] | undefined
  portrait: string | undefined
  battle: JsonObject | undefined
  live2d: string | undefined
  role: string
  location: string | undefined
  baseFavorability: number
  attributes: CharacterAttributes
  quests: string[] | undefined
}>

export type CharacterLocalizedPatch = Partial<{
  name: string
  title: string | undefined
  description: string
  personality: string | undefined
  backstory: string | undefined
  greeting: string | undefined
}>

type ParsedCharacterCollection =
  | { collection: CharacterCollection; error: null }
  | { collection: null; error: string }

function parseAttributes(
  value: JsonValue | undefined,
  locale: 'Chinese' | 'English',
  index: number
): CharacterAttributes {
  if (!isJsonObject(value)) {
    throw new Error(`${locale} character ${index + 1} needs attributes.`)
  }
  for (const name of CHARACTER_ATTRIBUTE_NAMES) {
    if (typeof value[name] !== 'number') {
      throw new Error(`${locale} character ${index + 1} needs numeric ${name}.`)
    }
  }
  return value as CharacterAttributes
}

function parseLocaleCharacters(
  text: string,
  locale: 'Chinese' | 'English'
): CharacterRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} characters JSON is invalid: ${message}`)
  }

  if (!Array.isArray(value)) {
    throw new Error(`${locale} characters must be a JSON array.`)
  }

  const characters: CharacterRecord[] = []
  const ids = new Set<string>()
  for (const [index, entry] of value.entries()) {
    if (!isJsonObject(entry as JsonValue)) {
      throw new Error(`${locale} character ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} character ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} characters contain duplicate id "${id}".`)
    }
    ids.add(id)
    characters.push({
      ...entry,
      id,
      attributes: parseAttributes(entry.attributes, locale, index),
    })
  }
  return characters
}

export function parseCharacterCollection(
  zhText: string,
  enText: string
): ParsedCharacterCollection {
  try {
    const zh = parseLocaleCharacters(zhText, 'Chinese')
    const en = parseLocaleCharacters(enText, 'English')
    const zhIds = zh.map((character) => character.id)
    const enIds = en.map((character) => character.id)

    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English characters must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }

    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Characters JSON is invalid.',
    }
  }
}

export function normalizeCharacterInteger(input: string, fallback = 0): number {
  const value = Number(input)
  return Number.isFinite(value) ? Math.trunc(value) : fallback
}

export function normalizeFavorability(input: string): number {
  const value = normalizeCharacterInteger(input)
  return Math.min(
    FAVORABILITY_RANGE.max,
    Math.max(FAVORABILITY_RANGE.min, value)
  )
}

function nextCharacterId(characters: CharacterRecord[]): string {
  const usedIds = new Set(characters.map((character) => character.id))
  if (!usedIds.has('new-character')) return 'new-character'
  let suffix = 2
  while (usedIds.has(`new-character-${suffix}`)) suffix += 1
  return `new-character-${suffix}`
}

function emptyCharacter(id: string): CharacterRecord {
  return {
    id,
    name: '',
    description: '',
    role: 'npc',
    baseFavorability: 0,
    attributes: {
      perception: 10,
      agility: 10,
      strength: 10,
      intelligence: 10,
      charisma: 10,
    },
  }
}

export function addCharacterPair(collection: CharacterCollection): {
  collection: CharacterCollection
  id: string
} {
  const id = nextCharacterId(collection.zh)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyCharacter(id)],
      en: [...collection.en, emptyCharacter(id)],
    },
  }
}

/** The pictures without the empty ones, or nothing when both are empty. */
export function changeBattlePicture(
  battle: JsonValue | undefined,
  side: 'front' | 'back',
  value: string
): JsonObject | undefined {
  const pictures = {
    ...(isJsonObject(battle) && battle),
    [side]: value.trim(),
  }
  if (!pictures[side]) delete pictures[side]
  return Object.keys(pictures).length ? pictures : undefined
}

function applyPatch(
  character: CharacterRecord,
  patch: CharacterSharedPatch | CharacterLocalizedPatch
): CharacterRecord {
  const next = { ...character }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateCharacterPair(
  collection: CharacterCollection,
  id: string,
  patches: {
    shared?: CharacterSharedPatch
    zh?: CharacterLocalizedPatch
    en?: CharacterLocalizedPatch
  }
): CharacterCollection {
  return {
    zh: collection.zh.map((character) =>
      character.id === id
        ? applyPatch(
            applyPatch(character, patches.shared ?? {}),
            patches.zh ?? {}
          )
        : character
    ),
    en: collection.en.map((character) =>
      character.id === id
        ? applyPatch(
            applyPatch(character, patches.shared ?? {}),
            patches.en ?? {}
          )
        : character
    ),
  }
}

export function renameCharacterPair(
  collection: CharacterCollection,
  currentId: string,
  nextIdInput: string
): CharacterCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Character ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((character) => character.id === nextId)
  ) {
    throw new Error(`Character ID "${nextId}" already exists.`)
  }

  return {
    zh: collection.zh.map((character) =>
      character.id === currentId ? { ...character, id: nextId } : character
    ),
    en: collection.en.map((character) =>
      character.id === currentId ? { ...character, id: nextId } : character
    ),
  }
}

export function deleteCharacterPair(
  collection: CharacterCollection,
  id: string
): CharacterCollection {
  return {
    zh: collection.zh.filter((character) => character.id !== id),
    en: collection.en.filter((character) => character.id !== id),
  }
}
