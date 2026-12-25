import { completeReferenceFixture } from '../tests/fixtures/content.ts'
import { describe, expect, it } from 'vitest'
import {
  ContentValidationError,
  buildPublishedBundle,
  createEmptyWorldSource,
  publishedWorldKey,
  validatePublishedWorldSource,
  validateWorldSource,
} from './content-contract.ts'

describe('world content contract', () => {
  it('validates initial party references, uniqueness and bilingual ordering', () => {
    const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
    for (const locale of ['zh', 'en'] as const) {
      source.locales[locale].metadata.characters = [{ id: 'ally-a' }, { id: 'ally-b' }]
      const world = source.locales[locale].metadata.world as Record<string, unknown>
      world.initialPartyCharacterIds = ['ally-b', 'ally-a']
    }
    expect(() => validateWorldSource(source)).not.toThrow()
    for (const party of [['missing'], ['ally-a', 'ally-a'], ['ally-a', 'ally-b']]) {
      const invalid = structuredClone(source)
      const world = invalid.locales.zh.metadata.world as Record<string, unknown>
      world.initialPartyCharacterIds = party
      expect(() => validateWorldSource(invalid)).toThrow(/party|Party/)
    }
  })
  it('validates a bilingual world and builds one immutable revision bundle', async () => {
    const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
    const validated = validateWorldSource(source, 'anthromyth')
    const { bundle, serialized } = await buildPublishedBundle(
      completeReferenceFixture(validated),
      7,
      '2026-07-16T00:00:00.000Z'
    )

    expect(bundle.revision).toBe(7)
    expect(bundle.locales.zh.metadata.world).toEqual(
      bundle.locales.en.metadata.world
    )
    expect(bundle.sourceHash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.parse(serialized)).toEqual(bundle)
    expect(bundle.locales.zh.metadata.starterKit).toEqual({
      enabled: false,
      grants: [],
    })
    expect(publishedWorldKey('anthromyth')).toBe('worlds:anthromyth:published')
    expect(Object.keys(bundle.locales.zh.metadata)).toEqual([
      'world',
      'areas',
      'characters',
      'outfits',
      'starterKit',
      'equipment',
      'items',
      'quests',
      'scenes',
          'enemies',
      'grimoire',
      'realms',
      'regions',
    ])
    expect(bundle.locales.zh.metadata.world).not.toHaveProperty(
      'features.dialogue'
    )
  })

  it('preserves unrecognized metadata without adding it to new worlds', async () => {
    const source = createEmptyWorldSource('extended-world', 'Extended World')
    for (const locale of ['zh', 'en'] as const) {
      source.locales[locale].metadata.dialogues = {
        greeting: { id: 'greeting', nodes: [] },
      }
      source.locales[locale].metadata.shop = [{ id: 'old-shop-entry' }]
      source.locales[locale].metadata.tasks = [{ id: 'old-task' }]
      source.locales[locale].metadata.towns = [{ id: 'old-town' }]
      source.locales[locale].metadata.interactions = {
        'old-town': [{ id: 'old-interaction' }],
      }
    }

    const { bundle } = await buildPublishedBundle(
      completeReferenceFixture(source),
      1,
      '2026-07-26T00:00:00.000Z'
    )

    expect(bundle.locales.zh.metadata.dialogues).toEqual(
      source.locales.zh.metadata.dialogues
    )
    expect(bundle.locales.en.metadata.interactions).toEqual(
      source.locales.en.metadata.interactions
    )
  })

  it('rejects locale structure drift', () => {
    const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
    source.locales.zh.metadata.areas = [{ id: 'area-1' }]

    expect(() => validateWorldSource(source, 'anthromyth')).toThrow(
      ContentValidationError
    )
  })

  it('rejects the retired starterKit items format', () => {
    const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
    source.locales.zh.metadata.starterKit = { enabled: false, items: [] }
    source.locales.en.metadata.starterKit = { enabled: false, items: [] }

    expect(() => validateWorldSource(source, 'anthromyth')).toThrow(
      /starterKit\.grants must be an array/
    )
  })

  it('validates positive, bilingual starterKit grants', () => {
    const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
    const starterKit = {
      enabled: true,
      grants: [{ itemId: 'healing-potion', quantity: 3 }],
    }
    source.locales.zh.metadata.starterKit = structuredClone(starterKit)
    source.locales.en.metadata.starterKit = structuredClone(starterKit)

    expect(validateWorldSource(source, 'anthromyth')).toBe(source)
  })
})

it('validates town shop references, prices, duplicates and locale parity before publication', () => {
  const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.items = [{ id: 'potion', price: 30 }]
    source.locales[locale].metadata.areas = [{ id: 'town', type: 'town', shopItemIds: ['potion'] }]
  }
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
  for (const stock of [['missing'], ['potion', 'potion'], [7], ['']]) {
    const invalid = structuredClone(source)
    invalid.locales.zh.metadata.areas = [{ id: 'town', type: 'town', shopItemIds: stock }]
    expect(() => validatePublishedWorldSource(invalid)).toThrow(ContentValidationError)
  }
  for (const price of [undefined, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = structuredClone(source)
    invalid.locales.zh.metadata.items = [{ id: 'potion', ...(price === undefined ? {} : { price }) }]
    expect(() => validatePublishedWorldSource(invalid)).toThrow(ContentValidationError)
  }
  const adventure = structuredClone(source)
  adventure.locales.zh.metadata.areas = [{ id: 'town', type: 'adventure', shopItemIds: ['potion'] }]
  expect(() => validatePublishedWorldSource(adventure)).toThrow(ContentValidationError)
  const mismatch = structuredClone(source)
  mismatch.locales.en.metadata.areas = [{ id: 'town', type: 'town', shopItemIds: [] }]
  expect(() => validatePublishedWorldSource(mismatch)).toThrow(ContentValidationError)
})


it('validates encounter enemy references and locale consistency before publication', () => {
  const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.enemies = [{ id: 'wolf' }, { id: 'goblin' }]
    source.locales[locale].metadata.areas = [{ id: 'mine', encounterEnemyIds: ['wolf'] }]
  }
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
  for (const ids of [['missing'], ['wolf', 'wolf'], [''], [7], 'wolf']) {
    const invalid = structuredClone(source)
    invalid.locales.zh.metadata.areas = [{ id: 'mine', encounterEnemyIds: ids }]
    expect(() => validatePublishedWorldSource(invalid)).toThrow(ContentValidationError)
  }
  const mismatch = structuredClone(source)
  mismatch.locales.en.metadata.areas = [{ id: 'mine', encounterEnemyIds: ['goblin'] }]
  expect(() => validatePublishedWorldSource(mismatch)).toThrow(/enemy IDs must match/)
  for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata.areas = [{ id: 'mine', encounterEnemyIds: [] }]
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
})


it('rejects dangling realm and region default areas while allowing unpublished destinations to be null', () => {
  const source = createEmptyWorldSource('anthromyth', 'Anthromyth')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.areas = [{ id: 'town' }]
    source.locales[locale].metadata.realms = [{ id: 'realm', defaultAreaId: 'town' }]
    source.locales[locale].metadata.regions = [{ id: 'region', realmId: 'realm', defaultAreaId: null }]
  }
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
  for (const dimension of ['realms', 'regions'] as const) {
    const invalid = structuredClone(source)
    invalid.locales.zh.metadata[dimension] = [{ id: dimension === 'realms' ? 'realm' : 'region', defaultAreaId: 'retired-area' }]
    expect(() => validatePublishedWorldSource(invalid)).toThrow(/defaultAreaId must reference an existing area/)
  }
})


it('requires catalog entries to reference the shared scene definition and rejects duplicate asset ownership', () => {
  const source = createEmptyWorldSource('anthromyth', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    source.locales[locale].metadata.scenes = { room: { id: 'room', name: 'Room', splatUrl: '/r2/gs/room_500k.spz', spawnPosition: { x: 1, y: 2, z: 3 }, floorY: 0, walls: [], interactionPoints: [] } }
    source.locales[locale].sceneCatalog = [{ id: 'home-room', sceneId: 'room' }]
  }
  expect(() => validatePublishedWorldSource(completeReferenceFixture(source))).not.toThrow()
  const missing = structuredClone(source)
  missing.locales.zh.sceneCatalog = [{ id: 'home-room', sceneId: 'missing' }]
  expect(() => validatePublishedWorldSource(missing)).toThrow(/sceneId must reference/)
  const duplicate = structuredClone(source)
  duplicate.locales.zh.sceneCatalog = [{ id: 'home-room', sceneId: 'room', splatUrl: '/other.spz' }]
  expect(() => validatePublishedWorldSource(duplicate)).toThrow(/asset URL on the scene definition/)
  const malformed = structuredClone(source)
  const scenes = malformed.locales.zh.metadata.scenes as Record<string, Record<string, import('./content-contract.ts').JsonValue>>
  scenes.room.spawnPosition = { x: 'invalid', y: 0, z: 0 }
  expect(() => validatePublishedWorldSource(malformed)).toThrow(/finite spawnPosition/)
})
