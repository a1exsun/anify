import { expect, test } from 'vitest'
import {
  campaignZeroOf,
  parseWorldPair,
  publicationNotice,
  setCampaignZeroEnabled,
  updateCampaignZero,
  updateWorldPair,
  type WorldPair,
} from './world-editor-model'

const base = {
  id: 'anthromyth',
  name: '山海志异',
  description: '世界描述',
  version: '1.0.0',
  type: 'campaign',
  available: true,
}
/** Reads the text of both languages, as after a save. */
function read({ zh, en }: { zh: object; en: object }): WorldPair {
  const parsed = parseWorldPair(JSON.stringify(zh), JSON.stringify(en))
  if (!parsed.pair) throw new Error(parsed.error)
  return parsed.pair
}

test('promises listing and entry only for available worlds, never privacy', () => {
  const on = publicationNotice(true, 3)
  const off = publicationNotice(false, 3)
  expect(on).toContain('will see this world in the adventure list')
  expect(off).toContain('will not see this world in the adventure list')
  expect(off).toContain('cannot enter it')
  expect(off).toContain('does not make it private or undo publication')
  for (const notice of [on, off]) {
    expect(notice).toContain('revision 3 becomes public')
    expect(notice).toContain('cannot be deleted')
  }
})

test('keeps shared fields aligned, the party in order and names separate', () => {
  const shared = { version: '1.1.0', initialPartyCharacterIds: ['b', 'a'] }
  const updated = updateWorldPair(read({ zh: base, en: base }), {
    shared,
    en: { name: 'Anthromyth' },
  })
  expect(read(updated)).toEqual({
    zh: { ...base, ...shared },
    en: { ...base, ...shared, name: 'Anthromyth' },
  })
})

test('shares the areas of Campaign 0 across languages and localizes the opening', () => {
  const areas = { originAreaId: 'chaos-space', areaId: 'sancuria' }
  const en = {
    narrative: 'Night in the archive.',
    choices: ['One', 'Two', 'Three'],
  }
  let pair = setCampaignZeroEnabled(read({ zh: base, en: base }), true)
  pair = updateCampaignZero(pair, {
    ...areas,
    zh: { narrative: '密档阁深夜。' },
  })
  pair = read(updateCampaignZero(pair, { en }))
  expect(campaignZeroOf(pair.zh)).toEqual({
    ...areas,
    opening: { narrative: '密档阁深夜。', choices: ['', '', ''] },
  })
  expect(campaignZeroOf(pair.en)).toEqual({ ...areas, opening: en })
  const disabled = setCampaignZeroEnabled(pair, false)
  expect(campaignZeroOf(disabled.zh)).toBeNull()
  expect(campaignZeroOf(disabled.en)).toBeNull()
})

test('rejects malformed Campaign 0 JSON', () => {
  const campaignZero = {
    originAreaId: 'chaos-space',
    areaId: 'sancuria',
    opening: { narrative: 'x', choices: 'one' },
  }
  expect(() => read({ zh: { ...base, campaignZero }, en: base })).toThrow(
    'campaignZero.opening.choices'
  )
})
