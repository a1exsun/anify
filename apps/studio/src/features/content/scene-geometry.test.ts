import { describe, expect, it } from 'vitest'
import { applySceneGeometry } from './scene-geometry'
import type { WorldSourceSnapshot } from './types'

describe('scene geometry bridge', () => {
  it('updates shared geometry in both locales without replacing localized copy', () => {
    const scene = {
      id: 'scene-1',
      name: '中文场景',
      description: '中文说明',
      splatUrl: 'old.spz',
      spawnPosition: { x: 0, y: 0, z: 0 },
      floorY: 0,
      walls: [],
      interactionPoints: [],
    }
    const source = {
      schemaVersion: 1,
      worldId: 'anthromyth',
      locales: {
        zh: {
          metadata: { scenes: { 'scene-1': scene } },
          campaigns: [],
          sceneCatalog: [],
          documents: {},
        },
        en: {
          metadata: {
            scenes: {
              'scene-1': {
                ...scene,
                name: 'English Scene',
                description: 'English description',
              },
            },
          },
          campaigns: [],
          sceneCatalog: [],
          documents: {},
        },
      },
    } satisfies WorldSourceSnapshot

    const next = applySceneGeometry(source, 'scene-1', {
      ...scene,
      name: 'must not replace localized names',
      splatUrl: 'new.spz',
      floorY: -1.25,
    })

    expect(next.locales.zh.metadata.scenes).toMatchObject({
      'scene-1': { name: '中文场景', splatUrl: 'new.spz', floorY: -1.25 },
    })
    expect(next.locales.en.metadata.scenes).toMatchObject({
      'scene-1': { name: 'English Scene', splatUrl: 'new.spz', floorY: -1.25 },
    })
  })
})
