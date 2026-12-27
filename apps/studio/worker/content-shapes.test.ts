import { expect, it } from 'vitest'
import { worldSource } from '../tests/fixtures/content.ts'
import { validateWorldSource, type WorldLocaleSource } from './content-contract.ts'

// A value of the wrong kind is refused in content-completeness.test.ts, for every field at once.
// Each is named by the place that the error must name.
const invalid: Record<string, (locale: WorldLocaleSource) => void> = {
  'metadata.areas[0].type': l => { l.metadata.areas = [{ id: 'area', type: 'invalid' }] },
  'metadata.characters[0].live2d': l => { l.metadata.characters = [{ id: 'actor', live2d: '/model.png' }] },
  'metadata.characters[0].portrait': l => { l.metadata.characters = [{ id: 'actor', portrait: 'anthromyth/lynn.png' }] },
  'metadata.areas[0].backgroundUrl': l => { l.metadata.areas = [{ id: 'area', backgroundUrl: 'forest.png' }] },
  'metadata.outfits[0].thumbnail': l => { l.metadata.outfits = [{ id: 'outfit', thumbnail: '//outfit.png' }] },
  'metadata.enemies[0].portrait': l => { l.metadata.enemies = [{ id: 'enemy', portrait: 'wolf.png' }] },
  'metadata.items[0].icon': l => { l.metadata.items = [{ id: 'item', icon: 'items/potion.png' }] },
  'metadata.equipment[0].icon': l => { l.metadata.equipment = [{ id: 'sword', icon: 'sword.png' }] },
  'metadata.grimoire[0].icon': l => { l.metadata.grimoire = [{ id: 'spell', icon: 'fire.webp' }] },
  'metadata.realms[0].icon': l => { l.metadata.realms = [{ id: 'realm', icon: 'realm/icon.svg' }] },
  'metadata.world.coverImage': l => { l.metadata.world = { ...l.metadata.world as object, coverImage: 'covers/a.webp' } },
  'metadata.outfits[0].live2d': l => { l.metadata.outfits = [{ id: 'outfit', live2d: 49 }] },
  'metadata.characters[0].role': l => { l.metadata.characters = [{ id: 'actor', role: 'invalid' }] },
  'metadata.outfits[0].rarity': l => { l.metadata.outfits = [{ id: 'outfit', rarity: 'invalid' }] },
  'metadata.equipment[0].stats.0.value': l => { l.metadata.equipment = [{ id: 'sword', stats: [{ name: 'ATK', value: '7' }] }] },
  'metadata.equipment[0].level': l => { l.metadata.equipment = [{ id: 'sword', level: 1.5 }] },
  'metadata.grimoire[0].action.target': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'invalid', conditions: [], effects: [] } }] },
  'metadata.grimoire[0].action.effects.0.type': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [], effects: [{ type: 'unknown' }] } }] },
  'metadata.grimoire[0].action.conditions.0.amount': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [{ type: 'resource_enough', resource: 'mp' }], effects: [] } }] },
  'metadata.regions[0].fogState': l => { l.metadata.regions = [{ id: 'region', fogState: 'invalid' }] },
  'metadata.quests[0].rewards.0.type': l => { l.metadata.quests = [{ id: 'quest', rewards: [{ type: 'invalid', amount: 1 }] }] },
  'metadata.starterKit.grants must': l => { l.metadata.starterKit = { enabled: false } },
  'metadata.starterKit.grants[0].quantity': l => { l.metadata.starterKit = { enabled: true, grants: [{ itemId: 'item', quantity: 0 }] } },
  'metadata.enemies[0].drops': l => { l.metadata.enemies = [{ id: 'enemy', drops: {} }] },
  'metadata.quests[0].objectives.0.count': l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'o', count: '2' }] }] },
  'metadata.areas[0].connectedAreas.0': l => { l.metadata.areas = [{ id: 'town', connectedAreas: [3] }] },
  'metadata.outfits[0].characterId': l => { l.metadata.outfits = [{ id: 'outfit', characterId: {} }] },
  'campaigns.campaign.tasks contains duplicate ids': l => { l.campaigns = [{ id: 'campaign', tasks: [{ id: 'same' }, { id: 'same' }] }] },
  'metadata.quests.quest.objectives contains duplicate ids': l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'same' }, { id: 'same' }] }] },
}
for (const dimension of ['outfits', 'enemies', 'grimoire', 'realms', 'regions', 'areas', 'characters', 'items', 'equipment', 'quests']) {
  invalid[`metadata.${dimension} contains duplicate ids`] = l => { l.metadata[dimension] = [{ id: 'same' }, { id: 'same' }] }
}
it.each(Object.entries(invalid))('rejects a malformed draft at %s even when both locales agree', (place, mutate) => {
  expect(() => validateWorldSource(worldSource(mutate))).toThrow(place)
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
    metadata.characters = [{ id: 'actor', attributes: { custom: 1.5 }, live2d: '/r2/anthromyth/lyra/rig.json', portrait: '/r2/anthromyth/lyra/body.png' }]
    metadata.grimoire = [{ id: 'spell', playerLearnable: false, action: { target: 'self', conditions: [{ type: 'in_field' }], effects: [{ type: 'resource_delta', resource: 'mp', amount: -5 }], cooldownTurns: 0 } }]
    metadata.items = [{ id: 'letter', icon: '📜' }, { id: 'coin', icon: '/r2/coin.png' }]
    metadata.dialogues = { greeting: { id: 'greeting', nodes: [] } }
    metadata.shop = [{ id: 'old-shop-entry' }]
  })
  const before = structuredClone(source)
  expect(validateWorldSource(source)).toEqual(before)
})
