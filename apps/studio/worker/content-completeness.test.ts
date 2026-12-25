import { expect, it } from 'vitest'
import { completeReferenceFixture, worldSource } from '../tests/fixtures/content.ts'
import { validateWorldSource, validatePublishedWorldSource, type JsonObject, type WorldLocaleSource } from './content-contract.ts'

const actor = (data: WorldLocaleSource) => (data.metadata.characters as JsonObject[])[0]
const task = (data: WorldLocaleSource) => ((data.campaigns[0] as JsonObject).tasks as JsonObject[])[0]

it.each<[string, (data: WorldLocaleSource) => void]>([
  ...Object.entries({
    areas: 'unlocked', characters: 'attributes', outfits: 'thumbnail', items: 'stackable', equipment: 'stats',
    enemies: 'health', grimoire: 'playerLearnable', quests: 'objectives', realms: 'accessible',
  }).map(([dimension, field]): [string, (data: WorldLocaleSource) => void] =>
    [field, ({ metadata }) => { delete (metadata[dimension] as JsonObject[])[0][field] }]),
  ['attributes.perception', data => { delete (actor(data).attributes as JsonObject).perception }],
  ['completionFlagKey', data => { delete task(data).completionFlagKey }],
])('requires %s for publication while preserving incomplete drafts', (field, remove) => {
  const source = completeReferenceFixture(worldSource(({ metadata, campaigns }) => {
    for (const dimension of ['areas', 'characters', 'outfits', 'items', 'equipment', 'enemies', 'grimoire', 'quests', 'realms']) {
      metadata[dimension] = [{ id: 'entity' }]
    }
    campaigns.push({ id: 'campaign', tasks: [{ id: 'task', locationAreaId: 'entity' }] })
  }))
  expect(() => validatePublishedWorldSource(source)).not.toThrow()
  for (const locale of ['zh', 'en'] as const) remove(source.locales[locale])
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(`${field} is required for publication`)
})

it('requires bilingual publication text without making optional fields mandatory', () => {
  const source = completeReferenceFixture(worldSource())
  expect(() => validatePublishedWorldSource(source)).not.toThrow()
  ;(source.locales.en.metadata.world as JsonObject).description = ''
  expect(() => validateWorldSource(source)).not.toThrow()
  expect(() => validatePublishedWorldSource(source)).toThrow(/description requires both/)
})
