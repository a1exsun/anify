import assert from 'node:assert/strict';
import test from 'node:test';

import type { WorldMetadata } from '../../src/types/world-metadata.ts';
import { projectWorld } from '../../worker/world-projection.ts';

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

test('Engine owns the existing base-favorability display rules including decile boundaries', () => {
  assert.deepEqual(projectWorld(createWorld()).characterAffection, {
    'character-0': { level: 1, progress: 0 },
    'character-9': { level: 1, progress: 90 },
    'character-10': { level: 2, progress: 0 },
    'character-59': { level: 6, progress: 90 },
    'character-100': { level: 11, progress: 0 },
  });
});
