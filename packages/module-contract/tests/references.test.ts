import assert from 'node:assert/strict'
import test from 'node:test'
import type { JsonObject } from '../src/check.ts'
import { completeReferenceFixture, draft, publish, worldSource, type LocaleSource } from './fixtures.ts'

function linkedSource() {
  return completeReferenceFixture(worldSource(data => {
    const m = data.metadata
    ;(m.world as JsonObject).defaultCharacter = 'actor'
    ;(m.world as JsonObject).initialPartyCharacterIds = ['actor']
    m.areas = [{ id: 'town', realmId: 'realm', regionId: 'region', connectedAreas: ['forest'], shopItemIds: ['item'], encounterEnemyIds: ['enemy'] }, { id: 'forest', connectedAreas: ['town'] }]
    m.realms = [{ id: 'realm', defaultAreaId: 'town', connectedRealms: ['other-realm'] }, { id: 'other-realm' }]
    m.regions = [{ id: 'region', realmId: 'realm', defaultAreaId: 'town' }]
    m.characters = [{ id: 'actor', location: 'town', quests: ['quest'] }]
    m.outfits = [{ id: 'outfit', characterId: 'actor' }]
    m.items = [{ id: 'item', price: 1 }]
    m.equipment = [{ id: 'gear' }]
    m.grimoire = [{ id: 'ability' }]
    m.enemies = [{ id: 'enemy', abilities: ['ability'], drops: [{ itemId: 'item', chance: 1 }, { itemId: 'gear', chance: 1 }] }]
    m.starterKit = { enabled: true, grants: [{ itemId: 'item', quantity: 1 }, { itemId: 'gear', quantity: 1 }] }
    m.quests = [{
      id: 'quest', giver: 'actor', location: 'town', prerequisites: ['prior'], nextQuest: 'prior',
      objectives: [
        { id: 'kill', description: 'Kill', type: 'kill', target: 'enemy', count: 1 },
        { id: 'collect', description: 'Collect', type: 'collect', target: 'gear', count: 1 },
        { id: 'talk', description: 'Talk', type: 'talk', target: 'actor', count: 1 },
        { id: 'explore', description: 'Explore', type: 'explore', target: 'town', count: 1 },
      ],
      rewards: [{ type: 'item', id: 'item', amount: 1 }, { type: 'equipment', id: 'gear', amount: 1 }, { type: 'skill', id: 'ability', amount: 1 }],
      completionConditions: [{ type: 'item_acquired', target: 'gear' }, { type: 'enemy_defeated', target: 'enemy' }, { type: 'adventure_completed', target: 'town' }],
    }, { id: 'prior', completionConditions: [{ type: 'flag_set', target: 'done' }] }]
    data.campaigns = [{ id: 'campaign', prerequisiteCampaignIds: ['prior-campaign'], tasks: [{ id: 'start', locationAreaId: 'town' }, { id: 'end', locationAreaId: 'forest', prerequisiteTaskIds: ['start'] }] }, { id: 'prior-campaign' }]
  }))
}

const deletions: Array<{ name: string; remove: (l: LocaleSource) => void; paths: string[] }> = [
  { name: 'areas', remove: l => { l.metadata.areas = (l.metadata.areas as JsonObject[]).filter(a => a.id !== 'town'); }, paths: ['metadata.areas["forest"].connectedAreas[0]', 'metadata.realms["realm"].defaultAreaId', 'metadata.regions["region"].defaultAreaId', 'metadata.characters["actor"].location', 'metadata.quests["quest"].location', 'metadata.quests["quest"].objectives["explore"].target', 'metadata.quests["quest"].completionConditions[2].target', 'campaigns["campaign"].tasks["start"].locationAreaId'] },
  { name: 'realms', remove: l => { l.metadata.realms = []; }, paths: ['metadata.areas["town"].realmId', 'metadata.regions["region"].realmId'] },
  { name: 'regions', remove: l => { l.metadata.regions = []; }, paths: ['metadata.areas["town"].regionId'] },
  { name: 'characters', remove: l => { l.metadata.characters = []; }, paths: ['metadata.world.defaultCharacter', 'metadata.world.initialPartyCharacterIds[0]', 'metadata.outfits["outfit"].characterId', 'metadata.quests["quest"].giver', 'metadata.quests["quest"].objectives["talk"].target'] },
  { name: 'items', remove: l => { l.metadata.items = []; }, paths: ['metadata.areas["town"].shopItemIds[0]', 'metadata.enemies["enemy"].drops[0].itemId', 'metadata.starterKit.grants[0].itemId', 'metadata.quests["quest"].rewards["item"].id'] },
  { name: 'equipment', remove: l => { l.metadata.equipment = []; }, paths: ['metadata.enemies["enemy"].drops[1].itemId', 'metadata.starterKit.grants[1].itemId', 'metadata.quests["quest"].objectives["collect"].target', 'metadata.quests["quest"].rewards["gear"].id', 'metadata.quests["quest"].completionConditions[0].target'] },
  { name: 'enemies', remove: l => { l.metadata.enemies = []; }, paths: ['metadata.areas["town"].encounterEnemyIds[0]', 'metadata.quests["quest"].objectives["kill"].target', 'metadata.quests["quest"].completionConditions[1].target'] },
  { name: 'grimoire', remove: l => { l.metadata.grimoire = []; }, paths: ['metadata.enemies["enemy"].abilities[0]', 'metadata.quests["quest"].rewards["ability"].id'] },
  { name: 'quest prerequisite', remove: l => { l.metadata.quests = (l.metadata.quests as JsonObject[]).filter(q => q.id !== 'prior') }, paths: ['metadata.quests["quest"].prerequisites[0]', 'metadata.quests["quest"].nextQuest'] },
  { name: 'character quest', remove: l => { l.metadata.quests = []; }, paths: ['metadata.characters["actor"].quests[0]'] },
  { name: 'campaign', remove: l => { l.campaigns = (l.campaigns as JsonObject[]).filter(c => c.id !== 'prior-campaign') }, paths: ['campaigns["campaign"].prerequisiteCampaignIds[0]'] },
  { name: 'task', remove: l => { (l.campaigns[0] as JsonObject).tasks = ((l.campaigns[0] as JsonObject).tasks as JsonObject[]).filter(t => t.id !== 'start') }, paths: ['campaigns["campaign"].tasks["end"].prerequisiteTaskIds[0]'] },
  { name: 'connected realm', remove: l => { l.metadata.realms = (l.metadata.realms as JsonObject[]).filter(r => r.id !== 'other-realm') }, paths: ['metadata.realms["realm"].connectedRealms[0]'] },
]

test('publishes a world whose references all lead somewhere', () => {
  assert.equal(publish(linkedSource()), '')
})

for (const { name, remove, paths } of deletions) {
  test(`keeps a deletion of ${name} in drafts, but refuses to publish and names what depends on it`, () => {
    const source = linkedSource()
    for (const locale of ['zh', 'en'] as const) remove(source.locales[locale])
    assert.equal(draft(source), '')
    assert.deepEqual(publish(source).split('\n').map(issue => issue.split(' references unknown ID ')[0]).sort(),
      ['zh', 'en'].flatMap(locale => paths.map(path => `locales.${locale}.${path}`)).sort())
  })
}

for (const [name, mutate] of [
  ['quests', l => { l.metadata.quests = [{ id: 'a', prerequisites: ['b'] }, { id: 'b', prerequisites: ['a'] }] }],
  ['one quest', l => { l.metadata.quests = [{ id: 'self', prerequisites: ['self'] }] }],
  ['campaigns', l => { l.campaigns = [{ id: 'a', prerequisiteCampaignIds: ['b'] }, { id: 'b', prerequisiteCampaignIds: ['a'] }] }],
  ['tasks', l => { l.metadata.areas = [{ id: 'town' }]; l.campaigns = [{ id: 'campaign', tasks: [{ id: 'a', locationAreaId: 'town', prerequisiteTaskIds: ['b'] }, { id: 'b', locationAreaId: 'town', prerequisiteTaskIds: ['a'] }] }] }],
] as [string, (locale: LocaleSource) => void][]) {
  test(`permits a prerequisite cycle of ${name} in drafts but refuses to publish it`, () => {
    const source = completeReferenceFixture(worldSource(mutate))
    assert.equal(draft(source), '')
    assert.match(publish(source), /prerequisite cycle; blocked IDs: (a, b|self)$/)
  })
}

test('accepts acyclic dependencies regardless of array order and allows geographic cycles', () => {
  const source = worldSource(data => {
    data.metadata.areas = [{ id: 'town', connectedAreas: ['forest'] }, { id: 'forest', connectedAreas: ['town'] }]
    data.metadata.quests = Object.entries({ last: ['first', 'middle'], middle: ['first'], first: [] })
      .map(([id, prerequisites]) => ({ id, prerequisites, completionConditions: [{ type: 'flag_set', target: 'done' }] }))
    data.campaigns = [{ id: 'second', prerequisiteCampaignIds: ['first'] }, { id: 'first', tasks: [{ id: 'end', locationAreaId: 'town', prerequisiteTaskIds: ['start'] }, { id: 'start', locationAreaId: 'forest' }] }]
  })
  assert.equal(publish(completeReferenceFixture(source)), '')
})
