import assert from 'node:assert/strict'
import test from 'node:test'
import type { JsonObject, JsonValue } from '../src/check.ts'
import { completeReferenceFixture, draft, publish, worldSource, type LocaleSource } from './fixtures.ts'

const publishWith = (change: Parameters<typeof worldSource>[0]) => publish(completeReferenceFixture(worldSource(change)))

test('validates initial party references and uniqueness', () => {
  const party = (ids: JsonValue) => publishWith(({ metadata }) => {
    metadata.characters = [{ id: 'ally-a' }, { id: 'ally-b' }]
    ;(metadata.world as JsonObject).initialPartyCharacterIds = ids
  })
  assert.equal(party(['ally-b', 'ally-a']), '')
  for (const ids of [['missing'], ['ally-a', 'ally-a'], 'ally-a']) assert.match(party(ids), /initialPartyCharacterIds/)
  const reordered = worldSource()
  ;(reordered.locales.zh.metadata.world as JsonObject).initialPartyCharacterIds = ['ally-a', 'ally-b']
  ;(reordered.locales.en.metadata.world as JsonObject).initialPartyCharacterIds = ['ally-b', 'ally-a']
  assert.match(draft(reordered), /initialPartyCharacterIds\[0\] must be the same in both languages/)
})

test('validates the stock and prices of town shops', () => {
  const shop = (shopItemIds: JsonValue, price: JsonValue = 30, type = 'town') => publishWith(({ metadata }) => {
    metadata.items = [{ id: 'potion', price }]
    metadata.areas = [{ id: 'town', type, shopItemIds }]
  })
  assert.equal(shop(['potion']), '')
  for (const stock of [['missing'], ['potion', 'potion'], [7], [''], 'potion']) assert.match(shop(stock), /shopItemIds/)
  for (const price of [null, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) assert.match(shop(['potion'], price), /price/)
  assert.match(shop(['potion'], 30, 'adventure'), /only towns/)
  assert.match(publishWith(({ metadata }) => {
    metadata.items = [{ id: 'potion' }, { id: 'letter' }]
    metadata.areas = [{ id: 'town', shopItemIds: ['potion'] }]
  }), /^metadata\.items\["potion"\]\.price is required, because a shop sells it$/)
})

test('refuses an ID with a space wherever it is written, but not the name of a flag', () => {
  const lamp = (id: string) => worldSource(({ metadata, campaigns }) => {
    metadata.items = [{ id }]
    metadata.starterKit = { enabled: true, grants: [{ itemId: id, quantity: 1 }] }
    metadata.quests = [{ id: 'light', completionConditions: [{ type: 'item_acquired', target: id }, { type: 'flag_set', target: 'lamp is lit' }] }]
    campaigns.push({ id: 'saga', tasks: [] })
  })
  assert.equal(publish(completeReferenceFixture(lamp('旧灯'))), '')
  for (const id of ['old lamp', '旧\u3000灯', ' lamp', 'lamp\n']) {
    for (const issues of [draft(lamp(id)), publish(completeReferenceFixture(lamp(id)))]) {
      assert.match(issues, /items\[.*\]\.id: must be an ID without spaces, for example old-lamp/, id)
      assert.match(issues, /grants\[0\]\.itemId: must be an ID without spaces/, id)
    }
  }
  for (const list of ['areas', 'characters', 'outfits', 'equipment', 'quests', 'enemies', 'grimoire', 'realms', 'regions']) {
    assert.match(draft(worldSource(({ metadata }) => { metadata[list] = [{ id: 'a b' }] })), new RegExp(`${list}.*without spaces`))
  }
  assert.match(draft(worldSource(({ campaigns }) => { campaigns.push({ id: 'a b', tasks: [{ id: 'c d' }] }) })), /campaigns.*without spaces[^]*tasks.*without spaces/)
})

test('validates the enemies that an area can meet', () => {
  const encounters = (encounterEnemyIds: JsonValue) => publishWith(({ metadata }) => {
    metadata.enemies = [{ id: 'wolf' }]
    metadata.areas = [{ id: 'mine', encounterEnemyIds }]
  })
  assert.equal(encounters(['wolf']), '')
  assert.equal(encounters([]), '')
  for (const ids of [['missing'], ['wolf', 'wolf'], [''], [7], 'wolf']) assert.match(encounters(ids), /encounterEnemyIds/)
})

for (const field of ['health', 'experience', 'gold']) {
  test(`refuses to publish an enemy whose ${field} would spoil every victory over it`, () => {
    const enemy = (value: number) => publishWith(({ metadata }) => { metadata.enemies = [{ id: 'wolf', [field]: value }] })
    const least = field === 'health' ? 1 : 0
    assert.equal(enemy(least), '')
    assert.match(enemy(least - 1), new RegExp(`enemies\\["wolf"\\]\\.${field} must`))
  })
}

test('refuses to publish two speakers with the same name or alias', () => {
  const speakers = (second: JsonObject, first: JsonObject = {}) => publishWith(({ metadata }) => {
    metadata.characters = [
      { id: 'ann', characterId: 'ann', name: 'Ann', aliases: ['Annie', 'ann'], ...first },
      { id: 'bea', characterId: 'bea', name: 'Bea', ...second },
    ]
  })
  assert.equal(speakers({ aliases: ['Bee'] }), '')
  for (const second of [{ name: 'ANN' }, { name: ' annie' }, { aliases: ['Ann'] }, { aliases: ['Bee', 'ANNIE'] }] as JsonObject[]) {
    assert.match(speakers(second), /^metadata\.characters\["bea"\] shares the name "ann(ie)?" with "ann"/)
  }
  // Only characters with a characterId speak in a group chat.
  assert.equal(speakers({ name: 'Ann', characterId: undefined as never }), '')
  assert.match(speakers({ aliases: ['Bee', 'Bee'] }), /aliases: contains duplicates/)
  assert.match(speakers({ characterId: 'draft-bea' }), /characterId: must not start with draft-/)

  const source = completeReferenceFixture(worldSource(({ metadata }) => {
    metadata.characters = [{ id: 'ann', characterId: 'ann', name: 'Ann' }, { id: 'bea', characterId: 'bea', name: 'Bea' }]
  }))
  const english = source.locales.en.metadata.characters as JsonObject[]
  english[1]!.name = 'Ann'
  assert.match(publish(source), /shares the name "ann"/)
  english[1]!.name = 'Bea'
  english[1]!.aliases = ['Bee']
  assert.match(draft(source), /characters\["bea"\]\.aliases must be the same in both languages/)
})

test('permits declared translated text and different object-key order', () => {
  const source = worldSource()
  source.locales.zh.metadata.characters = [{ id: 'actor', name: '角色', description: '描述', personality: '安静', attributes: { strength: 7, agility: 8 } }]
  source.locales.en.metadata.characters = [{ attributes: { agility: 8, strength: 7 }, description: 'Description', name: 'Actor', id: 'actor', personality: 'Quiet' }]
  source.locales.zh.campaigns = [{ id: 'campaign', title: '标题', tasks: [{ id: 'task', title: '任务', objective: '调查', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  source.locales.en.campaigns = [{ id: 'campaign', title: 'Title', tasks: [{ id: 'task', title: 'Task', objective: 'Investigate', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  assert.equal(draft(source), '')
})

const damage = (amount: number) => ({ target: 'self', conditions: [], effects: [{ type: 'damage', amount, damageType: 'physical' }] })
for (const [dimension, zh, en] of [
  ['areas', [{ id: 'mine', type: 'town', shopItemIds: ['potion'] }], [{ id: 'mine', type: 'town', shopItemIds: [] }]],
  ['areas', [{ id: 'mine', encounterEnemyIds: ['wolf'] }], [{ id: 'mine', encounterEnemyIds: ['goblin'] }]],
  ['areas', [{ id: 'mine' }], []],
  ['characters', [{ id: 'actor', attributes: { strength: 7 } }], [{ id: 'actor', attributes: { strength: 8 } }]],
  ['characters', [{ id: 'actor', attributes: { luck: 7 } }], [{ id: 'actor', attributes: { luck: 8 } }]],
  ['outfits', [{ id: 'outfit', characterId: 'a' }], [{ id: 'outfit', characterId: 'b' }]],
  ['outfits', [{ id: 'outfit', characterId: 'a' }], [{ id: 'outfit' }]],
  ['enemies', [{ id: 'enemy', portrait: '/a.png' }], [{ id: 'enemy', portrait: '/b.png' }]],
  ['equipment', [{ id: 'sword', stats: [{ name: 'ATK', value: 5 }] }], [{ id: 'sword', stats: [{ name: 'DEF', value: 5 }] }]],
  ['grimoire', [{ id: 'skill', action: damage(5) }], [{ id: 'skill', action: damage(6) }]],
  ['quests', [{ id: 'first' }, { id: 'second' }], [{ id: 'second' }, { id: 'first' }]],
  ['campaigns', [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'a' }] }], [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'b' }] }]],
] as [string, JsonObject[], JsonObject[]][]) {
  test(`rejects drafts whose ${dimension} differ between the languages: ${JSON.stringify(en)}`, () => {
    const source = worldSource()
    for (const [locale, entries] of [['zh', zh], ['en', en]] as const) {
      if (dimension === 'campaigns') source.locales[locale].campaigns = entries
      else source.locales[locale].metadata[dimension] = entries
    }
    assert.match(draft(source), new RegExp(`^(metadata\\.)?${dimension}.* must (be the same|have the same number of entries) in both languages`))
  })
}

const kit = (enabled: boolean, ...grants: JsonObject[]) => ({ metadata }: LocaleSource) => { metadata.starterKit = { enabled, grants } }
for (const [name, change, message] of [
  ['an enabled starter kit without items', kit(true), /starterKit\.grants: must not be empty/],
  ['a starter kit that names no item', kit(true, { itemId: ' ', quantity: 1 }), /itemId: must be/],
  ['a starter kit with an empty item ID', kit(true, { itemId: '', quantity: 1 }), /itemId: must not be empty/],
  ['a starter kit with half an item', kit(true, { itemId: 'potion', quantity: 1.5 }), /quantity: /],
  ['a starter kit with one item twice', kit(true, { itemId: 'potion', quantity: 1 }, { itemId: 'potion', quantity: 2 }), /duplicate itemIds/],
  ['a starter kit that depends on the language', (data, locale) => kit(true, { itemId: 'potion', quantity: locale === 'zh' ? 1 : 2 })(data), /starterKit\.grants\[0\]\.quantity must be the same/],
  ['documents in one language only', (data, locale) => { if (locale === 'zh') data.documents.guide = {} }, /documents must be the same/],
  ['the ID of another world', ({ metadata }) => { (metadata.world as JsonObject).id = 'other' }, /worldId: must equal metadata\.world\.id/],
  ['a world without a name', ({ metadata }) => { (metadata.world as JsonObject).name = ' ' }, /name: must not be empty/],
  ['more content than one revision can hold', ({ documents }) => { documents.guide = 'x'.repeat(450_000) }, /maximum is 900000/],
] as [string, (data: LocaleSource, locale: string) => void, RegExp][]) {
  test(`refuses drafts with ${name}`, () => {
    const source = worldSource()
    for (const locale of ['zh', 'en'] as const) change(source.locales[locale], locale)
    assert.match(draft(source), message)
  })
}

test('refuses to publish what the format does not know, at any depth, but keeps it in drafts', () => {
  const source = completeReferenceFixture(worldSource(({ metadata }) => {
    metadata.dialogues = {}
    metadata.enemies = [{ id: 'wolf', mood: 'grim', drops: [{ itemId: '', chance: 1, luck: 1 }] }]
  }))
  assert.equal(draft(source), '')
  assert.deepEqual(publish(source).split('\n').sort(), ['zh', 'en'].flatMap((locale) => ['dialogues', 'enemies["wolf"].drops[0].luck', 'enemies["wolf"].mood']
    .map((place) => `locales.${locale}.metadata.${place} is not part of the world format`)).sort())
  // An unknown field must not hide another mistake in a draft.
  for (const { metadata } of Object.values(source.locales)) metadata.enemies = [{ id: 'wolf', mood: 'grim' }, { id: 'wolf' }]
  assert.match(draft(source), /enemies: contains duplicate ids/)
})

test('refuses to publish a campaign that the game master could not read as a whole', () => {
  const source = (presetStory: string) => {
    const complete = completeReferenceFixture(worldSource(({ campaigns }) => { campaigns.push({ id: 'saga', tasks: [] }) }))
    ;(complete.locales.zh.campaigns[0] as JsonObject).presetStory = presetStory
    return complete
  }
  assert.equal(publish(source('雾'.repeat(19_000))), '')
  assert.match(publish(source('雾'.repeat(20_000))), /^locales\.zh\.campaigns\["saga"\] is 60\d{3} bytes; maximum is 60000, because/)
})

test('refuses to publish a task whose flag never comes or that Engine sets by itself', () => {
  const task = (completionFlagKey: string) => worldSource(({ metadata, campaigns }) => {
    metadata.areas = [{ id: 'mine' }]
    campaigns.push({ id: 'saga', tasks: [{ id: 'ore', locationAreaId: 'mine', completionFlagKey }] })
  })
  const issues = (key: string) => publish(completeReferenceFixture(task(key)))
  for (const key of ['ore-found', 'arrived', 'the-clue-found']) assert.equal(issues(key), '')
  for (const key of ['', ' ', ' ore', 'clue-found', 'recovered', 'arrived-mine', 'quest-offer-rejected:a']) {
    assert.match(issues(key), /^campaigns\["saga"\]\.tasks\["ore"\]\.completionFlagKey must/, key)
  }
  assert.equal(draft(task('')), '', 'a draft may still leave it empty')
})
