import assert from 'node:assert/strict'
import test from 'node:test'
import type { JsonObject } from '../src/check.ts'
import { completeReferenceFixture, draft, publish, worldSource } from './fixtures.ts'

function edited(mutate: (metadata: JsonObject, areas: JsonObject[]) => void, worldId = 'test') {
  const source = completeReferenceFixture(worldSource(({ metadata }) => {
    metadata.areas = [{ id: 'town', connectedAreas: ['wilds'] }, { id: 'wilds', type: 'adventure', connectedAreas: ['town'] }]
  }))
  source.worldId = worldId
  for (const { metadata } of Object.values(source.locales)) {
    ;(metadata.world as JsonObject).id = worldId
    metadata.areas = (metadata.areas as JsonObject[]).slice(0, 2)
    metadata.realms = [realm('coast', null)]
    mutate(metadata, metadata.areas as JsonObject[])
  }
  return source
}
const realm = (id: string, defaultAreaId: string | null, accessible = true): JsonObject => ({
  id, name: id, description: id, icon: '', accessible, defaultAreaId, connectedRealms: [], requirements: [], mapX: 0, mapY: 0,
})

test('publishes a world whose starting town leads into an adventure and back', () => {
  assert.equal(publish(edited(() => {})), '')
})

for (const [name, mutate] of [
  ['no areas', (metadata) => { metadata.areas = [] }],
  ['a locked town', (_, areas) => { areas[0]!.unlocked = false }],
  ['a locked adventure', (_, areas) => { areas[1]!.unlocked = false }],
  ['no way into the adventure', (_, areas) => { areas[0]!.connectedAreas = [] }],
  ['no way back to town', (_, areas) => { areas[1]!.connectedAreas = [] }],
  ['an adventure as the default area', (metadata) => { metadata.realms = [realm('realm', 'wilds')] }],
] as [string, (metadata: JsonObject, areas: JsonObject[]) => void][]) {
  test(`keeps a draft with ${name} but refuses to publish it`, () => {
    const source = edited(mutate)
    assert.equal(draft(source), '')
    assert.match(publish(source), /playable world|new games start here/)
  })
}

test('publishes a quest only with a condition or objectives that Engine can judge, and says what to add', () => {
  const source = (objectives: string[], conditions?: JsonObject[]) => completeReferenceFixture(worldSource(({ metadata }) => {
    metadata.quests = [{ id: 'letter', objectives: objectives.map((type) => ({ id: type, description: 'Read', type, target: 'fixture-wilds', count: 1 })), ...(conditions && { completionConditions: conditions }) }]
  }))
  assert.equal(publish(source(['explore'])), '')
  for (const [objectives, reason] of [[['custom'], /custom objective "custom" is done/], [['explore', 'custom'], /custom objective "custom" is done/], [[], /no objectives either/]] as const) {
    assert.equal(draft(source([...objectives])), '')
    for (const conditions of [undefined, []]) {
      const issues = publish(source([...objectives], conditions))
      assert.match(issues, /^metadata\.quests\["letter"\]\.completionConditions needs at least one condition.*flag_set/)
      assert.match(issues, reason)
    }
    assert.equal(publish(source([...objectives], [{ type: 'flag_set', target: 'letter-read' }])), '')
  }
})

test('resolves the starting area in the same order as Engine', () => {
  const withIsland = (realms: JsonObject[]) => edited((metadata, areas) => {
    areas.push({ ...areas[0]!, id: 'island', connectedAreas: [] })
    metadata.realms = realms
  })
  assert.equal(publish(withIsland([realm('a', 'island', false), realm('b', null), realm('c', 'town')])), '')
  assert.match(publish(withIsland([realm('a', 'town'), realm('test', 'island', false)])), /areas\["island"\]: new games start here/)
  // Without a realm that names an area, new games start in the first town, wherever it stands in the list.
  assert.equal(publish(edited((metadata, areas) => { metadata.realms = []; areas.reverse() })), '')
})

test('rejects IDs Engine cannot parse from the KV key and availability that differs by language', () => {
  assert.match(publish(edited(() => {}, 'bad:id')), /worldId: must be 1-128/)
  const source = edited(() => {})
  ;(source.locales.en.metadata.world as JsonObject).available = true
  assert.match(draft(source), /available must be the same in both languages/)
})
