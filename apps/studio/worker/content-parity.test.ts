import { expect, it } from 'vitest'
import { createEmptyWorldSource, validateWorldSource } from './content-contract.ts'

it('permits declared translated text and different object-key order', () => {
  const source = createEmptyWorldSource('test', 'Test')
  source.locales.zh.metadata.characters = [{ id: 'actor', name: '角色', description: '描述', personality: '安静', attributes: { strength: 7, agility: 8 } }]
  source.locales.en.metadata.characters = [{ attributes: { agility: 8, strength: 7 }, description: 'Description', name: 'Actor', id: 'actor', personality: 'Quiet' }]
  source.locales.zh.campaigns = [{ id: 'campaign', title: '标题', tasks: [{ id: 'task', title: '任务', objective: '调查', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  source.locales.en.campaigns = [{ id: 'campaign', title: 'Title', tasks: [{ id: 'task', title: 'Task', objective: 'Investigate', locationAreaId: 'draft-area', completionFlagKey: 'done' }] }]
  expect(() => validateWorldSource(source)).not.toThrow()
})

it('rejects shared numeric, reference, flag, geometry and action differences even in drafts', () => {
  const samples = [
    ['characters', [{ id: 'actor', attributes: { strength: 7 } }], [{ id: 'actor', attributes: { strength: 8 } }]],
    ['outfits', [{ id: 'outfit', characterId: 'a' }], [{ id: 'outfit', characterId: 'b' }]],
    ['enemies', [{ id: 'enemy', portrait: '/a.png' }], [{ id: 'enemy', portrait: '/b.png' }]],
    ['equipment', [{ id: 'sword', stats: [{ name: 'ATK', value: 5 }] }], [{ id: 'sword', stats: [{ name: 'DEF', value: 5 }] }]],
    ['grimoire', [{ id: 'skill', action: { effects: [{ type: 'damage', amount: 5 }] } }], [{ id: 'skill', action: { effects: [{ type: 'damage', amount: 6 }] } }]],
    ['scenes', { scene: { id: 'scene', spawnPosition: { x: 0, y: 0, z: 1 } } }, { scene: { id: 'scene', spawnPosition: { x: 0, y: 0, z: 2 } } }],
  ] as const
  for (const [dimension, zh, en] of samples) {
    const source = createEmptyWorldSource('test', 'Test')
    source.locales.zh.metadata[dimension] = JSON.parse(JSON.stringify(zh))
    source.locales.en.metadata[dimension] = JSON.parse(JSON.stringify(en))
    expect(() => validateWorldSource(source)).toThrow(/shared field/)
  }
  const source = createEmptyWorldSource('test', 'Test')
  source.locales.zh.campaigns = [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'a' }] }]
  source.locales.en.campaigns = [{ id: 'campaign', tasks: [{ id: 'task', completionFlagKey: 'b' }] }]
  expect(() => validateWorldSource(source)).toThrow(/shared field/)
})

it('rejects differing array order where Engine uses authored ordering', () => {
  const source = createEmptyWorldSource('test', 'Test')
  source.locales.zh.metadata.quests = [{ id: 'first' }, { id: 'second' }]
  source.locales.en.metadata.quests = [{ id: 'second' }, { id: 'first' }]
  expect(() => validateWorldSource(source)).toThrow(/shared field/)
})
