import { describe, expect, test } from 'vitest'
import {
  campaignZeroOf,
  parseWorldPair,
  publicationNotice,
  setCampaignZeroEnabled,
  updateCampaignZero,
  updateWorldPair,
} from './world-editor-model'

const base = {
  id: 'anthromyth',
  name: '山海志异',
  description: '世界描述',
  version: '1.0.0',
  type: 'campaign',
  available: true,
}

describe('world editor model', () => {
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

  test('edits the initial party in both languages without changing its order', () => {
    const parsed = parseWorldPair(JSON.stringify(base), JSON.stringify(base))
    if (!parsed.pair) throw new Error(parsed.error)
    const updated = updateWorldPair(parsed.pair, {
      shared: { initialPartyCharacterIds: ['b', 'a'] },
    })
    const roundTrip = parseWorldPair(
      JSON.stringify(updated.zh),
      JSON.stringify(updated.en)
    )
    expect(roundTrip.pair?.zh.initialPartyCharacterIds).toEqual(['b', 'a'])
    expect(roundTrip.pair?.en.initialPartyCharacterIds).toEqual(['b', 'a'])
  })
  test('parses aligned bilingual world metadata', () => {
    const parsed = parseWorldPair(
      JSON.stringify(base),
      JSON.stringify({ ...base, name: 'Anthromyth', description: 'World copy' })
    )
    expect(parsed.error).toBeNull()
    expect(parsed.pair?.en.name).toBe('Anthromyth')
  })

  test('keeps shared fields aligned and localized copy separate', () => {
    const parsed = parseWorldPair(
      JSON.stringify(base),
      JSON.stringify({ ...base, name: 'Anthromyth', description: 'World copy' })
    )
    if (!parsed.pair) throw new Error(parsed.error)
    const next = updateWorldPair(parsed.pair, {
      shared: {
        version: '1.1.0',
      },
      en: { name: 'New Anthromyth' },
    })
    expect(next.zh.version).toBe('1.1.0')
    expect(next.en.version).toBe('1.1.0')
    expect(next.zh.name).toBe('山海志异')
    expect(next.en.name).toBe('New Anthromyth')
  })
})

describe('Campaign 0 editing', () => {
  test('shares area IDs across languages and localizes the opening', () => {
    const parsed = parseWorldPair(JSON.stringify(base), JSON.stringify(base))
    if (!parsed.pair) throw new Error(parsed.error)
    const enabled = setCampaignZeroEnabled(parsed.pair, true)
    const edited = updateCampaignZero(
      updateCampaignZero(enabled, {
        originAreaId: 'chaos-space',
        areaId: 'sancuria',
        zh: { narrative: '密档阁深夜。' },
      }),
      {
        en: {
          narrative: 'Night in the archive.',
          choices: ['One', 'Two', 'Three'],
        },
      }
    )
    const roundTrip = parseWorldPair(
      JSON.stringify(edited.zh),
      JSON.stringify(edited.en)
    )
    if (!roundTrip.pair) throw new Error(roundTrip.error)
    expect(campaignZeroOf(roundTrip.pair.zh)).toEqual({
      originAreaId: 'chaos-space',
      areaId: 'sancuria',
      opening: { narrative: '密档阁深夜。', choices: ['', '', ''] },
    })
    expect(campaignZeroOf(roundTrip.pair.en)).toEqual({
      originAreaId: 'chaos-space',
      areaId: 'sancuria',
      opening: {
        narrative: 'Night in the archive.',
        choices: ['One', 'Two', 'Three'],
      },
    })
    const disabled = setCampaignZeroEnabled(roundTrip.pair, false)
    expect(campaignZeroOf(disabled.zh)).toBeNull()
    expect(campaignZeroOf(disabled.en)).toBeNull()
  })

  test('rejects malformed Campaign 0 JSON', () => {
    const parsed = parseWorldPair(
      JSON.stringify({
        ...base,
        campaignZero: {
          originAreaId: 'chaos-space',
          areaId: 'sancuria',
          opening: { narrative: 'x', choices: 'one' },
        },
      }),
      JSON.stringify(base)
    )
    expect(parsed.error).toMatch(
      /campaignZero\.opening\.choices must be a string array/
    )
  })
})
