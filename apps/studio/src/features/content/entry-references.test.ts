import { expect, test } from 'vitest'
import { createEmptyWorldSource } from '../../../worker/content-contract'
import { lostReferences } from './entry-references'

test('lists each place once that names a removed entry, and no reference that was wrong before', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const { metadata } of Object.values(source.locales)) {
    metadata.items = [{ id: 'letter' }, { id: 'coin' }]
    metadata.starterKit = {
      enabled: true,
      grants: [
        { itemId: 'coin', quantity: 1 },
        { itemId: 'letter', quantity: 1 },
        { itemId: 'missing', quantity: 1 },
      ],
    }
  }
  const remaining = structuredClone(source)
  for (const { metadata } of Object.values(remaining.locales))
    metadata.items = [{ id: 'coin' }]

  expect(lostReferences(source, remaining)).toEqual([
    'Starter Kit › Grants › #2 › Item ID',
  ])
  expect(lostReferences(source, source)).toEqual([])
})
