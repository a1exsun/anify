import { expect, it } from 'vitest'
import { completeReferenceFixture, worldSource } from '../tests/fixtures/content.ts'
import { validatePublishedWorldSource, validateWorldSource, type JsonObject, type JsonValue, type WorldLocaleSource } from './content-contract.ts'

const publish = (change: Parameters<typeof worldSource>[0]) => () =>
  validatePublishedWorldSource(completeReferenceFixture(worldSource(change)))

it('validates initial party references and uniqueness', () => {
  const party = (ids: JsonValue) => publish(({ metadata }) => {
    metadata.characters = [{ id: 'ally-a' }, { id: 'ally-b' }]
    ;(metadata.world as JsonObject).initialPartyCharacterIds = ids
  })
  expect(party(['ally-b', 'ally-a'])).not.toThrow()
  for (const ids of [['missing'], ['ally-a', 'ally-a'], 'ally-a']) {
    expect(party(ids)).toThrow(/initialPartyCharacterIds/)
  }
  const reordered = worldSource()
  ;(reordered.locales.zh.metadata.world as JsonObject).initialPartyCharacterIds = ['ally-a', 'ally-b']
  ;(reordered.locales.en.metadata.world as JsonObject).initialPartyCharacterIds = ['ally-b', 'ally-a']
  expect(() => validateWorldSource(reordered)).toThrow(/party must match/)
})

it('validates the stock and prices of town shops', () => {
  const shop = (shopItemIds: JsonValue, price: JsonValue = 30, type = 'town') => publish(({ metadata }) => {
    metadata.items = [{ id: 'potion', price }]
    metadata.areas = [{ id: 'town', type, shopItemIds }]
  })
  expect(shop(['potion'])).not.toThrow()
  for (const stock of [['missing'], ['potion', 'potion'], [7], [''], 'potion']) {
    expect(shop(stock)).toThrow(/shop/)
  }
  for (const price of [null, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(shop(['potion'], price)).toThrow(/price/)
  }
  expect(shop(['potion'], 30, 'adventure')).toThrow(/only towns/)
})

it('validates the enemies that an area can meet', () => {
  const encounters = (encounterEnemyIds: JsonValue) => publish(({ metadata }) => {
    metadata.enemies = [{ id: 'wolf' }]
    metadata.areas = [{ id: 'mine', encounterEnemyIds }]
  })
  expect(encounters(['wolf'])).not.toThrow()
  expect(encounters([])).not.toThrow()
  for (const ids of [['missing'], ['wolf', 'wolf'], [''], [7], 'wolf']) {
    expect(encounters(ids)).toThrow(/encounterEnemyIds/)
  }
})

it.each(['health', 'experience', 'gold'])('refuses to publish an enemy whose %s would spoil every victory over it', (field) => {
  const enemy = (value: number) => publish(({ metadata }) => { metadata.enemies = [{ id: 'wolf', [field]: value }] })
  const least = field === 'health' ? 1 : 0
  expect(enemy(least)).not.toThrow()
  expect(enemy(least - 1)).toThrow(new RegExp(`enemies\\.wolf\\.${field} must`))
})

it('permits declared translated text and different object-key order', () => {
  const source = worldSource()
  source.locales.zh.metadata.characters = [{ id: 'actor', name: '角色', description: '描述', personality: '安静', attributes: { strength: 7, agility: 8 } }]
  source.locales.en.metadata.characters = [{ attributes: { agility: 8, strength: 7 }, description: 'Description', name: 'Actor', id: 'actor', personality: 'Quiet' }]
  source.locales.zh.campaigns = [{ id: 'campaign', title: '标题', tasks: [{ id: 'task', title: '任务', objective: '调查', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  source.locales.en.campaigns = [{ id: 'campaign', title: 'Title', tasks: [{ id: 'task', title: 'Task', objective: 'Investigate', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  expect(() => validateWorldSource(source)).not.toThrow()
})

it.each<[string, JsonObject[], JsonObject[]]>([
  ['areas', [{ id: 'mine', shopItemIds: ['potion'] }], [{ id: 'mine', shopItemIds: [] }]],
  ['areas', [{ id: 'mine', encounterEnemyIds: ['wolf'] }], [{ id: 'mine', encounterEnemyIds: ['goblin'] }]],
  ['areas', [{ id: 'mine' }], []],
  ['characters', [{ id: 'actor', attributes: { strength: 7 } }], [{ id: 'actor', attributes: { strength: 8 } }]],
  ['outfits', [{ id: 'outfit', characterId: 'a' }], [{ id: 'outfit', characterId: 'b' }]],
  ['outfits', [{ id: 'outfit', characterId: 'a' }], [{ id: 'outfit' }]],
  ['enemies', [{ id: 'enemy', portrait: '/a.png' }], [{ id: 'enemy', portrait: '/b.png' }]],
  ['equipment', [{ id: 'sword', stats: [{ name: 'ATK', value: 5 }] }], [{ id: 'sword', stats: [{ name: 'DEF', value: 5 }] }]],
  ['grimoire', [{ id: 'skill', action: { effects: [{ type: 'damage', amount: 5 }] } }], [{ id: 'skill', action: { effects: [{ type: 'damage', amount: 6 }] } }]],
  ['quests', [{ id: 'first' }, { id: 'second' }], [{ id: 'second' }, { id: 'first' }]],
  ['campaigns', [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'a' }] }], [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'b' }] }]],
])('rejects drafts whose %s differ between the languages (%#)', (dimension, zh, en) => {
  const source = worldSource()
  for (const [locale, entries] of [['zh', zh], ['en', en]] as const) {
    if (dimension === 'campaigns') source.locales[locale].campaigns = entries
    else source.locales[locale].metadata[dimension] = entries
  }
  expect(() => validateWorldSource(source)).toThrow(/shared field/)
})

const kit = (enabled: boolean, ...grants: JsonObject[]) => ({ metadata }: WorldLocaleSource) => { metadata.starterKit = { enabled, grants } }
it.each<[string, (data: WorldLocaleSource, locale: string) => void, RegExp]>([
  ['an enabled starter kit without items', kit(true), /must not be empty/],
  ['a starter kit that names no item', kit(true, { itemId: ' ', quantity: 1 }), /itemId must be/],
  ['a starter kit with half an item', kit(true, { itemId: 'potion', quantity: 1.5 }), /quantity must be/],
  ['a starter kit with one item twice', kit(true, { itemId: 'potion', quantity: 1 }, { itemId: 'potion', quantity: 2 }), /duplicate itemIds/],
  ['a starter kit that depends on the language', (data, locale) => kit(true, { itemId: 'potion', quantity: locale === 'zh' ? 1 : 2 })(data), /starterKit must be identical/],
  ['documents in one language only', (data, locale) => { if (locale === 'zh') data.documents.guide = {} }, /documents must have identical keys/],
  ['the ID of another world', ({ metadata }) => { (metadata.world as JsonObject).id = 'other' }, /world\.id must equal test/],
  ['a world without a name', ({ metadata }) => { (metadata.world as JsonObject).name = ' ' }, /name must be a non-empty string/],
  ['more content than one revision can hold', ({ documents }) => { documents.guide = 'x'.repeat(450_000) }, /maximum is 900000/],
])('refuses drafts with %s', (_, change, message) => {
  const source = worldSource()
  for (const locale of ['zh', 'en'] as const) change(source.locales[locale], locale)
  expect(() => validateWorldSource(source)).toThrow(message)
})
