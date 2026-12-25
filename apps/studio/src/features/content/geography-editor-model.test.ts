import { describe, expect, test } from 'vitest'
import {
  addRealmPair,
  addRegionPair,
  deleteRealmPair,
  deleteRegionPair,
  normalizeMapCoordinate,
  parseRealmCollection,
  parseRegionCollection,
  renameRealmPair,
  renameRegionPair,
  updateRealmPair,
  updateRegionPair,
} from './geography-editor-model'

const zhRealms = [
  {
    id: 'earth',
    name: '大地界',
    description: '测试世界。',
    icon: '🌍',
    fogState: 'clear',
    accessible: true,
    defaultAreaId: 'village',
    connectedRealms: ['sky'],
    requirements: ['完成序章'],
    mapX: 10,
    mapY: 20,
    custom: '保留',
  },
  {
    id: 'sky',
    name: '天空界',
    description: '云上的世界。',
    icon: '☁️',
    accessible: false,
    defaultAreaId: null,
    connectedRealms: ['earth'],
    requirements: [],
    mapX: 40,
    mapY: 5,
  },
]

const enRealms = [
  {
    ...zhRealms[0],
    name: 'Earth Realm',
    description: 'A test world.',
    requirements: ['Complete the prologue'],
    custom: 'keep',
  },
  {
    ...zhRealms[1],
    name: 'Sky Realm',
    description: 'A world above the clouds.',
  },
]

const zhRegions = [
  {
    id: 'green-basin',
    name: '翠绿盆地',
    realmId: 'earth',
    description: '村庄周围的区域。',
    fogState: 'partial',
    unlocked: true,
    requirements: [],
    defaultAreaId: 'village',
    mapX: 15,
    mapY: 22,
    custom: '保留',
  },
]

const enRegions = [
  {
    ...zhRegions[0],
    name: 'Green Basin',
    description: 'The region around the village.',
    custom: 'keep',
  },
]

describe('geography editor model', () => {
  test('parses aligned bilingual realms and localized requirements', () => {
    const result = parseRealmCollection(
      JSON.stringify(zhRealms),
      JSON.stringify(enRealms)
    )

    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].requirements).toEqual(['完成序章'])
    expect(result.collection?.en[0].requirements).toEqual([
      'Complete the prologue',
    ])
    expect(result.collection?.en[0].custom).toBe('keep')
  })

  test('parses aligned bilingual regions and preserves optional description', () => {
    const result = parseRegionCollection(
      JSON.stringify(zhRegions),
      JSON.stringify(enRegions)
    )

    expect(result.error).toBeNull()
    expect(result.collection?.zh[0].name).toBe('翠绿盆地')
    expect(result.collection?.en[0].custom).toBe('keep')
  })

  test('rejects mismatched IDs and malformed Engine fields', () => {
    const realmMismatch = parseRealmCollection(
      JSON.stringify(zhRealms),
      JSON.stringify([{ ...enRealms[0], id: 'other' }, enRealms[1]])
    )
    const malformedRegion = parseRegionCollection(
      JSON.stringify([{ ...zhRegions[0], defaultAreaId: 123 }]),
      JSON.stringify(enRegions)
    )

    expect(realmMismatch.error).toContain('the same IDs in the same order')
    expect(malformedRegion.error).toContain('string or null')
  })

  test('adds, updates, renames, and deletes realm pairs', () => {
    const parsed = parseRealmCollection(
      JSON.stringify(zhRealms),
      JSON.stringify(enRealms)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const added = addRealmPair(parsed.collection)
    let collection = updateRealmPair(added.collection, added.id, {
      shared: { accessible: false, mapX: 25 },
      zh: { name: '新界域', requirements: ['获得钥匙'] },
      en: { name: 'New Realm', requirements: ['Obtain the key'] },
    })
    collection = renameRealmPair(collection, added.id, 'new-realm-id')

    expect(collection.zh[2]).toMatchObject({
      id: 'new-realm-id',
      name: '新界域',
      accessible: false,
      mapX: 25,
    })
    expect(collection.en[2].requirements).toEqual(['Obtain the key'])
    expect(deleteRealmPair(collection, 'new-realm-id').zh).toHaveLength(2)
  })

  test('updates connected realm references when an ID changes', () => {
    const parsed = parseRealmCollection(
      JSON.stringify(zhRealms),
      JSON.stringify(enRealms)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const renamed = renameRealmPair(parsed.collection, 'earth', 'ground')

    expect(renamed.zh[1].connectedRealms).toEqual(['ground'])
    expect(renamed.en[1].connectedRealms).toEqual(['ground'])
  })

  test('adds, updates, renames, and deletes region pairs', () => {
    const parsed = parseRegionCollection(
      JSON.stringify(zhRegions),
      JSON.stringify(enRegions)
    )
    if (!parsed.collection) throw new Error(parsed.error)

    const added = addRegionPair(parsed.collection, 'earth')
    let collection = updateRegionPair(added.collection, added.id, {
      shared: { unlocked: false, defaultAreaId: 'forest' },
      zh: { name: '北部地区', description: '寒冷的北方。' },
      en: { name: 'Northern Region', description: 'The cold north.' },
    })
    collection = renameRegionPair(collection, added.id, 'north')

    expect(collection.zh[1]).toMatchObject({
      id: 'north',
      name: '北部地区',
      unlocked: false,
    })
    expect(collection.en[1].description).toBe('The cold north.')
    expect(deleteRegionPair(collection, 'north').zh).toHaveLength(1)
  })

  test('normalizes finite map coordinates without inventing a range', () => {
    expect(normalizeMapCoordinate('12.5')).toBe(12.5)
    expect(normalizeMapCoordinate('nope', 7)).toBe(7)
  })
})
