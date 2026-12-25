import { describe, expect, test } from 'vitest'
import {
  addEnemyPair,
  deleteEnemyPair,
  normalizeDropChance,
  normalizeEnemyInteger,
  parseEnemyCollection,
  renameEnemyPair,
  updateEnemyPair,
} from './enemy-editor-model'

const attributes = {
  perception: 8,
  agility: 12,
  strength: 10,
  intelligence: 4,
  charisma: 2,
  customLuck: 7,
}

const zhEnemies = [
  {
    id: 'forest-wolf',
    name: '森林狼',
    description: '在林地巡游。',
    portrait: 'anthromyth/img/enemy/forest-wolf/1.png',
    level: 3,
    health: 45,
    attributes,
    abilities: ['bite'],
    drops: [{ itemId: 'wolf-fang', chance: 0.25 }],
    experience: 12,
    gold: 4,
    custom: '保留',
  },
]

const enEnemies = [
  {
    ...zhEnemies[0],
    name: 'Forest Wolf',
    description: 'Patrols the woodland.',
    custom: 'keep',
  },
]

describe('enemy editor model', () => {
  test('parses aligned bilingual enemies and preserves custom fields', () => {
    const result = parseEnemyCollection(
      JSON.stringify(zhEnemies),
      JSON.stringify(enEnemies)
    )

    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].attributes.customLuck).toBe(7)
    expect(result.collection?.en[0].custom).toBe('keep')
  })

  test('rejects mismatched locale IDs and malformed Engine fields', () => {
    const mismatched = parseEnemyCollection(
      JSON.stringify(zhEnemies),
      JSON.stringify([{ ...enEnemies[0], id: 'other' }])
    )
    const malformed = parseEnemyCollection(
      JSON.stringify([{ ...zhEnemies[0], drops: [{ itemId: 'fang' }] }]),
      JSON.stringify(enEnemies)
    )

    expect(mismatched.error).toContain('the same IDs in the same order')
    expect(malformed.error).toContain('numeric chance')
  })

  test('adds, updates, renames, and deletes paired enemies', () => {
    const parsed = parseEnemyCollection(
      JSON.stringify(zhEnemies),
      JSON.stringify(enEnemies)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const added = addEnemyPair(parsed.collection)
    let collection = updateEnemyPair(added.collection, added.id, {
      shared: {
        level: 5,
        abilities: ['howl'],
        drops: [{ itemId: 'pelt', chance: 0.5 }],
      },
      zh: { name: '精英狼' },
      en: { name: 'Elite Wolf' },
    })
    collection = renameEnemyPair(collection, added.id, 'elite-wolf')

    expect(collection.zh[1]).toMatchObject({
      id: 'elite-wolf',
      name: '精英狼',
      level: 5,
      abilities: ['howl'],
    })
    expect(collection.en[1].name).toBe('Elite Wolf')
    expect(deleteEnemyPair(collection, 'elite-wolf').zh).toHaveLength(1)
  })

  test('normalizes official numeric ranges and drop probability', () => {
    expect(normalizeEnemyInteger('101', { min: 1, max: 100 })).toBe(100)
    expect(normalizeEnemyInteger('3.9', { min: 1, max: 100 })).toBe(3)
    expect(normalizeDropChance('-0.2')).toBe(0)
    expect(normalizeDropChance('1.4')).toBe(1)
  })
})
