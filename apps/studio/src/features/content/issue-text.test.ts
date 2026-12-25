import { expect, test } from 'vitest'
import { validateBilingualDimension } from '../../../shared/bilingual-validation'
import {
  createEmptyWorldSource,
  validatePublishedWorldSource,
} from '../../../worker/content-contract'
import { issueText } from './issue-text'

test('names the section and what to do instead of the internal path', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const { metadata } of Object.values(source.locales))
    metadata.starterKit = {
      enabled: true,
      grants: [{ itemId: 'item-id', quantity: 1 }],
    }
  let message = ''
  try {
    validatePublishedWorldSource(source)
  } catch (error) {
    message = (error as Error).message
  }
  expect(issueText(message).split('\n')).toEqual([
    'Starter Kit › Grants › #1 › Item ID (Chinese): choose an existing ID instead of "item-id"',
    'Starter Kit › Grants › #1 › Item ID (English): choose an existing ID instead of "item-id"',
  ])
})

test.each([
  [
    'metadata:quests["wolf-hunt"].objectives[0].description requires both Chinese and English.',
    'Quests › "wolf-hunt" › Objectives › #1 › Description: fill in both Chinese and English',
  ],
  [
    'locales.zh.campaigns.fireTale.tasks.firstTask.locationAreaId requires a reference ID',
    'Campaigns › "fireTale" › Tasks › "firstTask" › Location area ID (Chinese): choose an ID',
  ],
  [
    'metadata:areas.length shared field must match across locales; only declared localized text may differ',
    'Locations › Number of entries: use the same value in Chinese and English',
  ],
  [
    'metadata.areas.harbor: new games start here, so it must be an unlocked town',
    'Locations › "harbor": new games start here, so it must be an unlocked town',
  ],
  [
    'metadata.grimoire must have identical ids/keys in zh and en',
    'Abilities: must have identical ids/keys in Chinese and English',
  ],
  ['World content validation failed', 'World content validation failed'],
])('%s', (message, text) => {
  expect(issueText(message)).toBe(text)
})

test('an ID of digits is not taken for a position', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const { metadata } of Object.values(source.locales))
    metadata.items = [{ id: '12', name: '', description: 'Text' }]
  expect(
    issueText(validateBilingualDimension(source, 'metadata:items')[0].message)
  ).toBe('Items › "12" › Name: fill in both Chinese and English')
})
