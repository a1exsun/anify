import { expect, test } from 'vitest'
import {
  addCampaignCharacterPair,
  addCampaignPair,
  addCampaignTaskPair,
  deleteCampaignCharacterPair,
  deleteCampaignTaskPair,
  parseCampaignCollection,
  renameCampaignTaskPair,
  updateCampaignCharacterPair,
  updateCampaignTaskPair,
} from './campaign-editor-model'

// The first campaign, task and character must stay as they are.
const { id, collection } = addCampaignPair(
  addCampaignPair({ zh: [], en: [] }).collection
)
const before = addCampaignTaskPair(addCampaignCharacterPair(collection, id), id)

test('manages preset characters in both languages', () => {
  const added = updateCampaignCharacterPair(
    addCampaignCharacterPair(before, id),
    id,
    1,
    {
      shared: { id: 'scout' },
      zh: { name: '斥候', summary: '发现危险。' },
      en: { name: 'Scout', summary: 'Spots danger.' },
    }
  )
  expect(added.zh[1].presetCharacters).toEqual([
    expect.objectContaining({ id: 'new-character' }),
    { id: 'scout', name: '斥候', summary: '发现危险。' },
  ])
  expect(added.en[1].presetCharacters).toEqual([
    expect.objectContaining({ id: 'new-character' }),
    { id: 'scout', name: 'Scout', summary: 'Spots danger.' },
  ])
  expect(deleteCampaignCharacterPair(added, id, 1)).toEqual(before)
})

test('manages tasks in both languages', () => {
  const shared = {
    locationAreaId: 'camp',
    completionFlagKey: 'reached_camp',
    prerequisiteTaskIds: ['enter-forest'],
  }
  const zh = { title: '抵达营地', objective: '前往营地。' }
  const en = { title: 'Reach Camp', objective: 'Go to the camp.' }
  let added = updateCampaignTaskPair(
    addCampaignTaskPair(before, id),
    id,
    'new-task-2',
    { shared, zh, en }
  )
  added = renameCampaignTaskPair(added, id, 'new-task-2', 'reach-camp')
  expect(added.zh[1].tasks).toEqual([
    before.zh[1].tasks[0],
    { id: 'reach-camp', ...shared, ...zh },
  ])
  expect(added.en[1].tasks).toEqual([
    before.zh[1].tasks[0],
    { id: 'reach-camp', ...shared, ...en },
  ])
  expect(() =>
    renameCampaignTaskPair(added, id, 'new-task', 'reach-camp')
  ).toThrow('already exists')
  expect(deleteCampaignTaskPair(added, id, 'reach-camp')).toEqual(before)
})

test('refuses languages with different tasks or preset characters', () => {
  for (const add of [addCampaignTaskPair, addCampaignCharacterPair])
    expect(
      parseCampaignCollection(
        JSON.stringify(before.zh),
        JSON.stringify(add(before, id).en)
      )
    ).toEqual({ collection: null, error: expect.any(String) })
})
