import assert from 'node:assert/strict';
import test from 'node:test';

import type { CoreSaveData } from '../../src/types.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import { GameEngine } from '../../src/engine.ts';

class MemoryStateStorage implements StateStorage {
  private value: CoreSaveData | null = null;

  load(): CoreSaveData | null {
    return this.value;
  }

  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class MinimalProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['alpha'];
  }

  async loadWorldMeta() {
    return {
      id: 'alpha',
      name: 'Alpha World',
      description: 'Test world',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'alpha',
        name: 'Alpha World',
        description: 'Test world',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      areas: [
        {
          id: 'town',
          name: 'Town',
          type: 'town',
          mapX: 0,
          mapY: 0,
          icon: 'town',
          dangerLevel: 1,
          connectedAreas: [],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [],
      items: [],
      quests: [],
      scenes: {},
    } as any;
  }
}

test('capabilities expose schema for each command and a shared error catalog', async () => {
  const engine = new GameEngine(new MinimalProvider(), new MemoryStateStorage());
  const capabilities = engine.getCapabilities();

  assert.equal(capabilities.version, 2);
  assert.ok(Array.isArray(capabilities.commandSchemas));
  assert.ok(capabilities.commandSchemas.length > 0);

  const dispatchSchemas = new Map(
    capabilities.commandSchemas
      .filter((entry) => entry.transport === 'dispatch')
      .map((entry) => [entry.command, entry]),
  );

  assert.deepEqual([...dispatchSchemas.keys()].sort(), [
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

  for (const screen of capabilities.screens) {
    for (const action of screen.actions) {
      const command = `${screen.name}.${action}`;
      assert.ok(dispatchSchemas.has(command), `missing schema for ${command}`);
    }
  }

  for (const schema of capabilities.commandSchemas) {
    for (const errorCode of schema.errorCodes) {
      assert.ok(
        capabilities.errorCatalog[errorCode],
        `schema ${schema.command} references unknown error code ${errorCode}`,
      );
    }
  }

  assert.equal(dispatchSchemas.has('map.travel'), false);
  assert.equal(dispatchSchemas.has('map.enter'), false);
  assert.equal(dispatchSchemas.has('battle.start'), false);
  assert.equal(dispatchSchemas.has('battle.resolve-defeat'), false);
  assert.equal(dispatchSchemas.has('explore.interact'), false);
  assert.equal(dispatchSchemas.has('explore.talk'), false);
  assert.equal(dispatchSchemas.has('quest.accept'), false);
  assert.equal(dispatchSchemas.has('quest.complete'), false);
  assert.equal(dispatchSchemas.has('quest.force-complete'), false);
  assert.equal([...dispatchSchemas.keys()].some((command) => command.startsWith('state.')), false);
  assert.equal(capabilities.screens.some((screen) => screen.name === 'state'), false);
  assert.equal(dispatchSchemas.get('adventure.return')?.usage, 'adventure.return');

  const metaCommands = capabilities.commandSchemas
    .filter((entry) => entry.transport === 'meta')
    .map((entry) => entry.usage)
    .sort();

  assert.deepEqual(
    [...capabilities.metaCommands].sort(),
    metaCommands,
    'metaCommands should stay in sync with meta command schemas',
  );
});
