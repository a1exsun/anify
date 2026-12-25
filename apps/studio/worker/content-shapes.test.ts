import { expect, it } from 'vitest'
import { createEmptyWorldSource, validateWorldSource, type WorldLocaleSource } from './content-contract.ts'

const invalid: Record<string, (locale: WorldLocaleSource) => void> = {
  areaBoolean: l => { l.metadata.areas = [{ id: 'area', unlocked: 'false' }] },
  areaCoordinate: l => { l.metadata.areas = [{ id: 'area', mapX: '12' }] },
  areaType: l => { l.metadata.areas = [{ id: 'area', type: 'invalid' }] },
  characterAttributes: l => { l.metadata.characters = [{ id: 'actor', attributes: [] }] },
  characterAttributeValue: l => { l.metadata.characters = [{ id: 'actor', attributes: { strength: '10' } }] },
  characterRig: l => { l.metadata.characters = [{ id: 'actor', live2d: '/model.png' }] },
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
  sceneWalls: l => { l.metadata.scenes = { room: { id: 'room', walls: [{ start: { x: 0, y: 0, z: 0 }, end: { x: '1', y: 0, z: 0 }, height: 2 }] } } },
  sceneInteractionRadius: l => { l.metadata.scenes = { room: { id: 'room', interactionPoints: [{ id: 'point', radius: '2' }] } } },
  catalogBoolean: l => { l.sceneCatalog = [{ id: 'catalog', isUnlocked: 'false' }] },
  localizedText: l => { l.metadata.outfits = [{ id: 'outfit', name: { text: 'Name' } }] },
}
for (const [name, mutate] of Object.entries(invalid)) {
  it(`rejects malformed ${name} in drafts even when both locales agree`, () => {
    const source = createEmptyWorldSource('test', 'Test')
    for (const locale of ['zh', 'en'] as const) mutate(source.locales[locale])
    const before = structuredClone(source)
    expect(() => validateWorldSource(source)).toThrow()
    expect(source).toEqual(before)
  })
}
it('preserves valid supplied fields without coercion, defaults or stripping', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.areas = [{ id: 'area', unlocked: false, mapX: -1.25, scene: null, backgroundUrl: null, realmId: 'future-realm' }]
    source.locales[locale].metadata.characters = [{ id: 'actor', attributes: { custom: 1.5 }, live2d: 'anthromyth/lyra/rig.json' }]
    source.locales[locale].metadata.grimoire = [{ id: 'spell', playerLearnable: false, action: { target: 'self', conditions: [{ type: 'in_field' }], effects: [{ type: 'resource_delta', resource: 'mp', amount: -5 }], cooldownTurns: 0 } }]
  }
  const before = structuredClone(source)
  expect(validateWorldSource(source)).toBe(source)
  expect(source).toEqual(before)
})
