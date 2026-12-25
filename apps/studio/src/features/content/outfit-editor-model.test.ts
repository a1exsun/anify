import { describe, expect, it } from 'vitest'
import {
  addOutfitPair,
  parseOutfitCollection,
  updateOutfitPair,
} from './outfit-editor-model'

describe('outfit editor model', () => {
  it('requires aligned bilingual IDs', () => {
    const result = parseOutfitCollection(
      JSON.stringify([{ id: 'one' }]),
      JSON.stringify([{ id: 'two' }])
    )
    expect(result.collection).toBeNull()
  })

  it('adds official Engine defaults', () => {
    const parsed = parseOutfitCollection('[]', '[]')
    if (!parsed.collection) throw new Error(parsed.error)
    const added = addOutfitPair(parsed.collection)
    expect(added.collection.zh[0]).toEqual({
      id: 'new-outfit',
      name: '',
      description: '',
      thumbnail: '',
      rarity: 'common',
    })
  })

  it('preserves unknown fields while synchronizing shared changes', () => {
    const source = [{ id: 'dress', custom: { retained: true } }]
    const parsed = parseOutfitCollection(
      JSON.stringify(source),
      JSON.stringify(source)
    )
    if (!parsed.collection) throw new Error(parsed.error)
    const updated = updateOutfitPair(parsed.collection, 'dress', {
      shared: { characterId: 'lynn', rarity: 'epic' },
      zh: { name: '礼服' },
      en: { name: 'Dress' },
    })
    expect(updated.en[0].custom).toEqual({ retained: true })
    expect(updated.zh[0].characterId).toBe('lynn')
    expect(updated.en[0].rarity).toBe('epic')
  })
})
