import { expect, it } from 'vitest'
import {
  addStarterGrant,
  deleteStarterGrant,
  normalizeStarterQuantity,
  parseStarterKit,
  parseStarterKitPair,
  updateStarterGrant,
} from './starter-kit-editor-model'

const kit = {
  enabled: true,
  grants: [{ itemId: 'potion', quantity: 3, custom: true }],
}
const parse = (zh: object, en: object) =>
  parseStarterKitPair(JSON.stringify(zh), JSON.stringify(en))

it('reads one kit for both languages', () => {
  expect(parse(kit, kit)).toEqual({ kit, error: null })
  expect(parse(kit, { ...kit, enabled: false }).kit).toBeNull()
})

it.each([
  { enabled: 'yes' },
  { grants: undefined },
  { grants: [{ itemId: ' ', quantity: 1 }] },
  { grants: [{ itemId: 'a', quantity: 0 }] },
  { grants: [kit.grants[0], kit.grants[0]] },
])('refuses a kit with %j', (change) => {
  const invalid = JSON.stringify({ ...kit, ...change })
  expect(parseStarterKit(invalid).kit).toBeNull()
})

it('adds, updates and deletes grants without discarding extra fields', () => {
  const added = addStarterGrant(kit)
  const updated = updateStarterGrant(added, 0, { quantity: 4 })
  expect(updated.grants).toEqual([
    { itemId: 'potion', quantity: 4, custom: true },
    { itemId: 'item-id', quantity: 1 },
  ])
  expect(() => updateStarterGrant(added, 1, { itemId: 'potion' })).toThrow(
    'already exists'
  )
  expect(deleteStarterGrant(added, 1)).toEqual(kit)
  expect(normalizeStarterQuantity('0')).toBe(1)
})
