import { expect, it } from 'vitest'
import { completeReferenceFixture } from '../tests/fixtures/content.ts'
import { createEmptyWorldSource, validateWorldSource, validatePublishedWorldSource, type JsonObject } from './content-contract.ts'

for (const [dimension, field] of [['areas', 'unlocked'], ['characters', 'attributes'], ['outfits', 'thumbnail'], ['items', 'stackable'], ['equipment', 'stats'], ['enemies', 'health'], ['grimoire', 'playerLearnable'], ['quests', 'objectives'], ['realms', 'accessible']] as const) {
  it(`requires ${dimension}.${field} for publication while preserving incomplete drafts`, () => {
    const source = createEmptyWorldSource('test', 'Test')
    for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata[dimension] = [{ id: 'entity' }]
    completeReferenceFixture(source)
    expect(() => validatePublishedWorldSource(source)).not.toThrow()
    for (const locale of ['zh', 'en'] as const) delete (source.locales[locale].metadata[dimension] as JsonObject[])[0][field]
    expect(() => validateWorldSource(source)).not.toThrow()
    expect(() => validatePublishedWorldSource(source)).toThrow(/required for publication/)
  })
}

it('requires task completion flags and the five canonical attributes', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.areas = [{ id: 'town' }]
    source.locales[locale].metadata.characters = [{ id: 'actor' }]
    source.locales[locale].campaigns = [{ id: 'campaign', tasks: [{ id: 'task', locationAreaId: 'town' }] }]
  }
  completeReferenceFixture(source)
  expect(() => validatePublishedWorldSource(source)).not.toThrow()
  for (const locale of ['zh', 'en'] as const) {
    const actor = (source.locales[locale].metadata.characters as JsonObject[])[0]
    delete (actor.attributes as JsonObject).perception
    delete ((source.locales[locale].campaigns[0] as JsonObject).tasks as JsonObject[])[0].completionFlagKey
  }
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(/attributes.perception is required/)
  expect(() => validatePublishedWorldSource(source)).toThrow(/completionFlagKey is required/)
})

it('requires bilingual publication text without making optional fields mandatory', () => {
  const source = completeReferenceFixture(createEmptyWorldSource('test', 'Test'))
  expect(() => validatePublishedWorldSource(source)).not.toThrow()
  ;(source.locales.en.metadata.world as JsonObject).description = ''
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(/description requires both/)
})
