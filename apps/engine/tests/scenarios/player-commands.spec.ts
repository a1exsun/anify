import assert from 'node:assert/strict';
import test from 'node:test';

import { listScreens } from '../../src/screens/index.ts';

test('screens offer exactly the player commands', () => {
  const commands = listScreens().flatMap((screen) => screen.actions.map((action) => `${screen.name}.${action}`));

  assert.deepEqual(commands.sort(), [
    'adventure.return',
    'adventure.show',
    'battle.attack',
    'battle.flee',
    'battle.item',
    'battle.show',
    'battle.skill',
    'character.equip',
    'character.show',
    'character.unequip',
    'explore.buy',
    'explore.enter',
    'explore.sell',
    'explore.shop',
    'explore.show',
    'inventory.claim',
    'inventory.drop',
    'inventory.show',
    'inventory.use',
    'map.info',
    'map.realms',
    'map.regions',
    'map.show',
    'map.worlds',
    'quest.active',
    'quest.info',
    'quest.offer-accept',
    'quest.offer-reject',
    'quest.offer-shelve',
  ]);
});
