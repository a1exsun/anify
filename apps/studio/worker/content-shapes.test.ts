import { expect, it } from 'vitest'
import { worldSource } from '../tests/fixtures/content.ts'
import { validateWorldSource, type WorldLocaleSource } from './content-contract.ts'

const invalid: Record<string, (locale: WorldLocaleSource) => void> = {
  areaBoolean: l => { l.metadata.areas = [{ id: 'area', unlocked: 'false' }] },
  areaCoordinate: l => { l.metadata.areas = [{ id: 'area', mapX: '12' }] },
  areaType: l => { l.metadata.areas = [{ id: 'area', type: 'invalid' }] },
  characterAttributes: l => { l.metadata.characters = [{ id: 'actor', attributes: [] }] },
  characterAttributeValue: l => { l.metadata.characters = [{ id: 'actor', attributes: { strength: '10' } }] },
  characterRig: l => { l.metadata.characters = [{ id: 'actor', live2d: '/model.png' }] },
  characterPortrait: l => { l.metadata.characters = [{ id: 'actor', portrait: 'anthromyth/lynn.png' }] },
  areaBackground: l => { l.metadata.areas = [{ id: 'area', backgroundUrl: 'forest.png' }] },
  outfitThumbnail: l => { l.metadata.outfits = [{ id: 'outfit', thumbnail: '//outfit.png' }] },
  enemyPortrait: l => { l.metadata.enemies = [{ id: 'enemy', portrait: 'wolf.png' }] },
  itemIcon: l => { l.metadata.items = [{ id: 'item', icon: 'items/potion.png' }] },
  equipmentIcon: l => { l.metadata.equipment = [{ id: 'sword', icon: 'sword.png' }] },
  abilityIcon: l => { l.metadata.grimoire = [{ id: 'spell', icon: 'fire.webp' }] },
  realmIcon: l => { l.metadata.realms = [{ id: 'realm', icon: 'realm/icon.svg' }] },
  worldCover: l => { l.metadata.world = { ...l.metadata.world as object, coverImage: 'covers/a.webp' } },
  outfitRig: l => { l.metadata.outfits = [{ id: 'outfit', live2d: 49 }] },
  characterRole: l => { l.metadata.characters = [{ id: 'actor', role: 'invalid' }] },
  outfitRarity: l => { l.metadata.outfits = [{ id: 'outfit', rarity: 'invalid' }] },
  equipmentStats: l => { l.metadata.equipment = [{ id: 'sword', stats: [{ name: 'ATK', value: '7' }] }] },
  equipmentLevel: l => { l.metadata.equipment = [{ id: 'sword', level: 1.5 }] },
  itemStackable: l => { l.metadata.items = [{ id: 'item', stackable: 1 }] },
  itemStack: l => { l.metadata.items = [{ id: 'item', maxStack: '100' }] },
  enemyHealth: l => { l.metadata.enemies = [{ id: 'enemy', health: '100' }] },
  enemyDrops: l => { l.metadata.enemies = [{ id: 'enemy', drops: {} }] },
  abilityBoolean: l => { l.metadata.grimoire = [{ id: 'spell', playerLearnable: 'true' }] },
  abilityTarget: l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'invalid', conditions: [], effects: [] } }] },
  abilityEffects: l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [], effects: 'heal' } }] },
  abilityEffectAmount: l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [], effects: [{ type: 'heal', amount: '10' }] } }] },
  abilityEffectType: l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [], effects: [{ type: 'unknown' }] } }] },
  abilityCondition: l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [{ type: 'resource_enough', resource: 'mp' }], effects: [] } }] },
  realmBoolean: l => { l.metadata.realms = [{ id: 'realm', accessible: 1 }] },
  regionFog: l => { l.metadata.regions = [{ id: 'region', fogState: 'invalid' }] },
  questCount: l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'o', count: '2' }] }] },
  questReward: l => { l.metadata.quests = [{ id: 'quest', rewards: [{ type: 'invalid', amount: 1 }] }] },
  campaignTasks: l => { l.campaigns = [{ id: 'campaign', tasks: 'task' }] },
  campaignFlag: l => { l.campaigns = [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 1 }] }] },
  localizedText: l => { l.metadata.outfits = [{ id: 'outfit', name: { text: 'Name' } }] },
  starterKitGrants: l => { l.metadata.starterKit = { enabled: false } },
  starterKitQuantity: l => { l.metadata.starterKit = { enabled: true, grants: [{ itemId: 'item', quantity: 0 }] } },
  referenceInList: l => { l.metadata.areas = [{ id: 'town', connectedAreas: [3] }] },
  reference: l => { l.metadata.outfits = [{ id: 'outfit', characterId: {} }] },
  duplicateTasks: l => { l.campaigns = [{ id: 'campaign', tasks: [{ id: 'same' }, { id: 'same' }] }] },
  duplicateObjectives: l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'same' }, { id: 'same' }] }] },
}
for (const dimension of ['outfits', 'enemies', 'grimoire', 'realms', 'regions', 'areas', 'characters', 'items', 'equipment', 'quests']) {
  invalid[`duplicate ${dimension}`] = l => { l.metadata[dimension] = [{ id: 'same' }, { id: 'same' }] }
}
it.each(Object.entries(invalid))('rejects malformed %s in drafts even when both locales agree', (_, mutate) => {
  expect(() => validateWorldSource(worldSource(mutate))).toThrow()
})

it('accepts the pictures of the main world, which the website itself serves', () => {
  const source = worldSource(({ metadata }) => {
    metadata.world = { ...metadata.world as object, coverImage: '/worlds/anthromyth/cover.png' }
    metadata.characters = ['a', 'b', 'c'].map(id => ({ id, portrait: '/Character_sample.png' }))
  })
  expect(() => validateWorldSource(source)).not.toThrow()
})

it('preserves valid supplied fields and unknown sections without coercion, defaults or stripping', () => {
  const source = worldSource(({ metadata }) => {
    metadata.areas = [{ id: 'area', unlocked: false, mapX: -1.25, backgroundUrl: null, realmId: 'future-realm' }]
    metadata.characters = [{ id: 'actor', attributes: { custom: 1.5 }, live2d: '/r2/anthromyth/lyra/rig.json', portrait: 'https://example.test/lyra.png' }]
    metadata.grimoire = [{ id: 'spell', playerLearnable: false, action: { target: 'self', conditions: [{ type: 'in_field' }], effects: [{ type: 'resource_delta', resource: 'mp', amount: -5 }], cooldownTurns: 0 } }]
    metadata.items = [{ id: 'letter', icon: '📜' }, { id: 'coin', icon: '/r2/coin.png' }]
    metadata.dialogues = { greeting: { id: 'greeting', nodes: [] } }
    metadata.shop = [{ id: 'old-shop-entry' }]
  })
  const before = structuredClone(source)
  expect(validateWorldSource(source)).toEqual(before)
})
