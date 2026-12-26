import { expect, it } from 'vitest'
import { completeReferenceFixture, worldSource } from '../tests/fixtures/content.ts'
import { ContentValidationError, validateWorldSource, validatePublishedWorldSource, type JsonObject, type JsonValue } from './content-contract.ts'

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

type Path = Array<string | number>
function paths(value: JsonValue, path: Path = []): Path[] {
  if (value === null || typeof value !== 'object') return [path]
  return [path, ...Object.entries(value).flatMap(([key, child]) => paths(child, [...path, key]))]
}
const all = paths(complete().locales.zh as unknown as JsonValue).filter((path) => path.length)

/** Changes the same place in both languages. */
function change(path: Path, edit: (parent: JsonObject, key: string) => void) {
  const source = complete()
  for (const locale of ['zh', 'en'] as const) {
    const parent = path.slice(0, -1).reduce((node, key) => (node as JsonObject)[key], source.locales[locale] as unknown as JsonValue)
    edit(parent as JsonObject, String(path.at(-1)))
  }
  return source
}

it('needs every field of every record for publication, but keeps incomplete drafts', () => {
  expect(() => validatePublishedWorldSource(complete())).not.toThrow()
  const fields = all.filter((path) => !/^\d+$/.test(String(path.at(-1))))
  const accepted = fields.filter((path) => {
    const source = change(path, (parent, key) => { delete parent[key] })
    // The first levels hold the records themselves, and a draft cannot do without those or their IDs.
    if (path.length > 3 && path[1] !== 'starterKit' && path.at(-1) !== 'id') expect(() => validateWorldSource(source), path.join('.')).not.toThrow()
    try { validatePublishedWorldSource(source); return true } catch (error) { return !(error instanceof ContentValidationError) }
  })
  expect(accepted).toEqual([])
})

it('refuses a value of the wrong kind anywhere, also in drafts', () => {
  const accepted = all.filter((path) => {
    const source = change(path, (parent, key) => { parent[key] = typeof parent[key] === 'string' || parent[key] === null ? 7 : 'wrong' })
    try { validateWorldSource(source); return true } catch (error) { return !(error instanceof ContentValidationError) }
  })
  expect(accepted).toEqual([])
})

it('requires bilingual publication text without making optional fields mandatory', () => {
  const source = completeReferenceFixture(worldSource())
  expect(() => validatePublishedWorldSource(source)).not.toThrow()
  ;(source.locales.en.metadata.world as JsonObject).description = ''
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(/description requires both/)
})
