import { describe, expect, it } from 'vitest'
import {
  addStarterGrant,
  parseStarterKit,
  parseStarterKitPair,
  updateStarterGrant,
} from './starter-kit-editor-model'

describe('starter kit editor model', () => {
  it('parses current Engine grants', () => {
    const parsed = parseStarterKit(
      JSON.stringify({
        enabled: true,
        grants: [{ itemId: 'potion', quantity: 3 }],
      })
    )
    expect(parsed.kit?.grants).toEqual([{ itemId: 'potion', quantity: 3 }])
  })

  it('rejects the retired items-only format', () => {
    const parsed = parseStarterKit(
      JSON.stringify({ enabled: false, items: ['sword', 'potion'] })
    )
    expect(parsed.kit).toBeNull()
    expect(parsed.error).toContain('starterKit.grants must be an array')
  })

  it('requires shared bilingual content and positive unique grants', () => {
    expect(
      parseStarterKitPair(
        JSON.stringify({ enabled: false, grants: [] }),
        JSON.stringify({
          enabled: true,
          grants: [{ itemId: 'a', quantity: 1 }],
        })
      ).error
    ).toContain('must be identical')
    expect(
      parseStarterKit(
        JSON.stringify({
          enabled: true,
          grants: [{ itemId: 'a', quantity: 0 }],
        })
      ).error
    ).toContain('positive integer')
  })

  it('adds and updates grants without discarding extra fields', () => {
    const kit = {
      enabled: false,
      grants: [{ itemId: 'potion', quantity: 1, custom: true }],
    }
    const added = addStarterGrant(kit)
    expect(added.grants).toHaveLength(2)
    const updated = updateStarterGrant(added, 0, { quantity: 4 })
    expect(updated.grants[0]).toEqual({
      itemId: 'potion',
      quantity: 4,
      custom: true,
    })
  })
})
