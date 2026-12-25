import { expect, it } from 'vitest'
import { createEmptyWorldSource } from './content-contract.ts'
import { validateStackableItems } from './stackable-items.ts'

function source(stackable: unknown) {
  const world = createEmptyWorldSource('test-world', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    world.locales[locale].metadata.items = [
      {
        id: 'potion',
        ...(stackable === undefined ? {} : { stackable: stackable as boolean }),
      },
    ]
  }
  return world
}

it('permits enabling stacking and preserves enabled IDs', () => {
  expect(validateStackableItems(source(false), new Set())).toEqual([])
  expect(validateStackableItems(source(true), new Set())).toEqual(['potion'])
  expect(validateStackableItems(source(true), new Set(['potion']))).toEqual([
    'potion',
  ])
})

it('rejects disabling or removing the field through JSON after stacking is locked', () => {
  for (const value of [false, undefined, null, 'true']) {
    expect(() =>
      validateStackableItems(source(value), new Set(['potion']))
    ).toThrow(/cannot be disabled/)
  }
})

it('permits deletion but rejects recreating a locked ID as nonstackable', () => {
  const empty = createEmptyWorldSource('test-world', 'Test')
  const locks = new Set(['potion'])
  expect(validateStackableItems(empty, locks)).toEqual([])
  expect(() => validateStackableItems(source(false), locks)).toThrow(
    /cannot be disabled/
  )
})

it('rejects enabling stacking in only one language', () => {
  const world = source(true)
  world.locales.en.metadata.items = [{ id: 'potion', stackable: false }]
  expect(() => validateStackableItems(world, new Set())).toThrow(
    /both languages/
  )
})
