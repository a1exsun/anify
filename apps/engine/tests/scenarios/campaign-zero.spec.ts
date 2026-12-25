import assert from 'node:assert/strict';
import test from 'node:test';

import { adventureMediaUnlocked, campaignZeroStep } from '../../src/app/adventure/campaign-zero-showcase.ts';
import { GameEngine } from '../../src/engine.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import type { CoreSaveData } from '../../src/types.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null { return this.value; }
  save(data: CoreSaveData): void { this.value = structuredClone(data); }
}

const opening = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};

function area(id: string, type: 'town' | 'adventure', connectedAreas: string[]) {
  return { id, name: id, type, mapX: 0, mapY: 0, icon: type, dangerLevel: 1, connectedAreas, unlocked: true };
}

function campaignZeroWorld(): WorldMetadata {
  return {
    world: {
      id: 'zero-world',
      name: 'Zero World',
      description: 'Campaign 0 contract.',
      version: '1',
      type: 'campaign',
      available: true,
      campaignZero: { originAreaId: 'chaos', areaId: 'prologue', opening },
    },
    starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 10 }] },
    areas: [
      area('chaos', 'town', ['prologue']),
      area('prologue', 'adventure', ['chaos', 'plaza']),
      area('plaza', 'town', ['road']),
      area('road', 'adventure', ['plaza']),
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
  };
}

async function createEngine(world = campaignZeroWorld()) {
  const provider: DataProvider = {
    async listWorlds() { return ['zero-world']; },
    async loadWorldMeta() {
      return { id: 'zero-world', name: 'Zero World', description: 'Campaign 0 contract.', type: 'campaign', available: true };
    },
    async loadWorld() { return structuredClone(world); },
  };
  const engine = new GameEngine(provider, new MemoryStateStorage());
  await engine.loadWorld('zero-world', 'en');
  return engine;
}

test('a new save starts inside Campaign 0 with its pre-authored opening committed', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(save.currentAreaId, 'prologue');
  assert.deepEqual(save.visitedAreas, ['chaos', 'prologue']);
  assert.equal(save.adventure?.campaignZero, true);
  assert.equal(save.adventure?.phase, 'active');
  assert.equal(save.adventure?.turnCount, 1);
  assert.equal(save.adventure?.returnTownAreaId, 'chaos');
  assert.deepEqual(save.adventure?.choices, opening.choices);
  assert.equal(save.adventure?.gmThreadId, null);
  assert.equal(save.resumeCheckpoint.stateNode, 'adventure.await_choice');
  assert.equal(save.narrative.transcript.at(-1)?.text, opening.narrative);
  assert.equal(save.narrative.adventureProgress.prologue?.lastNarrative, opening.narrative);
  assert.equal(save.narrative.adventureProgress.prologue?.timesEntered, 1);
  assert.equal(save.inventory.find((item) => item.itemId === 'return-scroll')?.quantity, 10);
});

test('worlds without Campaign 0 keep new saves in their default town', async () => {
  const world = campaignZeroWorld();
  delete world.world.campaignZero;
  const save = (await createEngine(world)).getSave()!;
  assert.equal(save.currentAreaId, 'chaos');
  assert.equal(save.adventure, null);
});

test('Campaign 0 completion settles in the regular town, never in its origin', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const intoOrigin = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The party drifts back into chaos.',
    choices: [],
    adventureEnd: { reason: 'completed', destinationAreaId: 'chaos' },
  });
  assert.equal(intoOrigin.success, false);
  assert.match(intoOrigin.message, /not an adjacent unlocked town/);
  const completed = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'A falling star lands on the plaza.',
    choices: [],
    adventureEnd: { reason: 'completed', flagsSet: ['campaign-zero-falling-star'] },
  });
  assert.equal(completed.success, true);
  assert.equal(save.currentAreaId, 'plaza');
  assert.equal(save.adventure, null);
  assert.equal(save.flags['campaign-zero-falling-star'], true);
  assert.equal(save.narrative.adventureProgress.prologue?.completed, true);
});

test('Return Scrolls and deaths land in the origin, which only restarts Campaign 0', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.equal(save.currentAreaId, 'chaos');
  assert.equal(save.adventure, null);
  assert.match(engine.dispatch('explore.show').message, /prologue: Start adventure/);

  assert.equal(engine.dispatch('explore.enter prologue').success, true);
  assert.equal(save.pendingAdventureOriginAreaId, 'chaos');
  assert.equal(engine.startAdventure('prologue', 'gm:restart').success, true);
  assert.equal(save.adventure?.campaignZero, true);
  assert.equal(save.adventure?.phase, 'active');
  assert.equal(save.adventure?.gmThreadId, 'gm:restart');
  assert.deepEqual(save.adventure?.choices, opening.choices);
  assert.equal(save.narrative.adventureProgress.prologue?.timesEntered, 2);

  const died = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'The fall goes wrong.',
    choices: [],
    adventureEnd: { reason: 'death' },
  });
  assert.equal(died.success, true);
  assert.equal(save.currentAreaId, 'chaos');
  assert.deepEqual(save.inventory, []);
});

test('regular adventures from other towns are not Campaign 0', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: 'A falling star lands on the plaza.',
    choices: [],
    adventureEnd: { reason: 'completed' },
  });
  assert.equal(engine.startAdventure('road').success, true);
  assert.equal(save.adventure?.campaignZero, false);
  assert.equal(save.adventure?.phase, 'opening');
  assert.deepEqual(save.adventure?.choices, []);
});

test('Campaign 0 commits its showcase steps only in their fixed order and unlocks memories along them', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const commit = (showcase: 'illustration' | 'video' | 'image') => engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision, narrative: 'The sealed door answers.', choices: ['A', 'B', 'C'], showcase,
  });
  const unlocked = () => [adventureMediaUnlocked(save.adventure!, 'video'), adventureMediaUnlocked(save.adventure!, 'image')];
  assert.match(commit('video').message, /expects the showcase step "illustration" next/);
  for (const step of ['illustration', 'illustration', 'illustration'] as const) assert.equal(commit(step).success, true);
  assert.deepEqual(unlocked(), [false, false]);
  assert.match(commit('image').message, /expects the showcase step "video" next/);
  assert.equal(commit('video').success, true);
  assert.deepEqual(unlocked(), [true, false]);
  assert.equal(commit('image').success, true);
  assert.deepEqual(unlocked(), [true, true]);
  assert.equal(save.adventure?.showcase, 5);
  assert.match(commit('image').message, /already completed every showcase step/);
});

test('a Campaign 0 save that wandered past its steps resumes at the first missing one', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const adventure = save.adventure!;
  adventure.turnCount = 16;
  const steps = [0, 1, 2, 3, 4, 5].map((showcase) => campaignZeroStep({ ...adventure, showcase })!.step);
  assert.deepEqual(steps, [4, 5, 6, 7, 8, 9]);
  // A battle fought before the showcase was complete does not stand in for step 9.
  assert.equal(campaignZeroStep({ ...adventure, showcase: 2, choices: [] })!.step, 6);
  assert.equal(campaignZeroStep({ ...adventure, showcase: 5, choices: [] })!.step, 10);
  assert.equal(campaignZeroStep({ ...adventure, campaignZero: false }), null);
});

test('no Campaign 0 step tells the GM the real name of the girl in the star sea', async () => {
  const adventure = (await createEngine()).getSave()!.adventure!;
  const steps = [
    ...[1, 2, 3].map((turnCount) => campaignZeroStep({ ...adventure, turnCount })!),
    ...[0, 1, 2, 3, 4, 5].map((showcase) => campaignZeroStep({ ...adventure, turnCount: 4, showcase })!),
    campaignZeroStep({ ...adventure, turnCount: 10, showcase: 5, choices: [] })!,
  ];
  assert.deepEqual(steps.map(({ step }) => step), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.doesNotMatch(JSON.stringify(steps), /Lynn/iu);
});

test('regular adventures have no showcase steps and never lock memories', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision, narrative: 'A falling star lands on the plaza.', choices: [], adventureEnd: { reason: 'completed' },
  });
  assert.equal(engine.startAdventure('road').success, true);
  engine.applyGmResolution({ type: 'adventure', revision: save.resumeCheckpoint.revision, narrative: 'The road opens.', choices: ['A', 'B', 'C'] });
  const illustrated = engine.applyGmResolution({
    type: 'adventure', revision: save.resumeCheckpoint.revision, narrative: 'A door appears.', choices: ['A', 'B', 'C'], showcase: 'illustration',
  });
  assert.match(illustrated.message, /Only Campaign 0 has showcase steps/);
  assert.equal(adventureMediaUnlocked(save.adventure!, 'video'), true);
  assert.equal(adventureMediaUnlocked(save.adventure!, 'image'), true);
});

test('the Campaign 0 origin cannot start any other adventure', async () => {
  const world = campaignZeroWorld();
  world.areas[0]!.connectedAreas.push('road');
  world.areas[3]!.connectedAreas.push('chaos');
  const engine = await createEngine(world);
  const save = engine.getSave()!;
  assert.equal(engine.dispatch('adventure.return').success, true);
  const started = engine.startAdventure('road');
  assert.equal(started.success, false);
  assert.match(started.message, /only leads into Campaign 0/);
  assert.equal(save.adventure, null);
});

test('a misconfigured Campaign 0 fails new-save creation instead of starting elsewhere', async () => {
  const world = campaignZeroWorld();
  world.world.campaignZero!.areaId = 'road';
  await assert.rejects(createEngine(world), /Campaign 0 cannot start/);
});
