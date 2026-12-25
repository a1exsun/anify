import { describe, expect, it } from 'vitest'
import {
  addAreaPair,
  parseAreaCollection,
  renameAreaPair,
  updateAreaPair,
} from './area-editor-model'

describe('area editor model', () => {
  it('requires aligned bilingual IDs', () => {
    const result = parseAreaCollection(
      JSON.stringify([{ id: 'town', name: '城镇' }]),
      JSON.stringify([{ id: 'forest', name: 'Forest' }])
    )
    expect(result.collection).toBeNull()
    expect(result.error).toContain('the same IDs in the same order')
  })

  it('adds Engine-compatible defaults and keeps shared fields synchronized', () => {
    const parsed = parseAreaCollection('[]', '[]')
    if (!parsed.collection) throw new Error(parsed.error)
    const added = addAreaPair(parsed.collection)
    expect(added.collection.zh[0]).toMatchObject({
      type: 'town',
      mapX: 0,
      mapY: 0,
      dangerLevel: 1,
      connectedAreas: [],
      unlocked: true,
    })

    const updated = updateAreaPair(added.collection, added.id, {
      shared: { levelRange: '1-3', connectedAreas: ['forest'] },
      zh: { name: '城镇' },
      en: { name: 'Town' },
    })
    expect(updated.zh[0].levelRange).toBe('1-3')
    expect(updated.en[0].levelRange).toBe('1-3')
    expect(updated.zh[0].name).toBe('城镇')
    expect(updated.en[0].name).toBe('Town')
  })

  it('renames both locales and rejects duplicate IDs', () => {
    const parsed = parseAreaCollection(
      JSON.stringify([{ id: 'a' }, { id: 'b' }]),
      JSON.stringify([{ id: 'a' }, { id: 'b' }])
    )
    if (!parsed.collection) throw new Error(parsed.error)
    expect(renameAreaPair(parsed.collection, 'a', 'c').en[0].id).toBe('c')
    expect(() => renameAreaPair(parsed.collection, 'a', 'b')).toThrow(
      'already exists'
    )
  })
})
