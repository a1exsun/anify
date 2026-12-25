import { describe, expect, test } from 'vitest'
import {
  addCharacterPair,
  deleteCharacterPair,
  normalizeCharacterInteger,
  normalizeFavorability,
  parseCharacterCollection,
  renameCharacterPair,
  updateCharacterPair,
} from './character-editor-model'

const attributes = {
  perception: 12,
  agility: 11,
  strength: 8,
  intelligence: 14,
  charisma: 10,
  customLuck: 7,
}

const zhCharacters = [
  {
    id: 'lynn',
    name: '琳恩',
    description: '一名观察者。',
    role: 'companion',
    portrait: 'anthromyth/img/charactor/Lynn-Tale.png',
    baseFavorability: 40,
    attributes,
  },
]

const enCharacters = [
  {
    ...zhCharacters[0],
    name: 'Lynn',
    description: 'An observer.',
  },
]

describe('character editor model', () => {
  test('parses aligned bilingual characters and preserves custom attributes', () => {
    const result = parseCharacterCollection(
      JSON.stringify(zhCharacters),
      JSON.stringify(enCharacters)
    )
    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].attributes.customLuck).toBe(7)
  })

  test('rejects mismatched locale IDs', () => {
    const result = parseCharacterCollection(
      JSON.stringify(zhCharacters),
      JSON.stringify([{ ...enCharacters[0], id: 'other' }])
    )
    expect(result.collection).toBeNull()
    expect(result.error).toContain('the same IDs in the same order')
  })

  test('adds, updates, renames, and deletes paired characters', () => {
    const parsed = parseCharacterCollection(
      JSON.stringify(zhCharacters),
      JSON.stringify(enCharacters)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const added = addCharacterPair(parsed.collection)
    let collection = updateCharacterPair(added.collection, added.id, {
      shared: { role: 'merchant', location: 'market' },
      zh: { name: '商人' },
      en: { name: 'Merchant' },
    })
    collection = renameCharacterPair(collection, added.id, 'merchant')
    expect(collection.zh[1]).toMatchObject({
      id: 'merchant',
      name: '商人',
      role: 'merchant',
    })
    expect(collection.en[1].name).toBe('Merchant')

    collection = deleteCharacterPair(collection, 'merchant')
    expect(collection.zh).toHaveLength(1)
  })

  test('normalizes integer and favorability inputs', () => {
    expect(normalizeCharacterInteger('4.9')).toBe(4)
    expect(normalizeCharacterInteger('nope', 10)).toBe(10)
    expect(normalizeFavorability('-101')).toBe(-100)
    expect(normalizeFavorability('101')).toBe(100)
  })
})
