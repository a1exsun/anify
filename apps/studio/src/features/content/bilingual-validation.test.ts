import { describe, expect, it } from 'vitest'
import {
  validateAllBilingualDimensions,
  validateBilingualDimension,
} from '../../../shared/bilingual-validation'
import type { WorldSourceSnapshot } from './types'

function source(): WorldSourceSnapshot {
  return {
    schemaVersion: 1,
    worldId: 'test-world',
    locales: {
      zh: {
        metadata: {
          items: [
            {
              id: 'potion',
              name: '药水',
              description: '恢复生命。',
            },
          ],
        },
        campaigns: [],
        sceneCatalog: [],
        documents: {},
      },
      en: {
        metadata: {
          items: [{ id: 'potion', name: 'Potion', description: '' }],
        },
        campaigns: [],
        sceneCatalog: [],
        documents: {},
      },
    },
  }
}

describe('bilingual validation', () => {
  it('blocks a required localized field missing in one language', () => {
    const issues = validateBilingualDimension(source(), 'metadata:items')
    expect(issues).toHaveLength(1)
    expect(issues[0].path).toBe('metadata:items[potion].description')
  })

  it('validates all current dimensions without treating shared fields as localized', () => {
    const value = source()
    value.locales.en.metadata.items = [
      {
        id: 'potion',
        name: 'Potion',
        description: 'Restores health.',
        price: 20,
      },
    ]
    expect(validateAllBilingualDimensions(value)).toEqual([])
  })
})

it('validates scene dictionaries by ID instead of requiring a name on the dictionary', () => {
  const value = source()
  value.locales.zh.metadata.scenes = {
    village: { id: 'village', name: '村庄' },
  }
  value.locales.en.metadata.scenes = {
    village: { id: 'village', name: 'Village' },
  }
  expect(validateBilingualDimension(value, 'metadata:scenes')).toEqual([])
  value.locales.en.metadata.scenes = { village: { id: 'village', name: '' } }
  expect(validateBilingualDimension(value, 'metadata:scenes')[0].path).toBe(
    'metadata:scenes[village].name'
  )
  value.locales.en.metadata.scenes = {}
  expect(validateBilingualDimension(value, 'metadata:scenes')[0].path).toBe(
    'metadata:scenes[village]'
  )
})

it('allows empty optional catalog descriptions but requires both locales when supplied', () => {
  const value = source()
  value.locales.zh.sceneCatalog = [
    { id: 'village', name: '村庄', description: '' },
  ]
  value.locales.en.sceneCatalog = [
    { id: 'village', name: 'Village', description: '' },
  ]
  expect(validateBilingualDimension(value, 'sceneCatalog')).toEqual([])
  value.locales.zh.sceneCatalog = [
    { id: 'village', name: '村庄', description: '村口。' },
  ]
  expect(validateBilingualDimension(value, 'sceneCatalog')[0].path).toBe(
    'sceneCatalog[village].description'
  )
})
