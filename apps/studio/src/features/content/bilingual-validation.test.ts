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
        documents: {},
      },
      en: {
        metadata: {
          items: [{ id: 'potion', name: 'Potion', description: '' }],
        },
        campaigns: [],
        documents: {},
      },
    },
  }
}

describe('bilingual validation', () => {
  it('blocks a required localized field missing in one language', () => {
    const issues = validateBilingualDimension(source(), 'metadata:items')
    expect(issues).toEqual([
      'metadata:items["potion"].description requires both Chinese and English.',
    ])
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
