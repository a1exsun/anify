import assert from 'node:assert/strict';
import test from 'node:test';

import { adventureMediaUnlocked, currentPrologueStep, debugAsset, runningPrologue } from '../../src/app/adventure/prologue.ts';
import { area, consumable, createEngine as startEngine, gameWorld, resolveTurn } from '../helpers/game-engine.ts';

const opening = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};
const quest = {
  id: 'cut-page', name: 'Cut page', description: '', category: 'main' as const, objectives: [], rewards: [],
  completionConditions: [{ type: 'flag_set' as const, target: 'traced' }],
};

function prologueWorld() {
  const world = gameWorld({
    starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 10 }] },
    areas: [area('chaos', 'town', ['prologue']), area('prologue', 'adventure', ['chaos', 'plaza']), area('plaza', 'town', ['road']), area('road', 'adventure', ['plaza'])],
    items: [consumable('return-scroll')],
  });
  world.world.prologue = {
    originAreaId: 'chaos', areaId: 'prologue', opening, guide: 'A secret.',
    steps: [
      { story: 'A page is cut.', hint: 'Accept it.', effects: { quest, gold: 5 } },
      { story: 'A film.', effects: { memory: { kind: 'video', asset: '/film.mp4' } } },
      { story: 'A walk.' },
      { story: 'A picture.', effects: { memory: { kind: 'image', asset: '/picture.svg' } } },
      { story: 'The end.', effects: { end: true } },
    ],
  };
  return world;
}

const createEngine = (world = prologueWorld()) => startEngine(world);

test('a new save starts inside the prologue with its written opening committed', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(save.currentAreaId, 'prologue');
  assert.deepEqual(save.visitedAreas, ['chaos', 'prologue']);
  assert.equal(save.adventure?.prologueStep, 0);
  assert.equal(save.adventure?.phase, 'active');
  assert.equal(save.adventure?.turnCount, 1);
  assert.equal(save.adventure?.returnTownAreaId, 'chaos');
  assert.deepEqual(save.adventure?.choices, opening.choices);
  assert.equal(save.adventure?.gmThreadId, null);
  assert.equal(save.resumeCheckpoint.stateNode, 'adventure.await_choice');
  assert.equal(save.narrative.adventureProgress.prologue?.lastNarrative, opening.narrative);
  assert.equal(save.narrative.adventureProgress.prologue?.timesEntered, 1);
  assert.equal(save.inventory.find((item) => item.itemId === 'return-scroll')?.quantity, 10);
});

test('a finished prologue settles in the regular town, never in its origin', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const intoOrigin = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'chaos' } });
  assert.equal(intoOrigin.success, false);
  assert.match(intoOrigin.message, /not an adjacent unlocked town/);
  const completed = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed', flagsSet: ['fallen'] } });
  assert.equal(completed.success, true);
  assert.equal(save.currentAreaId, 'plaza');
  assert.equal(save.adventure, null);
  assert.equal(save.flags.fallen, true);
  assert.equal(save.narrative.adventureProgress.prologue?.completed, true);
});

test('Return Scrolls and deaths land in the origin, which only restarts the prologue', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(resolveTurn(engine).success, true);
  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.equal(save.currentAreaId, 'chaos');
  assert.equal(save.adventure, null);
  assert.match(engine.dispatch('explore.show').message, /prologue: Start adventure/);

  assert.equal(engine.dispatch('explore.enter prologue').success, true);
  assert.equal(save.pendingAdventureOriginAreaId, 'chaos');
  assert.equal(engine.startAdventure('prologue', 'gm:restart').success, true);
  assert.equal(save.adventure?.prologueStep, 0);
  assert.equal(save.adventure?.phase, 'active');
  assert.equal(save.adventure?.gmThreadId, 'gm:restart');
  assert.deepEqual(save.adventure?.choices, opening.choices);
  assert.equal(save.narrative.adventureProgress.prologue?.timesEntered, 2);

  const died = resolveTurn(engine, { choices: [], adventureEnd: { reason: 'death' } });
  assert.equal(died.success, true);
  assert.equal(save.currentAreaId, 'chaos');
  assert.deepEqual(save.inventory, []);
});

test('every committed turn is one step, in the order of the world, and unlocks its memory', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const world = engine.getWorld()!;
  const step = () => currentPrologueStep(runningPrologue(world, save.adventure)!, save);
  const unlocked = () => [adventureMediaUnlocked(world, save.adventure!, 'video'), adventureMediaUnlocked(world, save.adventure!, 'image')];
  assert.deepEqual(step(), { step: 1, of: 5, story: 'A page is cut.', hint: 'Accept it.', effects: { quest, gold: 5 } });
  assert.equal(resolveTurn(engine, { choices: ['Only one'] }).success, false);
  assert.equal(step().step, 1, 'a refused commit is no step');
  const walked = [];
  for (let turn = 0; turn < 4; turn += 1) {
    assert.equal(resolveTurn(engine).success, true);
    walked.push([step().step, ...unlocked()]);
  }
  assert.deepEqual(walked, [[2, false, false], [3, true, false], [4, true, false], [5, true, true]]);
});

test('a prologue published again with fewer steps still reaches its end, and one that is gone becomes an ordinary adventure', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const world = engine.getWorld()!;
  save.adventure!.prologueStep = 4;
  world.world.prologue!.steps.splice(1, 3);
  assert.deepEqual(currentPrologueStep(runningPrologue(world, save.adventure)!, save), { step: 2, of: 2, story: 'The end.', effects: { end: true } });
  delete world.world.prologue;
  assert.equal(runningPrologue(world, save.adventure), null);
});

test('regular adventures have no steps, and their memories are never locked', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  const world = engine.getWorld()!;
  resolveTurn(engine, { choices: [], adventureEnd: { reason: 'completed' } });
  assert.equal(runningPrologue(world, save.adventure), null);
  assert.equal(engine.startAdventure('road').success, true);
  assert.deepEqual([save.adventure?.prologueStep, save.adventure?.phase, save.adventure?.choices], [null, 'opening', []]);
  resolveTurn(engine);
  assert.equal(save.adventure?.prologueStep, null);
  assert.equal(runningPrologue(world, save.adventure), null);
  assert.equal(adventureMediaUnlocked(world, save.adventure!, 'video'), true);
  assert.equal(adventureMediaUnlocked(world, save.adventure!, 'image'), true);
});

test('the origin of the prologue cannot start any other adventure', async () => {
  const world = prologueWorld();
  world.areas[0]!.connectedAreas.push('road');
  world.areas[3]!.connectedAreas.push('chaos');
  const engine = await createEngine(world);
  const save = engine.getSave()!;
  assert.equal(engine.dispatch('adventure.return').success, true);
  const started = engine.startAdventure('road');
  assert.equal(started.success, false);
  assert.match(started.message, /only leads into the prologue/);
  assert.equal(save.adventure, null);
});

test('a misconfigured prologue fails new-save creation instead of starting elsewhere', async () => {
  const world = prologueWorld();
  world.world.prologue!.areaId = 'road';
  await assert.rejects(createEngine(world), /The prologue cannot start/);
});

test('a debug run takes its files from the prologue, then from the cover, and says when there is none', () => {
  const world = prologueWorld();
  const files = () => ([['image', true], ['image', false], ['video', false]] as const).map(([kind, illustrated]) => {
    try { return debugAsset(world, kind, illustrated); } catch (error) { return (error as Error).message; }
  });
  world.world.coverImage = '/cover.webp';
  assert.deepEqual(files(), ['/cover.webp', '/picture.svg', '/film.mp4']);
  world.world.prologue!.pictures = [{ image: '/first.svg', text: '' }];
  assert.equal(files()[0], '/first.svg');
  world.world.prologue!.steps[2]!.effects = { picture: '/door.svg' };
  assert.equal(files()[0], '/door.svg');
  delete world.world.prologue;
  const [picture, memory, video] = files();
  assert.deepEqual([picture, memory], ['/cover.webp', '/cover.webp']);
  assert.match(video!, /no prepared video/);
  delete world.world.coverImage;
  assert.match(files()[0]!, /no prepared picture/);
});
