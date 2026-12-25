import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from '../../src/engine.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import type { CoreSaveData } from '../../src/types.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null {
    return this.value;
  }
  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class TestDataProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['spec-world'];
  }

  async loadWorldMeta() {
    return { id: 'spec-world', name: 'Spec World', description: 'test', type: 'sandbox' as const, available: true };
  }

  async loadWorld() {
    return {
      world: {
        id: 'spec-world',
        name: 'Spec World',
        description: 'test',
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
          connectedAreas: ['forest'],
          unlocked: true,
        },
        {
          id: 'forest',
          name: 'Forest',
          type: 'adventure',
          mapX: 1,
          mapY: 1,
          icon: 'forest',
          dangerLevel: 2,
          connectedAreas: ['town'],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [],
      starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 1 }] },
      items: [{
        id: 'return-scroll',
        name: 'Return Scroll',
        type: 'consumable',
        rarity: 'common',
        icon: 'scroll',
        description: 'Return to town.',
        stackable: true,
        maxStack: 99,
        price: 1,
      }],
      quests: [],
      scenes: {},
    } as any;
  }
}

test('entering an adventure area updates location before the GM starts the session', async () => {
  const provider = new TestDataProvider();
  const storage = new MemoryStateStorage();
  const engine = new GameEngine(provider, storage);

  const load = await engine.loadWorld('spec-world', 'en');
  assert.equal(load.success, true);

  const invalidThread = engine.startAdventure('forest', 'invalid thread');
  assert.equal(invalidThread.success, false);
  assert.match(invalidThread.message, /must not contain whitespace/);
  assert.equal(engine.getSave()?.adventure, null);

  const locationEnter = engine.dispatch('explore.enter forest');
  assert.equal(locationEnter.success, true);
  assert.equal(engine.getSave()?.currentAreaId, 'forest');
  assert.equal(engine.getSave()?.pendingAdventureOriginAreaId, 'town');
  assert.equal(engine.getSave()?.adventure, null);
  assert.equal(engine.getSave()?.resumeCheckpoint.stateNode, 'adventure.ready');

  const enter = engine.startAdventure('forest', 'gm-thread-1');
  assert.equal(enter.success, true);
  assert.equal(engine.getSave()?.currentAreaId, 'forest');
  assert.equal(engine.getSave()?.adventure?.areaId, 'forest');
  assert.equal(engine.getSave()?.adventure?.gmThreadId, 'gm-thread-1');
  assert.equal(engine.getSave()?.pendingAdventureOriginAreaId, null);
  assert.equal(engine.getSave()?.flags['arrived-forest'], true);

  const adventure = engine.dispatch('adventure.show');
  assert.equal(adventure.success, true);
  assert.match(adventure.message, /=== Adventure: Forest ===/);
  assert.match(adventure.message, /State: opening/);
  assert.match(adventure.message, /Turns: 0/);

  const leave = engine.dispatch('adventure.return');
  assert.equal(leave.success, true);
  assert.equal(engine.getSave()?.currentAreaId, 'town');
  assert.equal(engine.dispatch('adventure.show').success, false);
  assert.ok(storage.load());
});

test('the dedicated adventure transition rejects non-adjacent ids without mutation', async () => {
  const provider = new TestDataProvider();
  const storage = new MemoryStateStorage();
  const engine = new GameEngine(provider, storage);

  const load = await engine.loadWorld('spec-world', 'en');
  assert.equal(load.success, true);

  const locationEnter = engine.dispatch('explore.enter adventure-crystal-ridge');
  assert.equal(locationEnter.success, false);

  const enter = engine.startAdventure('adventure-crystal-ridge');
  assert.equal(enter.success, false);
  assert.match(enter.message, /unavailable/);
  assert.equal(engine.getSave()?.currentAreaId, 'town');
  assert.equal(engine.getSave()?.adventure, null);
  assert.equal(engine.getSave()?.visitedAreas.includes('adventure-crystal-ridge'), false);
  assert.equal(engine.getSave()?.flags['arrived-adventure-crystal-ridge'], undefined);
});
