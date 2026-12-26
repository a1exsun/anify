import { expect, it } from 'vitest'
import { TIDE_HARBOR, playableWorldSource } from '../tests/fixtures/playable-worlds.ts'
import { validatePublishedWorldSource, validateWorldSource, type JsonObject } from './content-contract.ts'

function edited(mutate: (metadata: JsonObject, areas: JsonObject[]) => void, worldId = 'world') {
  const source = playableWorldSource(worldId, TIDE_HARBOR)
  for (const locale of ['zh', 'en'] as const) {
    const metadata = source.locales[locale].metadata
    metadata.regions = [] // Its realm is what these tests replace.
    mutate(metadata, metadata.areas as JsonObject[])
  }
  return source
}
const realm = (id: string, defaultAreaId: string | null, accessible = true): JsonObject => ({
  id, name: id, description: id, icon: '', accessible, defaultAreaId, connectedRealms: [], requirements: [], mapX: 0, mapY: 0,
})

it('publishes a world whose starting town leads into an adventure and back', () => {
  expect(() => validatePublishedWorldSource(edited(() => {}))).not.toThrow()
})

it.each<[string, (metadata: JsonObject, areas: JsonObject[]) => void]>([
  ['no areas', (metadata) => { metadata.areas = [] }],
  ['a locked town', (_, areas) => { areas[0].unlocked = false }],
  ['a locked adventure', (_, areas) => { areas[1].unlocked = false }],
  ['no way into the adventure', (_, areas) => { areas[0].connectedAreas = [] }],
  ['no way back to town', (_, areas) => { areas[1].connectedAreas = [] }],
  ['an adventure as the default area', (metadata) => { metadata.realms = [realm('realm', 'wilds')] }],
])('keeps a draft with %s but refuses to publish it', (_, mutate) => {
  const source = edited(mutate)
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(/playable world|new games start here/)
})

it('resolves the starting area in the same order as Engine', () => {
  const withIsland = (realms: JsonObject[]) => edited((metadata, areas) => {
    areas.push({ ...areas[0], id: 'island', connectedAreas: [] })
    metadata.realms = realms
  })
  expect(() => validatePublishedWorldSource(withIsland([realm('a', 'island', false), realm('b', null), realm('c', 'town')]))).not.toThrow()
  expect(() => validatePublishedWorldSource(withIsland([realm('a', 'town'), realm('world', 'island', false)]))).toThrow(/areas\.island: new games start here/)
  // Without a realm that names an area, new games start in the first town, wherever it stands in the list.
  expect(() => validatePublishedWorldSource(edited((metadata, areas) => { metadata.realms = []; areas.reverse() }))).not.toThrow()
})

it('rejects IDs Engine cannot parse from the KV key and availability that differs by language', () => {
  expect(() => validatePublishedWorldSource(edited(() => {}, 'bad:id'))).toThrow(/worldId must be 1-128/)
  const source = edited(() => {})
  ;(source.locales.en.metadata.world as JsonObject).available = false
  expect(() => validateWorldSource(source)).toThrow(/available shared field must match/)
})
