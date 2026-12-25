import { expect, it } from 'vitest'
import { worldSource } from '../tests/fixtures/content.ts'
import type { JsonValue } from './content-contract.ts'
import { validateStackableItems } from './stackable-items.ts'

const locked = new Set(['potion'])
const potion = (stackable?: JsonValue) => worldSource(({ metadata }) => {
  metadata.items = [{ id: 'potion', ...(stackable === undefined ? {} : { stackable }) }]
})

it('permits enabling stacking, preserves enabled IDs and permits their deletion', () => {
  expect(validateStackableItems(potion(false), new Set())).toEqual([])
  expect(validateStackableItems(potion(true), new Set())).toEqual(['potion'])
  expect(validateStackableItems(potion(true), locked)).toEqual(['potion'])
  expect(validateStackableItems(worldSource(), locked)).toEqual([])
})

it.each([false, undefined, null, 'true'])('refuses %s for an item whose stacking is locked', (value) => {
  expect(() => validateStackableItems(potion(value), locked)).toThrow(/cannot be disabled/)
})

it('rejects enabling stacking in only one language', () => {
  const source = potion(true)
  source.locales.en.metadata.items = [{ id: 'potion', stackable: false }]
  expect(() => validateStackableItems(source, new Set())).toThrow(/both languages/)
})
