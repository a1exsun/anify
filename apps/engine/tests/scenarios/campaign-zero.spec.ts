import assert from 'node:assert/strict';
import test from 'node:test';

import { adventureMediaUnlocked, campaignZeroStep } from '../../src/app/adventure/campaign-zero-showcase.ts';
import { area, consumable, createEngine as startEngine, gameWorld, resolveTurn } from '../helpers/game-engine.ts';

const opening = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};

function campaignZeroWorld() {
  const world = gameWorld({
    starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 10 }] },
    areas: [area('chaos', 'town', ['prologue']), area('prologue', 'adventure', ['chaos', 'plaza']), area('plaza', 'town', ['road']), area('road', 'adventure', ['plaza'])],
    items: [consumable('return-scroll')],
  });
  world.world.campaignZero = { originAreaId: 'chaos', areaId: 'prologue', opening };
  return world;
}

const createEngine = (world = campaignZeroWorld()) => startEngine(world);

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
  const intoOrigin = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'chaos' } });
  assert.equal(intoOrigin.success, false);
  assert.match(intoOrigin.message, /not an adjacent unlocked town/);
  const completed = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed', flagsSet: ['campaign-zero-falling-star'] } });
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

  const died = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'death' } });
  assert.equal(died.success, true);
  assert.equal(save.currentAreaId, 'chaos');
  assert.deepEqual(save.inventory, []);
});

test('Campaign 0 commits its showcase steps only in their fixed order and unlocks memories along them', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const commit = (showcase: 'illustration' | 'video' | 'image') => resolveTurn(engine, { showcase });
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

test('regular adventures are not Campaign 0: no showcase steps, and memories are never locked', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed' } });
  assert.equal(engine.startAdventure('road').success, true);
  assert.deepEqual([save.adventure?.campaignZero, save.adventure?.phase, save.adventure?.choices], [false, 'opening', []]);
  resolveTurn(engine);
  const illustrated = resolveTurn(engine, { showcase: 'illustration' });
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
