import { describe, expect, test } from 'vitest'
import {
  addCompletionConditionPair,
  addObjectivePair,
  addQuestPair,
  addRewardPair,
  deleteCompletionConditionPair,
  deleteObjectivePair,
  deleteQuestPair,
  deleteRewardPair,
  normalizeQuestInteger,
  parseQuestCollection,
  renameObjectivePair,
  renameQuestPair,
  updateCompletionConditionPair,
  updateObjectivePair,
  updateQuestPair,
  updateRewardPair,
  validateQuestCollection,
} from './quest-editor-model'

const zhQuests = [
  {
    id: 'wolf-hunt',
    name: '猎狼',
    description: '清理森林狼。',
    category: 'side',
    level: 3,
    giver: 'ranger',
    location: 'forest',
    objectives: [
      {
        id: 'defeat-wolves',
        description: '击败森林狼',
        type: 'kill',
        target: 'forest-wolf',
        count: 3,
      },
    ],
    rewards: [{ type: 'item', id: 'potion', amount: 2 }],
    completionConditions: [{ type: 'enemy_defeated', target: 'forest-wolf' }],
    custom: '保留',
  },
]

const enQuests = [
  {
    ...zhQuests[0],
    name: 'Wolf Hunt',
    description: 'Clear the forest wolves.',
    objectives: [
      {
        ...zhQuests[0].objectives[0],
        description: 'Defeat forest wolves',
      },
    ],
    custom: 'keep',
  },
]

describe('quest editor model', () => {
  test('parses aligned bilingual quests and localized objectives', () => {
    const result = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify(enQuests)
    )

    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].objectives[0].description).toBe(
      '击败森林狼'
    )
    expect(result.collection?.en[0].objectives[0].description).toBe(
      'Defeat forest wolves'
    )
    expect(result.collection?.en[0].custom).toBe('keep')
  })

  test('rejects mismatched quest, objective, reward, and condition alignment', () => {
    const questMismatch = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([{ ...enQuests[0], id: 'other' }])
    )
    const objectiveMismatch = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([
        {
          ...enQuests[0],
          objectives: [{ ...enQuests[0].objectives[0], id: 'other' }],
        },
      ])
    )
    const rewardMismatch = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([{ ...enQuests[0], rewards: [] }])
    )
    const conditionMismatch = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([{ ...enQuests[0], completionConditions: [] }])
    )
    const malformedObjective = parseQuestCollection(
      JSON.stringify([
        {
          ...zhQuests[0],
          objectives: [{ description: '缺少字段' }],
        },
      ]),
      JSON.stringify(enQuests)
    )
    const malformedReward = parseQuestCollection(
      JSON.stringify([{ ...zhQuests[0], rewards: [{ type: 'gold' }] }]),
      JSON.stringify(enQuests)
    )

    expect(questMismatch.error).toContain('the same IDs in the same order')
    expect(objectiveMismatch.error).toContain('objective IDs')
    expect(rewardMismatch.error).toContain('rewards')
    expect(conditionMismatch.error).toContain('completion conditions')
    expect(malformedObjective.error).toContain('non-empty id')
    expect(malformedReward.error).toContain('numeric amount')
  })

  test('keeps shared mutations synchronized and localized text separate', () => {
    const parsed = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify(enQuests)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    let collection = updateQuestPair(parsed.collection, 'wolf-hunt', {
      shared: { level: 4, nextQuest: 'forest-finale' },
      zh: { name: '猎狼升级版' },
      en: { name: 'Wolf Hunt Plus' },
    })
    collection = updateObjectivePair(collection, 'wolf-hunt', 0, {
      shared: { count: 5 },
      zhDescription: '击败五只狼',
      enDescription: 'Defeat five wolves',
    })
    collection = updateRewardPair(collection, 'wolf-hunt', 0, { amount: 3 })
    collection = updateCompletionConditionPair(collection, 'wolf-hunt', 0, {
      type: 'stat_condition',
      target: 'level',
      operator: '>=',
      value: 5,
    })

    expect(collection.zh[0]).toMatchObject({
      name: '猎狼升级版',
      level: 4,
      nextQuest: 'forest-finale',
    })
    expect(collection.en[0].name).toBe('Wolf Hunt Plus')
    expect(collection.zh[0].objectives[0]).toMatchObject({
      description: '击败五只狼',
      count: 5,
    })
    expect(collection.en[0].objectives[0].description).toBe(
      'Defeat five wolves'
    )
    expect(collection.zh[0].rewards[0].amount).toBe(3)
    expect(collection.en[0].completionConditions?.[0]).toMatchObject({
      type: 'stat_condition',
      target: 'level',
      operator: '>=',
      value: 5,
    })
  })

  test('adds, renames, and deletes paired nested records', () => {
    let collection = addQuestPair({ zh: [], en: [] }).collection
    collection = renameQuestPair(collection, 'new-quest', 'first-quest')
    collection = addObjectivePair(collection, 'first-quest')
    collection = renameObjectivePair(
      collection,
      'first-quest',
      0,
      'first-objective'
    )
    collection = addRewardPair(collection, 'first-quest')
    collection = addCompletionConditionPair(collection, 'first-quest')

    expect(collection.zh[0].objectives[0].id).toBe('first-objective')
    expect(collection.en[0].rewards).toHaveLength(1)
    expect(collection.zh[0].completionConditions).toHaveLength(1)

    collection = deleteObjectivePair(collection, 'first-quest', 0)
    collection = deleteRewardPair(collection, 'first-quest', 0)
    collection = deleteCompletionConditionPair(collection, 'first-quest', 0)
    expect(collection.zh[0].objectives).toEqual([])
    expect(collection.en[0].rewards).toEqual([])
    expect(collection.zh[0].completionConditions).toBeUndefined()
    expect(deleteQuestPair(collection, 'first-quest')).toEqual({
      zh: [],
      en: [],
    })
  })

  test('rejects duplicate nested IDs and normalizes official ranges', () => {
    const parsed = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify(enQuests)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    const withSecond = addObjectivePair(parsed.collection, 'wolf-hunt')

    expect(() =>
      renameObjectivePair(withSecond, 'wolf-hunt', 1, 'defeat-wolves')
    ).toThrow('already exists')
    expect(normalizeQuestInteger('101', { min: 1, max: 100 })).toBe(100)
    expect(normalizeQuestInteger('2.8', { min: 1, max: 999_999 })).toBe(2)
  })

  test('requires bilingual quest and objective copy before save', () => {
    const parsed = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([
        {
          ...enQuests[0],
          name: '',
          description: '   ',
          objectives: [{ ...enQuests[0].objectives[0], description: '' }],
        },
      ])
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const issues = validateQuestCollection(parsed.collection)

    expect(issues.filter((issue) => issue.severity === 'error')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'English.name' }),
        expect.objectContaining({ path: 'English.description' }),
        expect.objectContaining({
          path: 'objectives.defeat-wolves.English.description',
        }),
      ])
    )
    expect(issues.map((issue) => issue.message).join()).not.toMatch(
      /\p{Script=Han}/u
    )
  })

  test('rejects drift in language-independent fields', () => {
    const parsed = parseQuestCollection(
      JSON.stringify(zhQuests),
      JSON.stringify([
        {
          ...enQuests[0],
          level: 9,
          rewards: [{ type: 'item', id: 'potion', amount: 5 }],
          completionConditions: [
            { type: 'enemy_defeated', target: 'other-wolf' },
          ],
        },
      ])
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const issues = validateQuestCollection(parsed.collection)

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'level', severity: 'error' }),
        expect.objectContaining({ path: 'rewards', severity: 'error' }),
        expect.objectContaining({
          path: 'completionConditions',
          severity: 'error',
        }),
      ])
    )
  })

  test('validates Engine references and reports non-blocking readiness gaps', () => {
    const parsed = parseQuestCollection(
      JSON.stringify([
        {
          ...zhQuests[0],
          giver: 'missing-character',
          objectives: [],
          completionConditions: [],
        },
      ]),
      JSON.stringify([
        {
          ...enQuests[0],
          giver: 'missing-character',
          objectives: [],
          completionConditions: [],
        },
      ])
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const issues = validateQuestCollection(parsed.collection, {
      characterIds: ['ranger'],
    })

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'giver', severity: 'warning' }),
        expect.objectContaining({ path: 'objectives', severity: 'warning' }),
        expect.objectContaining({
          path: 'completionConditions',
          severity: 'warning',
        }),
      ])
    )
  })
})
