import assert from 'node:assert/strict';
import test from 'node:test';

import { createDefaultSave } from '../../src/types.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { projectPlayerGame } from '../../worker/player-projection.ts';
import { projectWorld } from '../../worker/world-projection.ts';
import { companionWorld } from '../helpers/companion-worlds.ts';

test('player save projection derives dynamic quest completion without mutating canonical state', () => {
  const save = createDefaultSave('anthromyth', 'meadow-desolate-courtyard', 'en');
  save.inventory.push({
    itemId: 'projection-sword',
    quantity: 1,
    name: 'Projection Sword',
    description: 'Projection fixture.',
    kind: 'equipment',
    slot: 'weapon',
    stats: [
      { name: 'ATK', value: 3 },
      { name: 'HP', value: 20 },
      { name: 'CRIT', value: 5 },
    ],
  });
  save.equippedItems = ['projection-sword'];
  save.dynamicQuests.quests.push({
    id: 'violet-crystal-after-image',
    name: 'Violet Crystal After-Image',
    description: 'Identify the source of the violet residue.',
    category: 'side',
    objectives: [{ id: 'identify-source', description: 'Identify the source.' }],
    rewards: [],
    completionConditions: [{ type: 'flag_set', target: 'violet-crystal-source-identified' }],
    createdAt: '2026-07-19T00:00:00.000Z',
  });
  save.dynamicQuests.activeQuestIds.push('violet-crystal-after-image');

  const before = structuredClone(save);
  const blocked = projectPlayerGame(save);
  assert.deepEqual(blocked.characterStats, {
    nextLevelExperience: 70,
    levelProgress: 0,
    effectiveMaxHp: 120,
    effectiveMaxMp: 50,
    attack: 19,
    defense: 7,
    speed: 11,
    criticalChance: 0.05,
    evasionChance: 0,
    resistance: 0,
  });
  assert.deepEqual(blocked.questStatuses['violet-crystal-after-image'], {
    completable: false,
    conditions: [{ type: 'flag_set', target: 'violet-crystal-source-identified', met: false }],
  });
  assert.deepEqual(save, before);

  save.flags['violet-crystal-source-identified'] = true;
  const ready = projectPlayerGame(save);
  assert.deepEqual(ready.questStatuses['violet-crystal-after-image'], {
    completable: true,
    conditions: [{ type: 'flag_set', target: 'violet-crystal-source-identified', met: true }],
  });
});


test('quest projections use per-quest kills rather than historical defeated enemies', () => {
  const save = createDefaultSave('anthromyth', 'town', 'en');
  save.dynamicQuests.quests.push({
    id: 'hunt', name: 'Hunt', description: 'Two kills.', category: 'side',
    objectives: [], rewards: [], createdAt: '2026-09-15T00:00:00Z',
    completionConditions: [{ type: 'enemy_defeated', target: 'wolf', count: 2 }],
  });
  save.narrative.adventureProgress.forest = {
    timesEntered: 1, completed: false, lastNarrative: '', defeatedEnemies: ['wolf'],
  };
  assert.equal(projectPlayerGame(save).questStatuses.hunt?.completable, false);
  save.dynamicQuests.enemyDefeats = { hunt: { wolf: 1 } };
  assert.equal(projectPlayerGame(save).questStatuses.hunt?.conditions[0]?.met, false);
  save.dynamicQuests.enemyDefeats.hunt!.wolf = 2;
  const before = structuredClone(save);
  assert.equal(projectPlayerGame(save).questStatuses.hunt?.completable, true);
  assert.equal(projectPlayerGame(save).questStatuses.hunt?.conditions[0]?.met, true);
  assert.deepEqual(save, before);
});


test('level progress uses the Engine level threshold and does not mutate the save', () => {
  const save = createDefaultSave('anthromyth', 'town', 'en');
  save.player.level = 2;
  for (const [exp, expected] of [[0, 0], [149, 87], [170, 100], [240, 100]]) {
    save.player.exp = exp!;
    const before = structuredClone(save);
    const { characterStats } = projectPlayerGame(save);
    assert.equal(characterStats.nextLevelExperience, 170);
    assert.equal(characterStats.levelProgress, expected);
    assert.deepEqual(save, before);
  }
});

test('player projection exposes the memories the current adventure unlocks', () => {
  const save = createDefaultSave('anthromyth', 'meadow-desolate-courtyard', 'en');
  assert.deepEqual(projectPlayerGame(save).mediaUnlocked, { image: false, video: false });
  save.adventure = {
    sessionId: 'session', areaId: 'meadow', returnTownAreaId: 'town', phase: 'active', prologueStep: null,
    partyCharacterIds: [], gmThreadId: null, startedAt: '2026-10-11T00:00:00.000Z', turnCount: 1, choices: [],
  };
  assert.deepEqual(projectPlayerGame(save).mediaUnlocked, { image: true, video: true });
  const world = companionWorld('anthromyth', { prologue: true });
  save.adventure.prologueStep = 2;
  assert.deepEqual(projectPlayerGame(save, world).mediaUnlocked, { image: false, video: true });
  assert.deepEqual(projectPlayerGame(save).mediaUnlocked, { image: false, video: false }, 'while the world cannot be read');
});

function createWorld(): WorldMetadata {
  return {
    world: { id: 'world', name: 'World', description: '', version: '1', type: 'sandbox', available: true },
    areas: ['town', 'forest'].map((id) => ({
      id, name: id, type: id === 'town' ? 'town' : 'adventure',
      mapX: 0, mapY: 0, icon: '', dangerLevel: 0, connectedAreas: [], unlocked: true,
    })),
    realms: [
      { id: 'locked', name: 'Locked', accessible: false, defaultAreaId: 'town' },
      { id: 'invalid', name: 'Invalid', accessible: true, defaultAreaId: 'missing' },
      { id: 'valid', name: 'Valid', accessible: true, defaultAreaId: 'forest' },
    ],
    characters: [0, 9, 10, 59, 100].map((baseFavorability) => ({
      id: `character-${baseFavorability}`, name: 'Character', description: '', role: 'companion',
      baseFavorability,
      attributes: { perception: 10, agility: 10, strength: 10, intelligence: 10, charisma: 10 },
    })),
    equipment: [], items: [], quests: [],
  };
}

test('world projection uses the canonical default resolver without changing published metadata', () => {
  const world = createWorld();
  const before = structuredClone(world);
  assert.equal(projectWorld(world).defaultAreaId, 'forest');
  assert.deepEqual(world, before);
  world.realms!.unshift({ id: 'world', name: 'Home', accessible: true, defaultAreaId: 'town' });
  assert.equal(projectWorld(world).defaultAreaId, 'town');
  world.realms = [];
  assert.equal(projectWorld(world).defaultAreaId, 'town');
  world.areas = [];
  assert.throws(() => projectWorld(world), /has no areas configured/);
});

test('a player reads the pictures of a prologue, never its guide or steps', () => {
  const world = companionWorld('anthromyth', { prologue: true });
  assert.deepEqual(projectWorld(world).world.prologue, { pictures: [] });
  world.world.prologue!.pictures = [{ image: '/one.svg', text: 'One.' }];
  assert.deepEqual(projectWorld(world).world, { ...world.world, prologue: { pictures: [{ image: '/one.svg', text: 'One.' }] } });
  assert.equal('prologue' in projectWorld(createWorld()).world, false);
});

test('a player reads no campaign, whose text would tell the story ahead', () => {
  const world = createWorld();
  world.campaigns = [{ id: 'saga', title: '', summary: '', worldview: '', presetStory: 'The end.', presetCharacters: [], tasks: [] }];
  assert.equal('campaigns' in projectWorld(world), false);
});

test('Engine owns the existing base-favorability display rules including decile boundaries', () => {
  assert.deepEqual(projectWorld(createWorld()).characterAffection, {
    'character-0': { level: 1, progress: 0 },
    'character-9': { level: 1, progress: 90 },
    'character-10': { level: 2, progress: 0 },
    'character-59': { level: 6, progress: 90 },
    'character-100': { level: 11, progress: 0 },
  });
});
