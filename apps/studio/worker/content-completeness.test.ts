import { expect, it } from 'vitest'
import { completeReferenceFixture, worldSource } from '../tests/fixtures/content.ts'
import { ContentValidationError, validateWorldSource, validatePublishedWorldSource, type JsonObject, type JsonValue, type WorldSourceSnapshot } from './content-contract.ts'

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

/** The same with the optional parts that Engine carries out: actions, drops, rewards, conditions and Campaign 0. */
function detailed() {
  const source = complete()
  for (const locale of ['zh', 'en'] as const) {
    const first = (dimension: string) => (source.locales[locale].metadata[dimension] as JsonObject[])[0]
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
    ;(source.locales[locale].metadata.world as JsonObject).campaignZero = { originAreaId: 'entity', areaId: 'entity', opening: { narrative: 'Dark', choices: ['a', 'b', 'c'] } }
  }
  return source
}

type Path = Array<string | number>
function paths(value: JsonValue, path: Path = []): Path[] {
  if (value === null || typeof value !== 'object') return [path]
  return [path, ...Object.entries(value).flatMap(([key, child]) => paths(child, [...path, key]))]
}
const places = (source: WorldSourceSnapshot) => paths(source.locales.zh as unknown as JsonValue).filter((path) => path.length)

/** Changes the same place in both languages. */
function change(source: WorldSourceSnapshot, path: Path, edit: (parent: JsonObject, key: string) => void) {
  for (const locale of ['zh', 'en'] as const) {
    const parent = path.slice(0, -1).reduce((node, key) => (node as JsonObject)[key], source.locales[locale] as unknown as JsonValue)
    edit(parent as JsonObject, String(path.at(-1)))
  }
  return source
}

it('needs every field of every record for publication, but keeps incomplete drafts', () => {
  expect(() => validatePublishedWorldSource(complete())).not.toThrow()
  const fields = places(complete()).filter((path) => !/^\d+$/.test(String(path.at(-1))))
  const accepted = fields.filter((path) => {
    const source = change(complete(), path, (parent, key) => { delete parent[key] })
    // The first levels hold the records themselves, and a draft cannot do without those or their IDs.
    if (path.length > 3 && path[1] !== 'starterKit' && path.at(-1) !== 'id') expect(() => validateWorldSource(source), path.join('.')).not.toThrow()
    try { validatePublishedWorldSource(source); return true } catch (error) { return !(error instanceof ContentValidationError) }
  })
  expect(accepted).toEqual([])
})

it('refuses a value of the wrong kind anywhere, also in drafts', () => {
  expect(() => validateWorldSource(detailed())).not.toThrow()
  const accepted = places(detailed()).filter((path) => {
    const source = change(detailed(), path, (parent, key) => { parent[key] = typeof parent[key] === 'string' || parent[key] === null ? 7 : 'wrong' })
    try { validateWorldSource(source); return true } catch (error) { return !(error instanceof ContentValidationError) }
  })
  expect(accepted).toEqual([])
})

it('needs every text that a player reads in both languages for publication', () => {
  const texts = /^(name|description|title|summary|worldview|presetStory|objective)$/
  const accepted = places(complete()).filter((path) => texts.test(String(path.at(-1)))).flatMap((path) =>
    [['zh'], ['en'], ['zh', 'en']].filter((locales) => {
      const source = complete()
      for (const locale of locales) {
        const changed = change(complete(), path, (parent, key) => { parent[key] = ' ' })
        source.locales[locale as 'zh'] = changed.locales[locale as 'zh']
      }
      try { validatePublishedWorldSource(source); return true } catch (error) { return !(error instanceof ContentValidationError) }
    }).map((locales) => [...path, ...locales].join('.')))
  expect(accepted).toEqual([])
  const draft = change(complete(), ['metadata', 'world', 'description'], (world, key) => { world[key] = '' })
  expect(() => validateWorldSource(draft)).not.toThrow()
})
