import { describe, expect, test } from 'vitest'
import {
  addCompletionConditionPair,
  addObjectivePair,
  addRewardPair,
  deleteCompletionConditionPair,
  deleteObjectivePair,
  deleteRewardPair,
  parseQuestCollection,
  renameObjectivePair,
  updateCompletionConditionPair,
  updateObjectivePair,
  updateRewardPair,
  validateQuestCollection,
} from './quest-editor-model'

const objective = {
  id: 'defeat-wolves',
  description: 'Defeat forest wolves',
  type: 'kill',
  target: 'forest-wolf',
  count: 3,
}
const quest = {
  id: 'wolf-hunt',
  name: 'Wolf Hunt',
  description: 'Clear the forest wolves.',
  category: 'side',
  level: 3,
  giver: 'ranger',
  location: 'forest',
  objectives: [objective],
  rewards: [{ type: 'item', id: 'potion', amount: 2 }],
  completionConditions: [{ type: 'enemy_defeated', target: 'forest-wolf' }],
}
const parse = (zh: object, en: object) =>
  parseQuestCollection(
    JSON.stringify([{ ...quest, ...zh }]),
    JSON.stringify([{ ...quest, ...en }])
  )
function quests(zh: object = {}, en: object = {}) {
  const parsed = parse(zh, en)
  if (!parsed.collection) throw new Error(parsed.error)
  return parsed.collection
}
const issuePaths = (
  severity: 'error' | 'warning',
  ...input: Parameters<typeof validateQuestCollection>
) =>
  validateQuestCollection(...input)
    .filter((issue) => issue.severity === severity)
    .map((issue) => issue.path)

describe('quest editor model', () => {
  test.each([
    { objectives: [{ ...objective, id: 'other' }] },
    { rewards: [] },
    { completionConditions: [] },
  ])('refuses languages that differ in %j', (change) => {
    expect(parse({}, change).collection).toBeNull()
  })

  test('changes the parts of a quest in both languages and their text in one', () => {
    let collection = updateObjectivePair(quests(), 'wolf-hunt', 0, {
      shared: { count: 5 },
      zhDescription: '击败五只狼',
      enDescription: 'Defeat five wolves',
    })
    collection = updateRewardPair(collection, 'wolf-hunt', 0, { amount: 3 })
    const condition = {
      type: 'stat_condition',
      target: 'level',
      operator: '>=',
      value: 5,
    }
    collection = updateCompletionConditionPair(
      collection,
      'wolf-hunt',
      0,
      condition
    )
    for (const [locale, description] of [
      ['zh', '击败五只狼'],
      ['en', 'Defeat five wolves'],
    ] as const)
      expect(collection[locale][0]).toMatchObject({
        objectives: [{ description, count: 5 }],
        rewards: [{ amount: 3 }],
        completionConditions: [condition],
      })
  })

  test('adds and deletes the parts of a quest in both languages', () => {
    const original = quests()
    let collection = addObjectivePair(original, 'wolf-hunt')
    expect(() =>
      renameObjectivePair(collection, 'wolf-hunt', 1, 'defeat-wolves')
    ).toThrow('already exists')
    collection = renameObjectivePair(collection, 'wolf-hunt', 1, 'second')
    collection = addRewardPair(collection, 'wolf-hunt')
    collection = addCompletionConditionPair(collection, 'wolf-hunt')
    for (const [added] of [collection.zh, collection.en]) {
      expect(added.objectives[1].id).toBe('second')
      expect(added.rewards).toHaveLength(2)
      expect(added.completionConditions).toHaveLength(2)
    }
    collection = deleteObjectivePair(collection, 'wolf-hunt', 1)
    collection = deleteRewardPair(collection, 'wolf-hunt', 1)
    collection = deleteCompletionConditionPair(collection, 'wolf-hunt', 1)
    expect(collection).toEqual(original)
    collection = deleteCompletionConditionPair(collection, 'wolf-hunt', 0)
    expect(collection.en[0]).not.toHaveProperty('completionConditions')
    collection = addCompletionConditionPair(collection, 'wolf-hunt')
    expect(collection.en[0].completionConditions).toHaveLength(1)
  })

  test('requires bilingual quest and objective copy before save', () => {
    const collection = quests(
      {},
      {
        name: '',
        description: '   ',
        objectives: [{ ...objective, description: '' }],
      }
    )
    expect(issuePaths('error', collection)).toEqual([
      'English.name',
      'English.description',
      'objectives.defeat-wolves.English.description',
    ])
  })

  test('rejects drift in language-independent fields', () => {
    const collection = quests(
      {},
      {
        level: 9,
        rewards: [{ type: 'item', id: 'potion', amount: 5 }],
        completionConditions: [
          { type: 'enemy_defeated', target: 'other-wolf' },
        ],
      }
    )
    expect(issuePaths('error', collection)).toEqual([
      'level',
      'rewards',
      'completionConditions',
    ])
  })

  test('suggests missing references and parts without blocking the save', () => {
    const gaps = {
      giver: 'missing-character',
      objectives: [],
      completionConditions: [],
    }
    const collection = quests(gaps, gaps)
    const references = { characterIds: ['ranger'] }
    expect(issuePaths('warning', collection, references)).toEqual([
      'giver',
      'objectives',
      'completionConditions',
    ])
    expect(issuePaths('error', collection, references)).toEqual([])
  })

  test('a custom objective without a completion condition is an error', () => {
    const gaps = {
      objectives: [
        { id: 'read', description: 'Read', type: 'custom', count: 1 },
      ],
      completionConditions: [],
    }
    expect(issuePaths('error', quests(gaps, gaps))).toContain(
      'completionConditions'
    )
  })
})
