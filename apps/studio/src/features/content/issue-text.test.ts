import {
  checkWorld,
  createEmptyWorldSource,
  languageIssues,
} from '@anify/module-contract/check'
import { expect, test } from 'vitest'
import { issueText } from './issue-text'

test('names the section and what to do instead of the internal path', () => {
  const source = { ...createEmptyWorldSource('test', 'Test'), author: 'Test' }
  for (const { metadata } of Object.values(source.locales))
    metadata.starterKit = {
      enabled: true,
      grants: [{ itemId: 'item-id', quantity: 1 }],
    }
  const issues = checkWorld(source, { publication: true })
  expect(issues.map(issueText)).toEqual([
    'Starter Kit › Grants › #1 › Item ID (Chinese): choose an existing ID instead of "item-id"',
    'Starter Kit › Grants › #1 › Item ID (English): choose an existing ID instead of "item-id"',
  ])
})

test.each([
  [
    'metadata.quests["wolf-hunt"].objectives[0].description requires both Chinese and English',
    'Quests › "wolf-hunt" › Objectives › #1 › Description: fill in both Chinese and English',
  ],
  [
    'locales.zh.campaigns["fireTale"].tasks["firstTask"].locationAreaId requires a reference ID',
    'Campaigns › "fireTale" › Tasks › "firstTask" › Location area ID (Chinese): choose an ID',
  ],
  [
    'metadata.areas["harbor"].dangerLevel must be the same in both languages',
    'Locations › "harbor" › Danger level: use the same value in Chinese and English',
  ],
  [
    'metadata.areas["harbor"]: new games start here, so it must be an unlocked town',
    'Locations › "harbor": new games start here, so it must be an unlocked town',
  ],
  [
    'metadata.grimoire must have the same number of entries in both languages',
    'Abilities: must have the same number of entries in both languages',
  ],
  ['author is required', 'World Definition › Author: fill this in'],
  ['author: must not be empty', 'World Definition › Author: must not be empty'],
  ['World content validation failed', 'World content validation failed'],
])('%s', (message, text) => {
  expect(issueText(message)).toBe(text)
})

test('an ID of digits is not taken for a position', () => {
  const source = createEmptyWorldSource('test', 'Test')
  for (const { metadata } of Object.values(source.locales))
    metadata.items = [{ id: '12', name: '', description: 'Text' }]
  expect(
    languageIssues(source, true)
      .filter((issue) => issue.includes('items'))
      .map(issueText)
  ).toEqual(['Items › "12" › Name: fill in both Chinese and English'])
})
