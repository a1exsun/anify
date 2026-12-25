import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveWorldDefaultAreaId } from '../../src/app/world/resolveWorldDefaultArea.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

test('resolveWorldDefaultAreaId skips invalid accessible realm defaults and keeps searching', () => {
  const world: WorldMetadata = {
    world: {
      id: 'anthromyth',
      name: 'Anthromyth',
      description: 'test world',
      version: '1.0.0',
      type: 'campaign',
      available: true,
    },
    areas: [
      {
        id: 'starter-town',
        name: 'Starter Town',
        type: 'town',
        mapX: 0,
        mapY: 0,
        icon: '🏘️',
        dangerLevel: 1,
        connectedAreas: [],
        unlocked: true,
      },
      {
        id: 'valid-forest',
        name: 'Valid Forest',
        type: 'adventure',
        mapX: 1,
        mapY: 0,
        icon: '🌲',
        dangerLevel: 2,
        connectedAreas: [],
        unlocked: true,
      },
    ],
    characters: [],
    equipment: [],
    items: [],
    quests: [],
    scenes: {},
    enemies: [],
    realms: [
      { id: 'other-a', name: 'Other A', accessible: true, defaultAreaId: 'missing-area' },
      { id: 'other-b', name: 'Other B', accessible: true, defaultAreaId: 'valid-forest' },
    ],
  };

  assert.equal(resolveWorldDefaultAreaId(world), 'valid-forest');
});
