import { describe, expect, it } from 'vitest'
import { completeReferenceFixture } from '../tests/fixtures/content.ts'
import {
  createEmptyWorldSource,
  validatePublishedWorldSource,
  validateWorldSource,
  type JsonObject,
  type WorldSourceSnapshot,
} from './content-contract.ts'

const openings = {
  zh: { narrative: '圣枢院的密档阁在夜里只剩下烛火。', choices: ['调阅深层档案架', '独自越过铁栅', '先誊抄时间戳'] },
  en: { narrative: 'Only candlelight remains in the sealed archive.', choices: ['Request the deep stacks', 'Slip past the grille', 'Copy the timestamps'] },
}

function campaignZeroSource(): WorldSourceSnapshot {
  const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
  for (const locale of ['zh', 'en'] as const) {
    const metadata = source.locales[locale].metadata
    metadata.areas = [
      { id: 'chaos-space', type: 'town', connectedAreas: ['sancuria'] },
      { id: 'sancuria', type: 'adventure', connectedAreas: ['chaos-space', 'plaza'] },
      { id: 'plaza', type: 'town', connectedAreas: [] },
    ]
    metadata.enemies = [{ id: 'corrupted-forest-wolf' }]
    ;(metadata.world as JsonObject).campaignZero = { originAreaId: 'chaos-space', areaId: 'sancuria', opening: structuredClone(openings[locale]) }
  }
  return completeReferenceFixture(source)
}

function edit(mutate: (zh: JsonObject, en: JsonObject) => void): WorldSourceSnapshot {
  const source = campaignZeroSource()
  mutate(source.locales.zh.metadata, source.locales.en.metadata)
  return source
}

const campaignZero = (metadata: JsonObject) => (metadata.world as JsonObject).campaignZero as JsonObject
const area = (metadata: JsonObject, id: string) => (metadata.areas as JsonObject[]).find((entry) => entry.id === id)!

describe('Campaign 0 world configuration', () => {
  it('publishes a localized opening with a dedicated origin town', () => {
    expect(() => validatePublishedWorldSource(campaignZeroSource())).not.toThrow()
  })

  it('requires both languages for the opening and exactly three choices', () => {
    expect(() => validatePublishedWorldSource(edit((zh) => {
      (campaignZero(zh).opening as JsonObject).narrative = ''
    }))).toThrow(/campaignZero\.opening\.narrative requires both Chinese and English/)
    expect(() => validatePublishedWorldSource(edit((_, en) => {
      ((campaignZero(en).opening as JsonObject).choices as string[])[1] = ' '
    }))).toThrow(/choices\[1\] requires both Chinese and English/)
    expect(() => validateWorldSource(edit((zh, en) => {
      for (const metadata of [zh, en]) ((campaignZero(metadata).opening as JsonObject).choices as string[]).pop()
    }))).toThrow(/choices/)
  })

  it('keeps the origin and area identical across locales', () => {
    expect(() => validateWorldSource(edit((_, en) => {
      campaignZero(en).areaId = 'plaza'
    }))).toThrow(/shared field must match across locales/)
  })

  it('rejects worlds that would leak players out of Campaign 0 or stop them in it', () => {
    const cases: Array<[(metadata: JsonObject) => void, RegExp]> = [
      [(metadata) => { (area(metadata, 'chaos-space').connectedAreas as string[]).push('plaza') }, /origin town must connect only to the Campaign 0 area/],
      [(metadata) => { area(metadata, 'chaos-space').shopItemIds = ['potion']; metadata.items = [{ id: 'potion', name: 'Potion', description: 'Potion', type: 'consumable', rarity: 'common', icon: '', stackable: true, maxStack: 10, price: 1 }] }, /must not sell items/],
      [(metadata) => { area(metadata, 'chaos-space').unlocked = false }, /originAreaId must reference an unlocked town/],
      [(metadata) => { area(metadata, 'chaos-space').type = 'adventure' }, /originAreaId must reference an unlocked town/],
      [(metadata) => { area(metadata, 'sancuria').connectedAreas = ['plaza'] }, /in both directions/],
      [(metadata) => { area(metadata, 'sancuria').unlocked = false }, /areaId must reference an unlocked adventure area/],
      [(metadata) => { area(metadata, 'plaza').type = 'adventure' }, /exactly one other unlocked town/],
      [(metadata) => { area(metadata, 'sancuria').type = 'town' }, /areaId must reference an unlocked adventure area/],
      [(metadata) => { area(metadata, 'plaza').unlocked = false }, /exactly one other unlocked town/],
      [(metadata) => { campaignZero(metadata).areaId = 'missing' }, /campaignZero\.areaId references unknown ID missing/],
      // Engine asks for this battle in step 9, and without the enemy no player could go on.
      [(metadata) => { metadata.enemies = [] }, /campaignZero needs the enemy "corrupted-forest-wolf"/],
    ]
    for (const [mutate, error] of cases) {
      expect(() => validatePublishedWorldSource(edit((zh, en) => { mutate(zh); mutate(en) }))).toThrow(error)
    }
  })

  it('lets drafts keep missing Campaign 0 references until publication', () => {
    const draft = edit((zh, en) => {
      for (const metadata of [zh, en]) campaignZero(metadata).areaId = 'not-authored-yet'
    })
    expect(() => validateWorldSource(draft)).not.toThrow()
    expect(() => validatePublishedWorldSource(draft)).toThrow(/references unknown ID not-authored-yet/)
  })
})
