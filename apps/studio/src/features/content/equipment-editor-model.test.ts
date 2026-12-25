import { describe, expect, test } from 'vitest'
import {
  addEquipmentPair,
  deleteEquipmentPair,
  normalizeEquipmentLevel,
  normalizeEquipmentStatValue,
  parseEquipmentCollection,
  renameEquipmentPair,
  updateEquipmentPair,
} from './equipment-editor-model'

const zhEquipment = [
  {
    id: 'iron-sword',
    name: '铁剑',
    description: '可靠的长剑。',
    type: 'weapon',
    rarity: 'common',
    icon: 'anthromyth/img/equipments/普通长剑.png',
    level: 1,
    stats: [{ name: 'ATK', value: 8 }],
    custom: { preserved: true },
  },
]

const enEquipment = [
  {
    ...zhEquipment[0],
    name: 'Iron Sword',
    description: 'A reliable sword.',
  },
]

describe('equipment editor model', () => {
  test('parses aligned bilingual equipment', () => {
    const result = parseEquipmentCollection(
      JSON.stringify(zhEquipment),
      JSON.stringify(enEquipment)
    )
    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].name).toBe('铁剑')
  })

  test('rejects mismatched locale IDs', () => {
    const result = parseEquipmentCollection(
      JSON.stringify(zhEquipment),
      JSON.stringify([{ ...enEquipment[0], id: 'other-sword' }])
    )
    expect(result.collection).toBeNull()
    expect(result.error).toContain('the same IDs in the same order')
  })

  test('adds, updates, renames, and deletes without losing extras', () => {
    const parsed = parseEquipmentCollection(
      JSON.stringify(zhEquipment),
      JSON.stringify(enEquipment)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const added = addEquipmentPair(parsed.collection)
    let collection = updateEquipmentPair(added.collection, added.id, {
      shared: {
        level: 4,
        stats: [{ name: 'DEF', value: 12 }],
      },
      zh: { name: '守卫盾' },
      en: { name: 'Guard Shield' },
    })
    collection = renameEquipmentPair(collection, added.id, 'guard-shield')

    expect(collection.zh[0].custom).toEqual({ preserved: true })
    expect(collection.zh[1]).toMatchObject({
      id: 'guard-shield',
      name: '守卫盾',
      level: 4,
    })
    expect(collection.en[1]).toMatchObject({
      id: 'guard-shield',
      name: 'Guard Shield',
      level: 4,
    })

    collection = deleteEquipmentPair(collection, 'guard-shield')
    expect(collection.zh).toHaveLength(1)
    expect(collection.en).toHaveLength(1)
  })

  test('normalizes Engine equipment numeric ranges', () => {
    expect(normalizeEquipmentLevel('0')).toBe(1)
    expect(normalizeEquipmentLevel('101')).toBe(100)
    expect(normalizeEquipmentStatValue('-1')).toBe(0)
    expect(normalizeEquipmentStatValue('1000')).toBe(999)
    expect(normalizeEquipmentStatValue('4.9')).toBe(4)
  })
})
