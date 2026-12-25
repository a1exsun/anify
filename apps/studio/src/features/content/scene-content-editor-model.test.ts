import { describe, expect, test } from 'vitest'
import {
  addSceneCatalogPair,
  addScenePair,
  deleteSceneCatalogPair,
  deleteScenePair,
  parseSceneCatalogCollection,
  parseSceneCollection,
  renameSceneCatalogPair,
  renameScenePair,
  updateSceneCatalogPair,
  updateScenePair,
} from './scene-content-editor-model'

const zhScenes = {
  'test-forest': {
    id: 'test-forest',
    name: '测试森林',
    description: '测试用场景。',
    splatUrl: '/r2/gs/test-forest_500k.spz',
    spawnPosition: { x: 1, y: 2, z: 3 },
    floorY: 0,
    walls: [],
    interactionPoints: [],
    custom: '保留',
  },
}

const enScenes = {
  'test-forest': {
    ...zhScenes['test-forest'],
    name: 'Test Forest',
    description: 'A scene used for testing.',
    custom: 'keep',
  },
}

const zhCatalog = [
  {
    id: 'test-forest',
    name: '测试森林',
    description: '测试目录场景。',
    thumbnail: '/r2/gs/test-forest.png',
    sceneId: 'test-forest',
    type: 'outdoor',
    isUnlocked: true,
    custom: '保留',
  },
]

const enCatalog = [
  {
    ...zhCatalog[0],
    name: 'Test Forest',
    description: 'A test catalog scene.',
    custom: 'keep',
  },
]

describe('scene content editor model', () => {
  test('parses aligned Engine scenes and preserves extra fields', () => {
    const parsed = parseSceneCollection(
      JSON.stringify(zhScenes),
      JSON.stringify(enScenes)
    )
    expect(parsed.error).toBeNull()
    expect(parsed.collection?.zh['test-forest'].spawnPosition.z).toBe(3)
    expect(parsed.collection?.en['test-forest'].custom).toBe('keep')
  })

  test('rejects mismatched scene keys and malformed Engine geometry', () => {
    const mismatch = parseSceneCollection(
      JSON.stringify(zhScenes),
      JSON.stringify({ other: { ...enScenes['test-forest'], id: 'other' } })
    )
    const malformed = parseSceneCollection(
      JSON.stringify({
        'test-forest': {
          ...zhScenes['test-forest'],
          spawnPosition: { x: 0, y: 'bad', z: 0 },
        },
      }),
      JSON.stringify(enScenes)
    )
    expect(mismatch.error).toContain('same object keys')
    expect(malformed.error).toContain('spawnPosition.y')
  })

  test('adds, updates, renames, and deletes bilingual scenes', () => {
    const parsed = parseSceneCollection(
      JSON.stringify(zhScenes),
      JSON.stringify(enScenes)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    const added = addScenePair(parsed.collection)
    let collection = updateScenePair(added.collection, added.id, {
      shared: {
        splatUrl: '/r2/gs/new-scene_500k.spz',
        spawnPosition: { x: 4, y: 5, z: 6 },
        ambientLight: 0.8,
      },
      zh: { name: '新场景' },
      en: { name: 'New Scene' },
    })
    collection = renameScenePair(collection, added.id, 'second-scene')
    expect(collection.zh['second-scene']).toMatchObject({
      id: 'second-scene',
      name: '新场景',
      ambientLight: 0.8,
    })
    expect(collection.en['second-scene'].spawnPosition.x).toBe(4)
    expect(
      deleteScenePair(collection, 'second-scene').zh['second-scene']
    ).toBeUndefined()
  })

  test('parses and edits the bilingual scene catalog', () => {
    const parsed = parseSceneCatalogCollection(
      JSON.stringify(zhCatalog),
      JSON.stringify(enCatalog)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    expect(parsed.collection.en[0].custom).toBe('keep')
    const added = addSceneCatalogPair(parsed.collection)
    let collection = updateSceneCatalogPair(added.collection, added.id, {
      shared: { type: 'fantasy', isUnlocked: false },
      zh: { name: '新目录场景' },
      en: { name: 'New Catalog Scene' },
    })
    collection = renameSceneCatalogPair(
      collection,
      added.id,
      'second-catalog-scene'
    )
    expect(collection.zh[1]).toMatchObject({
      id: 'second-catalog-scene',
      name: '新目录场景',
      type: 'fantasy',
      isUnlocked: false,
    })
    expect(
      deleteSceneCatalogPair(collection, 'second-catalog-scene').en
    ).toHaveLength(1)
  })
})
