import { describe, expect, test } from 'vitest'
import {
  addItemPair,
  deleteItemPair,
  normalizeItemPrice,
  parseItemCollection,
  renameItemPair,
  updateItemPair,
  type ItemCollection,
} from './item-editor-model'

describe('item editor model', () => {
  test('normalizes Engine numeric fields', () => {
    expect(normalizeItemPrice('')).toBeUndefined()
    expect(normalizeItemPrice('0')).toBe(1)
    expect(normalizeItemPrice('1000000')).toBe(999999)
  })

  test('parses aligned bilingual item arrays', () => {
    const result = parseItemCollection(
      '[{"id":"potion","name":"药水"}]',
      '[{"id":"potion","name":"Potion"}]'
    )

    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].name).toBe('药水')
  })

  test('rejects locale arrays with different IDs', () => {
    const result = parseItemCollection('[{"id":"potion"}]', '[{"id":"elixir"}]')

    expect(result.collection).toBeNull()
    expect(result.error).toContain('the same IDs in the same order')
  })

  test('adds, updates, renames, and deletes paired items without losing extras', () => {
    const initial: ItemCollection = { zh: [], en: [] }
    const added = addItemPair(initial)
    expect(
      added.collection.zh.find((item) => item.id === added.id)?.stackable
    ).toBe(false)
    expect(
      added.collection.en.find((item) => item.id === added.id)?.stackable
    ).toBe(false)
    const withExtras: ItemCollection = {
      zh: [{ ...added.collection.zh[0], custom: '保留' }],
      en: [{ ...added.collection.en[0], custom: 'keep' }],
    }

    const updated = updateItemPair(withExtras, added.id, {
      shared: {
        rarity: 'rare',
        price: 25,
        useAction: {
          target: 'self',
          conditions: [],
          effects: [{ type: 'heal', amount: 20 }],
        },
      },
      zh: { name: '治疗药水', description: '恢复生命值。' },
      en: { name: 'Healing Potion', description: 'Restores health.' },
    })
    const renamed = renameItemPair(updated, added.id, 'healing-potion')
    const deleted = deleteItemPair(renamed, 'healing-potion')

    expect(renamed.zh[0]).toMatchObject({
      id: 'healing-potion',
      name: '治疗药水',
      rarity: 'rare',
      price: 25,
      custom: '保留',
      useAction: {
        target: 'self',
        effects: [{ type: 'heal', amount: 20 }],
      },
    })
    expect(renamed.en[0]).toMatchObject({
      id: 'healing-potion',
      name: 'Healing Potion',
      custom: 'keep',
      useAction: {
        target: 'self',
        effects: [{ type: 'heal', amount: 20 }],
      },
    })
    expect(deleted).toEqual({ zh: [], en: [] })
  })

  test('does not allow duplicate IDs', () => {
    const collection: ItemCollection = {
      zh: [{ id: 'one' }, { id: 'two' }],
      en: [{ id: 'one' }, { id: 'two' }],
    }

    expect(() => renameItemPair(collection, 'one', 'two')).toThrow(
      'already exists'
    )
  })
})
