import assert from 'node:assert/strict'
import test from 'node:test'
import { draft, publish, worldSource, type LocaleSource } from './fixtures.ts'
import { sampleWorld } from './sample.ts'

// A value of the wrong kind is refused in completeness.test.ts, for every field at once.
// Each is named by the place that the error must name.
const invalid: Record<string, (locale: LocaleSource) => void> = {
  'metadata.areas["area"].type': l => { l.metadata.areas = [{ id: 'area', type: 'invalid' }] },
  'metadata.characters["actor"].live2d': l => { l.metadata.characters = [{ id: 'actor', live2d: '/model.png' }] },
  'metadata.characters["actor"].portrait': l => { l.metadata.characters = [{ id: 'actor', portrait: 'anthromyth/lynn.png' }] },
  'metadata.areas["area"].backgroundUrl': l => { l.metadata.areas = [{ id: 'area', backgroundUrl: 'forest.png' }] },
  'metadata.outfits["outfit"].thumbnail': l => { l.metadata.outfits = [{ id: 'outfit', thumbnail: '//outfit.png' }] },
  'metadata.enemies["enemy"].portrait': l => { l.metadata.enemies = [{ id: 'enemy', portrait: 'wolf.png' }] },
  'metadata.items["item"].icon': l => { l.metadata.items = [{ id: 'item', icon: 'items/potion.png' }] },
  'metadata.equipment["sword"].icon': l => { l.metadata.equipment = [{ id: 'sword', icon: 'sword.png' }] },
  'metadata.grimoire["spell"].icon': l => { l.metadata.grimoire = [{ id: 'spell', icon: 'fire.webp' }] },
  'metadata.realms["realm"].icon': l => { l.metadata.realms = [{ id: 'realm', icon: 'realm/icon.svg' }] },
  'metadata.world.coverImage': l => { l.metadata.world = { ...l.metadata.world as object, coverImage: 'covers/a.webp' } },
  'metadata.outfits["outfit"].live2d': l => { l.metadata.outfits = [{ id: 'outfit', live2d: 49 }] },
  'metadata.characters["actor"].role': l => { l.metadata.characters = [{ id: 'actor', role: 'invalid' }] },
  'metadata.outfits["outfit"].rarity': l => { l.metadata.outfits = [{ id: 'outfit', rarity: 'invalid' }] },
  'metadata.equipment["sword"].stats[0].value': l => { l.metadata.equipment = [{ id: 'sword', stats: [{ name: 'HP', value: 0.5 }] }] },
  'metadata.equipment["sword"].level': l => { l.metadata.equipment = [{ id: 'sword', level: 1.5 }] },
  'metadata.grimoire["spell"].action.target': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'invalid', conditions: [], effects: [] } }] },
  'metadata.grimoire["spell"].action.effects[0].type': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [], effects: [{ type: 'unknown' }] } }] },
  'metadata.grimoire["spell"].action.conditions[0].amount': l => { l.metadata.grimoire = [{ id: 'spell', action: { target: 'self', conditions: [{ type: 'resource_enough', resource: 'mp' }], effects: [] } }] },
  'metadata.regions["region"].fogState': l => { l.metadata.regions = [{ id: 'region', fogState: 'invalid' }] },
  'metadata.quests["quest"].rewards[0].type': l => { l.metadata.quests = [{ id: 'quest', rewards: [{ type: 'invalid', amount: 1 }] }] },
  'metadata.starterKit.grants is required': l => { l.metadata.starterKit = { enabled: false } },
  'metadata.starterKit.grants[0].quantity': l => { l.metadata.starterKit = { enabled: true, grants: [{ itemId: 'item', quantity: 0 }] } },
  'metadata.enemies["enemy"].drops': l => { l.metadata.enemies = [{ id: 'enemy', drops: {} }] },
  'metadata.quests["quest"].objectives["o"].count': l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'o', count: '2' }] }] },
  'metadata.areas["town"].connectedAreas[0]': l => { l.metadata.areas = [{ id: 'town', connectedAreas: [3] }] },
  'metadata.outfits["outfit"].characterId': l => { l.metadata.outfits = [{ id: 'outfit', characterId: {} }] },
  'campaigns["campaign"].tasks: contains duplicate ids': l => { l.campaigns = [{ id: 'campaign', tasks: [{ id: 'same' }, { id: 'same' }] }] },
  'metadata.quests["quest"].objectives: contains duplicate ids': l => { l.metadata.quests = [{ id: 'quest', objectives: [{ id: 'same' }, { id: 'same' }] }] },
}
for (const dimension of ['outfits', 'enemies', 'grimoire', 'realms', 'regions', 'areas', 'characters', 'items', 'equipment', 'quests']) {
  invalid[`metadata.${dimension}: contains duplicate ids`] = l => { l.metadata[dimension] = [{ id: 'same' }, { id: 'same' }] }
}
for (const [place, mutate] of Object.entries(invalid)) {
  test(`rejects a malformed draft at ${place} even when both locales agree`, () => {
    const issues = draft(worldSource(mutate))
    assert.ok(issues.includes(`${place}`), issues)
  })
}

test('a draft may lack the name of its author, and a world for players may not', () => {
  const named = (author: unknown) => ({ ...sampleWorld(), author })
  assert.equal(draft(named('')), '')
  assert.equal(publish(named('x'.repeat(80))), '')
  for (const author of ['', '  ']) assert.equal(publish(named(author)), 'author: must not be empty')
  for (const check of [draft, publish]) {
    assert.equal(check(named(undefined)), 'author is required')
    assert.equal(check(named('x'.repeat(81))), 'author: must have at most 80 characters')
    assert.match(check(named(7)), /^author: /)
  }
})

test('accepts the pictures of the main world, which the website itself serves', () => {
  const source = worldSource(({ metadata }) => {
    metadata.world = { ...metadata.world as object, coverImage: '/worlds/cover.png' }
    metadata.characters = ['a', 'b', 'c'].map(id => ({ id, portrait: '/Character_sample.png' }))
  })
  assert.equal(draft(source), '')
})

test('preserves valid supplied fields and unknown sections without coercion, defaults or stripping', () => {
  const source = worldSource(({ metadata }) => {
    metadata.areas = [{ id: 'area', unlocked: false, mapX: -1.25, backgroundUrl: null, realmId: 'future-realm' }]
    metadata.characters = [{ id: 'actor', attributes: { custom: 1.5 }, live2d: '/r2/anthromyth/lyra/rig.json', portrait: '/r2/anthromyth/lyra/body.png' }]
    metadata.grimoire = [{ id: 'spell', playerLearnable: false, action: { target: 'self', conditions: [{ type: 'in_field' }], effects: [{ type: 'resource_delta', resource: 'mp', amount: -5 }], cooldownTurns: 0 } }]
    metadata.items = [{ id: 'letter', icon: '📜' }, { id: 'coin', icon: '/r2/coin.png' }]
    metadata.dialogues = { greeting: { id: 'greeting', nodes: [] } }
    metadata.shop = [{ id: 'old-shop-entry' }]
  })
  const before = structuredClone(source)
  assert.equal(draft(source), '')
  assert.deepEqual(source, before)
})
