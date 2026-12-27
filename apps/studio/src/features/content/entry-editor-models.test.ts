import {
  checkWorld,
  createEmptyWorldSource,
} from '@anify/module-contract/check'
import { describe, expect, it } from 'vitest'
import * as area from './area-editor-model'
import * as campaign from './campaign-editor-model'
import * as character from './character-editor-model'
import * as enemy from './enemy-editor-model'
import * as equipment from './equipment-editor-model'
import * as geography from './geography-editor-model'
import * as grimoire from './grimoire-editor-model'
import { issueText } from './issue-text'
import * as item from './item-editor-model'
import * as outfit from './outfit-editor-model'
import * as quest from './quest-editor-model'
import type { JsonObject } from './types'

type Entry = JsonObject & { id: string }
type Collection = { zh: Entry[]; en: Entry[] }
/** What every section with a list of entries offers its page. */
type Model = {
  parse(
    zh: string,
    en: string
  ): { collection: Collection | null; error: string | null }
  add(collection: Collection): { collection: Collection; id: string }
  update(
    collection: Collection,
    id: string,
    patches: Partial<Record<'shared' | 'zh' | 'en', JsonObject>>
  ): Collection
  rename(collection: Collection, id: string, next: string): Collection
  remove(collection: Collection, id: string): Collection
}

const models: Record<string, Model> = {
  areas: {
    parse: area.parseAreaCollection,
    add: area.addAreaPair,
    update: area.updateAreaPair,
    rename: area.renameAreaPair,
    remove: area.deleteAreaPair,
  },
  characters: {
    parse: character.parseCharacterCollection,
    add: character.addCharacterPair,
    update: character.updateCharacterPair,
    rename: character.renameCharacterPair,
    remove: character.deleteCharacterPair,
  },
  outfits: {
    parse: outfit.parseOutfitCollection,
    add: outfit.addOutfitPair,
    update: outfit.updateOutfitPair,
    rename: outfit.renameOutfitPair,
    remove: outfit.deleteOutfitPair,
  },
  items: {
    parse: item.parseItemCollection,
    add: item.addItemPair,
    update: item.updateItemPair,
    rename: item.renameItemPair,
    remove: item.deleteItemPair,
  },
  equipment: {
    parse: equipment.parseEquipmentCollection,
    add: equipment.addEquipmentPair,
    update: equipment.updateEquipmentPair,
    rename: equipment.renameEquipmentPair,
    remove: equipment.deleteEquipmentPair,
  },
  enemies: {
    parse: enemy.parseEnemyCollection,
    add: enemy.addEnemyPair,
    update: enemy.updateEnemyPair,
    rename: enemy.renameEnemyPair,
    remove: enemy.deleteEnemyPair,
  },
  grimoire: {
    parse: grimoire.parseAbilityCollection,
    add: grimoire.addAbilityPair,
    update: grimoire.updateAbilityPair,
    rename: grimoire.renameAbilityPair,
    remove: grimoire.deleteAbilityPair,
  },
  quests: {
    parse: quest.parseQuestCollection,
    add: quest.addQuestPair,
    update: quest.updateQuestPair,
    rename: quest.renameQuestPair,
    remove: quest.deleteQuestPair,
  },
  realms: {
    parse: geography.parseRealmCollection,
    add: geography.addRealmPair,
    update: geography.updateRealmPair,
    rename: geography.renameRealmPair,
    remove: geography.deleteRealmPair,
  },
  regions: {
    parse: geography.parseRegionCollection,
    add: (collection) =>
      geography.addRegionPair(
        collection as geography.RegionCollection,
        'earth'
      ),
    update: geography.updateRegionPair,
    rename: geography.renameRegionPair,
    remove: geography.deleteRegionPair,
  },
  campaigns: {
    parse: campaign.parseCampaignCollection,
    add: campaign.addCampaignPair,
    update: campaign.updateCampaignPair,
    rename: campaign.renameCampaignPair,
    remove: campaign.deleteCampaignPair,
  },
}

const attributes = {
  perception: 8,
  agility: 12,
  strength: 10,
  intelligence: 4,
  charisma: 2,
  customLuck: 7,
}
const action = {
  target: 'self',
  conditions: grimoire.ACTION_CONDITION_TYPES.map(grimoire.newCondition),
  effects: grimoire.ACTION_EFFECT_TYPES.map(grimoire.newEffect),
}
/** What an entry can hold besides the fields that a new one has. */
const details: Record<string, JsonObject> = {
  characters: { attributes: attributes, aliases: ['Old Tom', '老汤'] },
  items: { useAction: action },
  equipment: { stats: [{ name: 'ATK', value: 8 }] },
  enemies: {
    attributes: attributes,
    abilities: ['bite'],
    drops: [{ itemId: 'fang', chance: 0.25 }],
  },
  grimoire: { action },
  quests: {
    objectives: [{ id: 'wolves', description: 'x', type: 'kill', count: 3 }],
    rewards: [{ type: 'item', id: 'potion', amount: 2 }],
    completionConditions: [{ type: 'enemy_defeated', target: 'wolf' }],
  },
  realms: {
    color: '#7fb8a4',
    connectedRealms: ['sky'],
    requirements: ['x'],
  },
  regions: { requirements: ['x'] },
  campaigns: {
    presetCharacters: [{ id: 'guide', name: 'x', summary: 'x', role: 'x' }],
    prerequisiteCampaignIds: ['prologue'],
    order: 1,
    tasks: [
      {
        id: 'enter',
        title: 'x',
        objective: 'x',
        locationAreaId: 'forest',
        completionFlagKey: 'entered',
        prerequisiteTaskIds: ['wake'],
        gmGuidance: 'x',
      },
    ],
  },
}

const parse = (model: Model, zh: unknown, en: unknown) =>
  model.parse(JSON.stringify(zh), JSON.stringify(en))
const refused = { collection: null, error: expect.any(String) }

describe.each(Object.entries(models))('%s', (section, model) => {
  const first = model.add({ zh: [], en: [] })
  const second = model.add(first.collection)
  const entry = { ...first.collection.zh[0], ...details[section] }

  it('reads both languages without losing a field', () => {
    const collection = {
      zh: [{ ...entry, custom: '保留' }, second.collection.zh[1]],
      en: [{ ...entry, custom: 'keep' }, second.collection.en[1]],
    }
    expect(parse(model, collection.zh, collection.en)).toEqual({
      collection,
      error: null,
    })
  })

  it('refuses text that is no list of entries with the same IDs', () => {
    expect(model.parse('[', '[]')).toEqual(refused)
    expect(parse(model, {}, [])).toEqual(refused)
    for (const entries of [
      [],
      [null],
      [{ ...entry, id: ' ' }],
      [{ ...entry, id: 'other' }],
    ])
      expect(parse(model, [entry], entries)).toEqual(refused)
    expect(parse(model, [entry, entry], [entry, entry])).toEqual(refused)
  })

  it('adds entries with their own IDs that can be saved', () => {
    expect(second.id).not.toBe(first.id)
    const source = createEmptyWorldSource('test', 'Test')
    for (const locale of ['zh', 'en'] as const) {
      const entries = [entry, second.collection[locale][1]]
      if (section === 'campaigns') source.locales[locale].campaigns = entries
      else source.locales[locale].metadata[section] = entries
    }
    expect(checkWorld(source, { publication: false })).toEqual([])
    // A field that the format does not know would only be refused on publication.
    expect(
      checkWorld(source, { publication: true }).filter((issue) =>
        issue.includes('not part of the world format')
      )
    ).toEqual([])
  })

  it('changes, renames and deletes one entry in both languages', () => {
    const { collection, id } = second
    const [other] = collection.zh
    const changed = model.update(collection, id, {
      shared: { icon: 'new' },
      zh: { name: '名' },
      en: { name: 'Name' },
    })
    const base = { ...collection.zh[1], icon: 'new' }
    expect(changed).toEqual({
      zh: [other, { ...base, name: '名' }],
      en: [other, { ...base, name: 'Name' }],
    })
    expect(model.rename(changed, id, ' renamed ')).toEqual({
      zh: [other, { ...base, name: '名', id: 'renamed' }],
      en: [other, { ...base, name: 'Name', id: 'renamed' }],
    })
    for (const taken of ['', first.id])
      expect(() => model.rename(changed, id, taken)).toThrow(/empty|exists/)
    expect(model.remove(changed, id)).toEqual(first.collection)
  })
})

it.each<[string, JsonObject]>([
  ['characters', { attributes: { strength: 1 } }],
  ['items', { useAction: { target: 'self' } }],
  ['equipment', { stats: [{ name: 'ATK' }] }],
  ['enemies', { abilities: 'bite' }],
  ['enemies', { drops: [{ itemId: 'fang' }] }],
  ['grimoire', { playerLearnable: 'yes' }],
  ['grimoire', { action: { ...action, effects: [{}] } }],
  ['grimoire', { action: { ...action, conditions: [{}] } }],
  ['quests', { objectives: [{ description: 'x' }] }],
  ['quests', { rewards: [{ type: 'gold' }] }],
  ['quests', { completionConditions: [{ type: 'flag_set' }] }],
  ['realms', { connectedRealms: [1] }],
  ['regions', { defaultAreaId: 123 }],
  ['campaigns', { prerequisiteCampaignIds: 'other' }],
])('refuses %s with %j', (section, change) => {
  const model = models[section]
  const [entry] = model.add({ zh: [], en: [] }).collection.zh
  const entries = [{ ...entry, ...change }]
  expect(parse(model, entries, entries)).toEqual(refused)
})

const level = { min: 1, max: 100 }
it.each<[(input: string) => number | undefined, Record<string, unknown>]>([
  [area.normalizeAreaInteger, { '-4.9': -4, nope: 0 }],
  [character.normalizeCharacterInteger, { '4.9': 4, nope: 0 }],
  [character.normalizeFavorability, { '-101': -100, '101': 100 }],
  [
    (input) => enemy.normalizeEnemyInteger(input, level),
    { '101': 100, '3.9': 3, '': 1, nope: 1 },
  ],
  [enemy.normalizeDropChance, { '-0.2': 0, '0.5': 0.5, '1.4': 1, nope: 0 }],
  [equipment.normalizeEquipmentLevel, { '0': 1, '101': 100, nope: 1 }],
  [equipment.normalizeEquipmentStatValue, { '-1': 0, '1000': 999, '4.9': 4 }],
  [geography.normalizeMapCoordinate, { '12.5': 12.5, nope: 0 }],
  [
    (input) => grimoire.normalizeAbilityInteger(input, level),
    { '101': 100, '-1': 1, nope: 1 },
  ],
  [item.normalizeItemPrice, { '': undefined, '0': 1, '1000000': 999_999 }],
  [
    (input) => quest.normalizeQuestInteger(input, level),
    { '101': 100, '2.8': 2, nope: 1 },
  ],
])('keeps a typed number in its range (%#)', (normalize, expected) => {
  for (const [input, value] of Object.entries(expected))
    expect(normalize(input), input).toBe(value)
})

it('keeps no empty battle picture, and the format asks for the other one', () => {
  const front = character.changeBattlePicture(undefined, 'front', '/f.png')
  expect(front).toEqual({ front: '/f.png' })
  expect(character.changeBattlePicture(front, 'front', '')).toBeUndefined()

  const { collection, id } = character.addCharacterPair({ zh: [], en: [] })
  const issues = (battle: JsonObject | undefined) => {
    const source = createEmptyWorldSource('test', 'Test')
    const changed = character.updateCharacterPair(collection, id, {
      shared: { battle },
    })
    for (const locale of ['zh', 'en'] as const)
      source.locales[locale].metadata.characters = changed[locale]
    return checkWorld(source, { publication: false }).map(issueText)
  }
  expect(issues(front)).toEqual([
    'Characters › "new-character" › Battle › Back (Chinese): fill this in',
    'Characters › "new-character" › Battle › Back (English): fill this in',
  ])
  expect(
    issues(character.changeBattlePicture(front, 'back', '/b.png'))
  ).toEqual([])
})

it('changes the references to a realm with its ID', () => {
  const parsed = geography.addRealmPair({ zh: [], en: [] })
  const linked = geography.updateRealmPair(
    geography.addRealmPair(parsed.collection).collection,
    'new-realm-2',
    { shared: { connectedRealms: [parsed.id, 'sky'] } }
  )
  const renamed = geography.renameRealmPair(linked, parsed.id, 'ground')
  for (const realms of Object.values(renamed))
    expect(realms[1].connectedRealms).toEqual(['ground', 'sky'])
})
