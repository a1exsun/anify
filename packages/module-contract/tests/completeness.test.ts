import assert from 'node:assert/strict'
import test from 'node:test'
import type { JsonObject, JsonValue, WorldSource } from '../src/check.ts'
import { completeReferenceFixture, draft, publish, worldSource } from './fixtures.ts'

// One record of each kind, each with all the fields that publication needs.
const complete = () => completeReferenceFixture(worldSource(({ metadata, campaigns }) => {
  for (const dimension of ['areas', 'characters', 'outfits', 'items', 'equipment', 'enemies', 'grimoire', 'realms']) {
    metadata[dimension] = [{ id: 'entity' }]
  }
  metadata.regions = [{ id: 'entity', realmId: 'entity' }]
  metadata.quests = [{ id: 'entity', objectives: [{ id: 'objective', description: 'Explore', type: 'explore', target: 'entity', count: 1 }] }]
  metadata.starterKit = { enabled: true, grants: [{ itemId: 'entity', quantity: 1 }] }
  campaigns.push({ id: 'campaign', presetCharacters: [{ name: 'Guide', summary: 'Guide' }], tasks: [{ id: 'task', locationAreaId: 'entity' }] })
}))

/** The same with the optional parts that Engine carries out: actions, drops, rewards, conditions, Campaign 0 and the prologue. */
function detailed() {
  const source = complete()
  for (const locale of ['zh', 'en'] as const) {
    const first = (dimension: string) => (source.locales[locale].metadata[dimension] as JsonObject[])[0]!
    const action = {
      target: 'enemy_single', cooldownTurns: 1,
      conditions: [{ type: 'in_battle' }, { type: 'stat_compare', stat: 'hp', operator: '>=', value: 1 }, { type: 'flag_required', flag: 'key', expected: true }, { type: 'resource_enough', resource: 'mp', amount: 1 }],
      effects: [{ type: 'damage', amount: 1, damageType: 'physical', includeAttackScaling: true }, { type: 'heal', amount: 1, resource: 'hp' }, { type: 'resource_delta', resource: 'sp', amount: 1 }, { type: 'set_flag', flag: 'key', value: true }],
    }
    Object.assign(first('items'), { price: 1, useAction: structuredClone(action) })
    Object.assign(first('grimoire'), { learnLevel: 1, maxLevel: 1, action })
    Object.assign(first('enemies'), { drops: [{ itemId: 'entity', chance: 1 }] })
    Object.assign(first('characters'), { location: 'entity', quests: ['entity'] })
    Object.assign(first('quests'), {
      giver: 'entity', location: 'entity', nextQuest: 'entity', prerequisites: ['entity'],
      rewards: [{ type: 'item', id: 'entity', amount: 1 }], completionConditions: [{ type: 'item_acquired', target: 'entity', operator: '>=', value: 1, count: 1 }],
    })
    Object.assign(first('characters'), { aliases: ['Guide'], battle: { front: '/front.webp', back: '/back.webp' } })
    Object.assign(first('realms'), { color: '#7fb8a4' })
    ;(source.locales[locale].metadata.world as JsonObject).prologue = {
      originAreaId: 'entity', areaId: 'entity', pictures: [{ image: '/a.webp', text: 'A' }], opening: { narrative: 'Dark', choices: ['a', 'b', 'c'] }, guide: 'Guide',
      steps: [{ story: 'Story', hint: 'Hint', effects: {
        items: [{ itemId: 'letter', quantity: 1, name: 'Letter', description: 'Letter' }], gold: 1, flags: ['read'], picture: '/a.webp', memory: { kind: 'image', asset: '/a.webp' }, battle: { enemyId: 'entity' }, end: true,
        quest: { id: 'read', name: 'Read', description: 'Read', category: 'main', objectives: [{ id: 'read', description: 'Read' }], rewards: [{ type: 'gold', amount: 1 }], completionConditions: [{ type: 'flag_set', target: 'read' }] },
      } }],
    }
    ;(source.locales[locale].metadata.world as JsonObject).campaignZero = { originAreaId: 'entity', areaId: 'entity', opening: { narrative: 'Dark', choices: ['a', 'b', 'c'] } }
  }
  return source
}

type Path = Array<string | number>
function paths(value: JsonValue, path: Path = []): Path[] {
  if (value === null || typeof value !== 'object') return [path]
  return [path, ...Object.entries(value).flatMap(([key, child]) => paths(child, [...path, key]))]
}
const places = (source: WorldSource) => paths(source.locales.zh as unknown as JsonValue).filter((path) => path.length)

/** Changes the same place in both languages. */
function change(source: WorldSource, path: Path, edit: (parent: JsonObject, key: string) => void) {
  for (const locale of ['zh', 'en'] as const) {
    const parent = path.slice(0, -1).reduce((node, key) => (node as JsonObject)[key]!, source.locales[locale] as unknown as JsonValue)
    edit(parent as JsonObject, String(path.at(-1)))
  }
  return source
}

test('needs every field of every record for publication, but keeps incomplete drafts', () => {
  assert.equal(publish(complete()), '')
  const fields = places(complete()).filter((path) => !/^\d+$/.test(String(path.at(-1))))
  const accepted = fields.filter((path) => {
    const source = change(complete(), path, (parent, key) => { delete parent[key] })
    // The first levels hold the records themselves, and a draft cannot do without those or their IDs.
    if (path.length > 3 && path[1] !== 'starterKit' && path.at(-1) !== 'id') assert.equal(draft(source), '', path.join('.'))
    return publish(source) === ''
  })
  assert.deepEqual(accepted, [])
})

test('refuses a value of the wrong kind anywhere, also in drafts', () => {
  assert.equal(draft(detailed()), '')
  const accepted = places(detailed()).filter((path) => {
    const source = change(detailed(), path, (parent, key) => { parent[key] = typeof parent[key] === 'string' || parent[key] === null ? 7 : 'wrong' })
    return draft(source) === ''
  })
  assert.deepEqual(accepted, [])
})

test('needs every text that a player reads in both languages for publication', () => {
  const texts = /^(name|description|title|summary|worldview|presetStory|objective)$/
  const accepted = places(complete()).filter((path) => texts.test(String(path.at(-1)))).flatMap((path) =>
    [['zh'], ['en'], ['zh', 'en']].filter((locales) => {
      const source = complete()
      for (const locale of locales) {
        const changed = change(complete(), path, (parent, key) => { parent[key] = ' ' })
        source.locales[locale as 'zh'] = changed.locales[locale as 'zh']
      }
      return publish(source) === ''
    }).map((locales) => [...path, ...locales].join('.')))
  assert.deepEqual(accepted, [])
  const source = change(complete(), ['metadata', 'world', 'description'], (world, key) => { world[key] = '' })
  assert.equal(draft(source), '')
})
