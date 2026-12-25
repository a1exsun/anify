import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine } from '../../src/engine.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import type { CoreSaveData } from '../../src/types.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null { return this.value; }
  save(data: CoreSaveData): void { this.value = structuredClone(data); }
}

class GraphWorldProvider implements DataProvider {
  async listWorlds() { return ['graph-world']; }
  async loadWorldMeta() {
    return {
      id: 'graph-world',
      name: 'Graph World',
      description: 'Adventure graph contract.',
      type: 'sandbox' as const,
      available: true,
    };
  }
  async loadWorld() {
    return {
      world: {
        id: 'graph-world',
        name: 'Graph World',
        description: 'Adventure graph contract.',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 10 }] },
      areas: [
        town('town-a', ['road']),
        adventure('road', ['town-a', 'town-b']),
        town('town-b', ['road']),
      ],
      characters: [],
      equipment: [],
      items: [{
        id: 'return-scroll',
        name: 'Return Scroll',
        type: 'consumable',
        rarity: 'common',
        icon: 'scroll',
        description: 'Return to the origin town.',
        stackable: true,
        maxStack: 99,
        price: 1,
      }],
      quests: [],
      scenes: {},
    } as any;
  }
}

function town(id: string, connectedAreas: string[]) {
  return {
    id,
    name: id,
    type: 'town',
    mapX: 0,
    mapY: 0,
    icon: 'town',
    dangerLevel: 1,
    connectedAreas,
    unlocked: true,
  };
}

function adventure(id: string, connectedAreas: string[]) {
  return { ...town(id, connectedAreas), type: 'adventure', icon: 'road' };
}

async function createEngine() {
  const engine = new GameEngine(new GraphWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('graph-world', 'en');
  return engine;
}

test('area entry count increments only for successful new adventure sessions', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('missing').success, false);
  assert.deepEqual(save.narrative.adventureProgress, {});
  assert.equal(engine.startAdventure('road').success, true);
  assert.equal(save.narrative.adventureProgress.road?.timesEntered, 1);
  assert.equal(engine.startAdventure('road').success, false);
  engine.dispatch('quest.active');
  assert.equal(save.narrative.adventureProgress.road?.timesEntered, 1);
  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.equal(engine.startAdventure('road').success, true);
  assert.equal(save.narrative.adventureProgress.road?.timesEntered, 2);
});

test('new adventures copy the configured world party while existing sessions keep their party', async () => {
  const engine = await createEngine();
  const world = engine.getWorld()!;
  world.characters = [{ id: 'ally-a' }, { id: 'ally-b' }] as typeof world.characters;
  world.world.initialPartyCharacterIds = ['ally-b', 'ally-a'];
  assert.equal(engine.startAdventure('road').success, true);
  assert.deepEqual(engine.getSave()!.adventure!.partyCharacterIds, ['ally-b', 'ally-a']);
  world.world.initialPartyCharacterIds.splice(0, 1);
  assert.deepEqual(engine.getSave()!.adventure!.partyCharacterIds, ['ally-b', 'ally-a']);
  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.equal(engine.startAdventure('road').success, true);
  assert.deepEqual(engine.getSave()!.adventure!.partyCharacterIds, ['ally-a']);
});

test('missing party means solo and invalid configured parties fail without modifying the save', async () => {
  const solo = await createEngine();
  assert.equal(solo.startAdventure('road').success, true);
  assert.deepEqual(solo.getSave()!.adventure!.partyCharacterIds, []);
  for (const ids of [['unknown'], ['ally', 'ally'], null, 'ally', [42]]) {
    const engine = await createEngine();
    const world = engine.getWorld()!;
    world.characters = [{ id: 'ally' }] as typeof world.characters;
    world.world.initialPartyCharacterIds = ids as unknown as string[];
    const before = JSON.stringify(engine.getSave());
    assert.equal(engine.startAdventure('road').success, false);
    assert.equal(JSON.stringify(engine.getSave()), before);
  }
});

test('adventure state stores choices without a duplicate narrative history', async () => {
  const engine = await createEngine();
  assert.equal(engine.startAdventure('road', 'gm:road').success, true);
  const save = engine.getSave()!;
  assert.equal(Object.hasOwn(save.adventure!, 'narrativeLog'), false);
  const narrative = 'A scout points toward the far gate.';
  const choices = ['Follow the scout', 'Inspect the road', 'Wait'];
  assert.equal(engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision, narrative, choices,
  }).success, true);
  assert.equal(save.adventure!.phase, 'active');
  assert.equal(save.adventure!.turnCount, 1);
  assert.deepEqual(save.adventure!.choices, choices);
  assert.equal(Object.hasOwn(save.adventure!, 'narrativeLog'), false);
  assert.equal(save.narrative.transcript.at(-1)?.text, narrative);
  const shown = engine.dispatch('adventure.show');
  assert.equal(shown.success, true);
  assert.match(shown.message, /State: active/);
  assert.match(shown.message, /1\. Follow the scout/);
  assert.equal(shown.message.includes(narrative), false);
});

test('a bridge adventure requires the GM to choose one adjacent destination town', async () => {
  const engine = await createEngine();
  assert.equal(engine.startAdventure('road').success, true);
  const save = engine.getSave()!;
  assert.equal(save.currentAreaId, 'road');
  assert.equal(save.adventure?.phase, 'opening');

  const missingDestination = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The road is clear.',
    choices: [],
    adventureEnd: { reason: 'completed' },
  });
  assert.equal(missingDestination.success, false);
  assert.match(missingDestination.message, /require destinationAreaId/);
  assert.equal(save.currentAreaId, 'road');

  const completed = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The party reaches the far gate.',
    choices: [],
    gold: 7,
    adventureEnd: { reason: 'completed', destinationAreaId: 'town-b' },
  });
  assert.equal(completed.success, true);
  assert.equal(save.currentAreaId, 'town-b');
  assert.equal(save.adventure, null);
  assert.equal(save.player.gold, 507);
});

test('Return Scroll is atomic, consumes one scroll, and ignores the far town', async () => {
  const engine = await createEngine();
  assert.equal(engine.startAdventure('road').success, true);
  const save = engine.getSave()!;
  assert.equal(save.inventory.find((item) => item.itemId === 'return-scroll')?.quantity, 10);

  const returned = engine.dispatch('adventure.return');
  assert.equal(returned.success, true);
  assert.equal(save.currentAreaId, 'town-a');
  assert.equal(save.adventure, null);
  assert.equal(save.resumeCheckpoint.stateNode, 'town');
  assert.equal(save.inventory.find((item) => item.itemId === 'return-scroll')?.quantity, 9);

  const restarted = engine.startAdventure('road');
  assert.equal(restarted.success, true);
  assert.equal(save.currentAreaId, 'road');
  assert.equal(save.adventure?.phase, 'opening');
});
