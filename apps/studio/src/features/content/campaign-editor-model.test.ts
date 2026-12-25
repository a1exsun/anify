import { describe, expect, test } from 'vitest'
import {
  addCampaignCharacterPair,
  addCampaignPair,
  addCampaignTaskPair,
  deleteCampaignCharacterPair,
  deleteCampaignPair,
  deleteCampaignTaskPair,
  parseCampaignCollection,
  renameCampaignPair,
  renameCampaignTaskPair,
  updateCampaignCharacterPair,
  updateCampaignPair,
  updateCampaignTaskPair,
} from './campaign-editor-model'

const zh = [
  {
    id: 'first-campaign',
    title: '第一章',
    summary: '测试故事开始。',
    worldview: '一个用于测试的世界。',
    presetStory: '玩家来到测试森林。',
    presetCharacters: [
      {
        id: 'guide',
        name: '向导',
        summary: '帮助玩家了解世界。',
        role: '引导者',
      },
    ],
    order: 1,
    tasks: [
      {
        id: 'enter-forest',
        title: '进入森林',
        objective: '抵达测试森林。',
        locationAreaId: 'test-forest',
        completionFlagKey: 'entered_test_forest',
        gmGuidance: '引导玩家进入森林。',
      },
    ],
    custom: '保留',
  },
]
const en = [
  {
    ...zh[0],
    title: 'Chapter One',
    summary: 'The test story begins.',
    worldview: 'A world used for testing.',
    presetStory: 'The player arrives at the test forest.',
    presetCharacters: [
      {
        ...zh[0].presetCharacters[0],
        name: 'Guide',
        summary: 'Helps the player understand the world.',
        role: 'Guide',
      },
    ],
    tasks: [
      {
        ...zh[0].tasks[0],
        title: 'Enter the Forest',
        objective: 'Reach the test forest.',
        gmGuidance: 'Guide the player into the forest.',
      },
    ],
    custom: 'keep',
  },
]

describe('campaign editor model', () => {
  test('parses aligned campaigns, characters, and tasks', () => {
    const parsed = parseCampaignCollection(
      JSON.stringify(zh),
      JSON.stringify(en)
    )
    expect(parsed.error).toBeNull()
    expect(parsed.collection?.zh[0].tasks[0].completionFlagKey).toBe(
      'entered_test_forest'
    )
    expect(parsed.collection?.en[0].presetCharacters[0].name).toBe('Guide')
    expect(parsed.collection?.en[0].custom).toBe('keep')
  })

  test('rejects mismatched task structures and malformed prerequisites', () => {
    const mismatch = parseCampaignCollection(
      JSON.stringify(zh),
      JSON.stringify([
        { ...en[0], tasks: [{ ...en[0].tasks[0], id: 'other' }] },
      ])
    )
    const malformed = parseCampaignCollection(
      JSON.stringify([{ ...zh[0], prerequisiteCampaignIds: 'other' }]),
      JSON.stringify(en)
    )
    expect(mismatch.error).toContain('matching structures')
    expect(malformed.error).toContain('array of strings')
  })

  test('adds, updates, renames, and deletes bilingual campaigns', () => {
    const parsed = parseCampaignCollection(
      JSON.stringify(zh),
      JSON.stringify(en)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    const added = addCampaignPair(parsed.collection)
    let collection = updateCampaignPair(added.collection, added.id, {
      shared: { order: 2, prerequisiteCampaignIds: ['first-campaign'] },
      zh: { title: '第二章' },
      en: { title: 'Chapter Two' },
    })
    collection = renameCampaignPair(collection, added.id, 'second-campaign')
    expect(collection.zh[1]).toMatchObject({
      id: 'second-campaign',
      title: '第二章',
      order: 2,
      prerequisiteCampaignIds: ['first-campaign'],
    })
    expect(deleteCampaignPair(collection, 'second-campaign').zh).toHaveLength(1)
  })

  test('manages preset characters and tasks in both locales', () => {
    const parsed = parseCampaignCollection(
      JSON.stringify(zh),
      JSON.stringify(en)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    let collection = addCampaignCharacterPair(
      parsed.collection,
      'first-campaign'
    )
    collection = updateCampaignCharacterPair(collection, 'first-campaign', 1, {
      shared: { id: 'scout' },
      zh: { name: '斥候', summary: '发现危险。' },
      en: { name: 'Scout', summary: 'Spots danger.' },
    })
    expect(collection.en[0].presetCharacters[1]).toMatchObject({
      id: 'scout',
      name: 'Scout',
    })
    collection = deleteCampaignCharacterPair(collection, 'first-campaign', 1)
    expect(collection.zh[0].presetCharacters).toHaveLength(1)

    collection = addCampaignTaskPair(collection, 'first-campaign')
    collection = updateCampaignTaskPair(
      collection,
      'first-campaign',
      'new-task',
      {
        shared: {
          locationAreaId: 'test-camp',
          completionFlagKey: 'reached_test_camp',
          prerequisiteTaskIds: ['enter-forest'],
        },
        zh: { title: '抵达营地', objective: '前往测试营地。' },
        en: { title: 'Reach Camp', objective: 'Go to the test camp.' },
      }
    )
    collection = renameCampaignTaskPair(
      collection,
      'first-campaign',
      'new-task',
      'reach-camp'
    )
    expect(collection.zh[0].tasks[1]).toMatchObject({
      id: 'reach-camp',
      locationAreaId: 'test-camp',
      prerequisiteTaskIds: ['enter-forest'],
    })
    collection = deleteCampaignTaskPair(
      collection,
      'first-campaign',
      'reach-camp'
    )
    expect(collection.en[0].tasks).toHaveLength(1)
  })
})
