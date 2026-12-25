import { describe, expect, it } from 'vitest'
import { contentReferenceIssues } from './content-references.ts'
import { completeReferenceFixture } from '../tests/fixtures/content.ts'
import { buildPublishedBundle, createEmptyWorldSource, validatePublishedWorldSource, validateWorldSource, type JsonObject, type WorldLocaleSource } from './content-contract.ts'

function linkedSource() {
  const source = createEmptyWorldSource('anthromyth', 'Reference lifecycle')
  for (const locale of ['zh', 'en'] as const) {
    const data = source.locales[locale]
    const m = data.metadata
    ;(m.world as JsonObject).defaultCharacter = 'actor'
    ;(m.world as JsonObject).initialPartyCharacterIds = ['actor']
    m.areas = [{ id: 'town', realmId: 'realm', regionId: 'region', scene: 'room', connectedAreas: ['forest'], shopItemIds: ['item'], encounterEnemyIds: ['enemy'] }, { id: 'forest', connectedAreas: ['town'] }]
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
    }, { id: 'prior' }]
    m.scenes = {
      room: { id: 'room', name: 'Room', splatUrl: '/room.spz', spawnPosition: { x: 0, y: 0, z: 0 }, floorY: 0, walls: [], interactionPoints: [] },
      lobby: { id: 'lobby', name: 'Lobby', splatUrl: '/lobby.spz', spawnPosition: { x: 0, y: 0, z: 0 }, floorY: 0, walls: [], interactionPoints: [{ id: 'door', name: 'Door', position: { x: 0, y: 0, z: 0 }, radius: 1, action: { type: 'scene-switch', target: 'room' } }] },
    }
    data.sceneCatalog = [{ id: 'catalog', sceneId: 'room' }]
    data.campaigns = [{ id: 'campaign', prerequisiteCampaignIds: ['prior-campaign'], tasks: [{ id: 'start', locationAreaId: 'town' }, { id: 'end', locationAreaId: 'forest', prerequisiteTaskIds: ['start'] }] }, { id: 'prior-campaign' }]
  }
  return completeReferenceFixture(source)
}

const deletions: Array<{ name: string; remove: (l: WorldLocaleSource) => void; paths: string[] }> = [
  { name: 'areas', remove: l => { l.metadata.areas = (l.metadata.areas as JsonObject[]).filter(a => a.id !== 'town'); }, paths: ['metadata.areas.forest.connectedAreas[0]', 'metadata.realms.realm.defaultAreaId', 'metadata.regions.region.defaultAreaId', 'metadata.characters.actor.location', 'metadata.quests.quest.location', 'metadata.quests.quest.objectives[3].target', 'metadata.quests.quest.completionConditions[2].target', 'campaigns.campaign.tasks.start.locationAreaId'] },
  { name: 'realms', remove: l => { l.metadata.realms = []; }, paths: ['metadata.areas.town.realmId', 'metadata.regions.region.realmId'] },
  { name: 'regions', remove: l => { l.metadata.regions = []; }, paths: ['metadata.areas.town.regionId'] },
  { name: 'characters', remove: l => { l.metadata.characters = []; }, paths: ['metadata.world.defaultCharacter', 'metadata.world.initialPartyCharacterIds[0]', 'metadata.outfits.outfit.characterId', 'metadata.quests.quest.giver', 'metadata.quests.quest.objectives[2].target'] },
  { name: 'items', remove: l => { l.metadata.items = []; }, paths: ['metadata.areas.town.shopItemIds[0]', 'metadata.enemies.enemy.drops[0].itemId', 'metadata.starterKit.grants[0].itemId', 'metadata.quests.quest.rewards[0].id'] },
  { name: 'equipment', remove: l => { l.metadata.equipment = []; }, paths: ['metadata.enemies.enemy.drops[1].itemId', 'metadata.starterKit.grants[1].itemId', 'metadata.quests.quest.objectives[1].target', 'metadata.quests.quest.rewards[1].id', 'metadata.quests.quest.completionConditions[0].target'] },
  { name: 'enemies', remove: l => { l.metadata.enemies = []; }, paths: ['metadata.areas.town.encounterEnemyIds[0]', 'metadata.quests.quest.objectives[0].target', 'metadata.quests.quest.completionConditions[1].target'] },
  { name: 'grimoire', remove: l => { l.metadata.grimoire = []; }, paths: ['metadata.enemies.enemy.abilities[0]', 'metadata.quests.quest.rewards[2].id'] },
  { name: 'quest prerequisite', remove: l => { l.metadata.quests = (l.metadata.quests as JsonObject[]).filter(q => q.id !== 'prior') }, paths: ['metadata.quests.quest.prerequisites[0]', 'metadata.quests.quest.nextQuest'] },
  { name: 'character quest', remove: l => { l.metadata.quests = []; }, paths: ['metadata.characters.actor.quests[0]'] },
  { name: 'campaign', remove: l => { l.campaigns = (l.campaigns as JsonObject[]).filter(c => c.id !== 'prior-campaign') }, paths: ['campaigns.campaign.prerequisiteCampaignIds[0]'] },
  { name: 'task', remove: l => { (l.campaigns[0] as JsonObject).tasks = ((l.campaigns[0] as JsonObject).tasks as JsonObject[]).filter(t => t.id !== 'start') }, paths: ['campaigns.campaign.tasks.end.prerequisiteTaskIds[0]'] },
  { name: 'scene', remove: l => { delete (l.metadata.scenes as JsonObject).room }, paths: ['metadata.areas.town.scene', 'sceneCatalog.catalog.sceneId', 'metadata.scenes.lobby.interactionPoints.door.action.target'] },
  { name: 'connected realm', remove: l => { l.metadata.realms = (l.metadata.realms as JsonObject[]).filter(r => r.id !== 'other-realm') }, paths: ['metadata.realms.realm.connectedRealms[0]'] },
]

describe('publication after referenced content deletion and restoration', () => {
  for (const { name, remove, paths } of deletions) {
    it(`keeps ${name} deletion in drafts, identifies dependants and restores the same bundle`, async () => {
      const original = linkedSource()
      const baseline = await buildPublishedBundle(original, 1, '2026-09-17T00:00:00Z')
      const source = structuredClone(original)
      for (const locale of ['zh', 'en'] as const) remove(source.locales[locale])
      const before = structuredClone(source)
      expect(validateWorldSource(source)).toBe(source)
      const issues = contentReferenceIssues(source, true)
      expect(issues.map(issue => issue.split(' references unknown ID ')[0]).sort()).toEqual(
        ['zh', 'en'].flatMap(locale => paths.map(path => `locales.${locale}.${path}`)).sort()
      )
      expect(() => validatePublishedWorldSource(source)).toThrow(/reference|requires an existing item/)
      await expect(buildPublishedBundle(source, 1, '2026-09-17T00:00:00Z')).rejects.toThrow(/reference|requires an existing item/)
      expect(source).toEqual(before)
      source.locales = structuredClone(original.locales)
      await expect(buildPublishedBundle(source, 1, '2026-09-17T00:00:00Z')).resolves.toEqual(baseline)
    })
  }
})

describe('draft syntax and reference repair', () => {
  for (const dimension of ['outfits', 'enemies', 'grimoire', 'realms', 'regions', 'areas', 'characters', 'items', 'equipment', 'quests']) {
    it(`rejects duplicate ${dimension} identities at the draft boundary`, () => {
      const source = createEmptyWorldSource('anthromyth', 'Test')
      for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata[dimension] = [{ id: 'same' }, { id: 'same' }]
      expect(() => validateWorldSource(source)).toThrow(/duplicate ids/)
    })
  }

  it('allows repairing or deleting a dangling reference before publication', async () => {
    const source = createEmptyWorldSource('anthromyth', 'Test')
    for (const locale of ['zh', 'en'] as const) {
      source.locales[locale].metadata.outfits = [{ id: 'outfit', characterId: 'actor' }]
      source.locales[locale].metadata.characters = [{ id: 'actor' }]
    }
    completeReferenceFixture(source)
    await expect(buildPublishedBundle(source, 1, '2026-09-16T00:00:00Z')).resolves.toHaveProperty('bundle')
    for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata.characters = []
    expect(() => validateWorldSource(source)).not.toThrow()
    expect(() => validatePublishedWorldSource(source)).toThrow(/characterId/)
    for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata.outfits = []
    expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
  })

  it('rejects reference syntax, numeric geometry and nested duplicate IDs even in drafts', () => {
    const mutations: Array<(locale: WorldLocaleSource) => void> = [
      l => { l.metadata.areas = [{ id: 'town', connectedAreas: [3] }] },
      l => { l.metadata.outfits = [{ id: 'outfit', characterId: {} }] },
      l => { l.metadata.scenes = { room: { id: 'room', spawnPosition: { x: 'bad', y: 0, z: 0 } } } },
      l => { l.campaigns = [{ id: 'campaign', tasks: [{ id: 'same' }, { id: 'same' }] }] },
      l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'same' }, { id: 'same' }] }] },
    ]
    for (const mutate of mutations) {
      const source = createEmptyWorldSource('anthromyth', 'Test')
      for (const locale of ['zh', 'en'] as const) mutate(source.locales[locale])
      expect(() => validateWorldSource(source)).toThrow()
    }
  })
})

it('permits draft prerequisite cycles but rejects publication for quests, campaigns and tasks', () => {
  const cases: Array<(locale: WorldLocaleSource) => void> = [
    l => { l.metadata.quests = [{ id: 'a', prerequisites: ['b'] }, { id: 'b', prerequisites: ['a'] }] },
    l => { l.campaigns = [{ id: 'a', prerequisiteCampaignIds: ['b'] }, { id: 'b', prerequisiteCampaignIds: ['a'] }] },
    l => { l.metadata.areas = [{ id: 'town' }]; l.campaigns = [{ id: 'campaign', tasks: [{ id: 'a', locationAreaId: 'town', prerequisiteTaskIds: ['b'] }, { id: 'b', locationAreaId: 'town', prerequisiteTaskIds: ['a'] }] }] },
    l => { l.metadata.quests = [{ id: 'self', prerequisites: ['self'] }] },
  ]
  for (const mutate of cases) {
    const source = createEmptyWorldSource('anthromyth', 'Test')
    for (const locale of ['zh', 'en'] as const) mutate(source.locales[locale])
    expect(() => validateWorldSource(source)).not.toThrow()
    expect(() => validatePublishedWorldSource(source)).toThrow(/prerequisite cycle/)
  }
})

it('accepts acyclic dependencies regardless of array order and allows geographic cycles', () => {
  const source = createEmptyWorldSource('anthromyth', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    const m = source.locales[locale].metadata
    m.areas = [{ id: 'town', connectedAreas: ['forest'] }, { id: 'forest', connectedAreas: ['town'] }]
    m.quests = [{ id: 'last', prerequisites: ['first', 'middle'] }, { id: 'middle', prerequisites: ['first'] }, { id: 'first' }]
    source.locales[locale].campaigns = [{ id: 'second', prerequisiteCampaignIds: ['first'] }, { id: 'first', tasks: [{ id: 'end', locationAreaId: 'town', prerequisiteTaskIds: ['start'] }, { id: 'start', locationAreaId: 'forest' }] }]
  }
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
})
