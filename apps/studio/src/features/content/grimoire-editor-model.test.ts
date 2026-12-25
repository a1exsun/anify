import { describe, expect, test } from 'vitest'
import {
  ACTION_RANGES,
  addAbilityPair,
  deleteAbilityPair,
  emptyActionRule,
  newCondition,
  newEffect,
  normalizeAbilityInteger,
  parseAbilityCollection,
  renameAbilityPair,
  updateAbilityPair,
} from './grimoire-editor-model'

const zh = [
  {
    id: 'fireball',
    name: '火球术',
    description: '发射火球。',
    icon: '🔥',
    type: 'active',
    element: 'fire',
    playerLearnable: true,
    learnLevel: 2,
    action: {
      target: 'enemy_single',
      conditions: [{ type: 'in_battle' }],
      effects: [
        {
          type: 'damage',
          amount: 20,
          damageType: 'magical',
          includeAttackScaling: true,
        },
      ],
      cooldownTurns: 1,
    },
    custom: '保留',
  },
]
const en = [
  {
    ...zh[0],
    name: 'Fireball',
    description: 'Launch a fireball.',
    custom: 'keep',
  },
]

describe('grimoire editor model', () => {
  test('parses aligned bilingual abilities and nested actions', () => {
    const result = parseAbilityCollection(
      JSON.stringify(zh),
      JSON.stringify(en)
    )
    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].action?.effects[0].type).toBe('damage')
    expect(result.collection?.en[0].custom).toBe('keep')
  })

  test('rejects mismatched IDs and malformed actions', () => {
    const mismatch = parseAbilityCollection(
      JSON.stringify(zh),
      JSON.stringify([{ ...en[0], id: 'ice' }])
    )
    const malformed = parseAbilityCollection(
      JSON.stringify([{ ...zh[0], action: { target: 'self' } }]),
      JSON.stringify(en)
    )
    expect(mismatch.error).toContain('the same IDs in the same order')
    expect(malformed.error).toContain('conditions')
  })

  test('adds, updates, renames, and deletes bilingual abilities', () => {
    const parsed = parseAbilityCollection(
      JSON.stringify(zh),
      JSON.stringify(en)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    const added = addAbilityPair(parsed.collection)
    let collection = updateAbilityPair(added.collection, added.id, {
      shared: { element: 'light', playerLearnable: true },
      zh: { name: '圣光' },
      en: { name: 'Holy Light' },
    })
    collection = renameAbilityPair(collection, added.id, 'holy-light')
    expect(collection.zh[1]).toMatchObject({
      id: 'holy-light',
      name: '圣光',
      element: 'light',
    })
    expect(deleteAbilityPair(collection, 'holy-light').zh).toHaveLength(1)
  })

  test('creates Engine-shaped action conditions and effects', () => {
    expect(emptyActionRule()).toEqual({
      target: 'enemy_single',
      conditions: [],
      effects: [],
    })
    expect(newCondition('stat_compare')).toMatchObject({
      type: 'stat_compare',
      stat: 'hp',
      operator: '>=',
    })
    expect(newEffect('set_flag')).toEqual({
      type: 'set_flag',
      flag: '',
      value: true,
    })
  })

  test('normalizes Engine numeric ranges', () => {
    expect(normalizeAbilityInteger('10000', ACTION_RANGES.damage)).toBe(9_999)
    expect(normalizeAbilityInteger('-1', ACTION_RANGES.cooldownTurns)).toBe(0)
  })
})
