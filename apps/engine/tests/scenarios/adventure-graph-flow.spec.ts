import assert from 'node:assert/strict';
import test from 'node:test';

import { area, consumable, createEngine as startEngine, gameWorld, resolveTurn } from '../helpers/game-engine.ts';

const createEngine = () => startEngine(gameWorld({
  starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 10 }] },
  areas: [area('town-a', 'town', ['road']), area('road', 'adventure', ['town-a', 'town-b']), area('town-b', 'town', ['road'])],
  items: [consumable('return-scroll')],
}));

test('entering an adventure area waits for the GM, whose session then starts there and returns to the town', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.match(engine.startAdventure('road', 'invalid thread').message, /must not contain whitespace/);
  assert.equal(save.adventure, null);

  assert.equal(engine.dispatch('explore.enter road').success, true);
  assert.deepEqual([save.currentAreaId, save.pendingAdventureOriginAreaId, save.adventure, save.resumeCheckpoint.stateNode], ['road', 'town-a', null, 'adventure.ready']);
  assert.equal(engine.startAdventure('road', 'gm-thread-1').success, true);
  assert.deepEqual([save.currentAreaId, save.pendingAdventureOriginAreaId, save.adventure!.areaId, save.adventure!.gmThreadId], ['road', null, 'road', 'gm-thread-1']);
  assert.equal(save.flags['arrived-road'], true);
  assert.match(engine.dispatch('adventure.show').message, /=== Adventure: road ===[\s\S]*State: opening[\s\S]*Turns: 0/);

  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.equal(save.currentAreaId, 'town-a');
  assert.equal(engine.dispatch('adventure.show').success, false);
});

test('an area that is not next to the town cannot be entered and changes nothing', async () => {
  const engine = await createEngine();
  const before = structuredClone(engine.getSave());
  assert.equal(engine.dispatch('explore.enter crystal-ridge').success, false);
  assert.match(engine.startAdventure('crystal-ridge').message, /unavailable/);
  assert.deepEqual(engine.getSave(), before);
});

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

test('a GM turn replaces the choices, which adventure.show lists without the narrative', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('road').success, true);
  const narrative = 'A scout points toward the far gate.';
  const choices = ['Follow the scout', 'Inspect the road', 'Wait'];
  assert.equal(resolveTurn(engine, { narrative, choices }).success, true);
  assert.deepEqual([save.adventure!.phase, save.adventure!.turnCount, save.adventure!.choices], ['active', 1, choices]);
  assert.equal(save.narrative.transcript.at(-1)?.text, narrative);
  const { message } = engine.dispatch('adventure.show');
  assert.match(message, /State: active[\s\S]*1\. Follow the scout/);
  assert.equal(message.includes(narrative), false);
});

test('a bridge adventure requires the GM to choose one adjacent destination town', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('road').success, true);
  const end = (destination: object) => resolveTurn(engine, { choices: [], gold: 7, adventureEnd: { reason: 'completed', ...destination } });
  assert.match(end({}).message, /require destinationAreaId/);
  assert.equal(save.currentAreaId, 'road');
  assert.equal(end({ destinationAreaId: 'town-b' }).success, true);
  assert.deepEqual([save.currentAreaId, save.adventure, save.player.gold], ['town-b', null, 507]);
});

test('Return Scroll uses one scroll and leads to the origin town, never the far one', async () => {
  const engine = await createEngine();
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('road').success, true);
  assert.equal(engine.dispatch('adventure.return').success, true);
  assert.deepEqual([save.currentAreaId, save.adventure, save.resumeCheckpoint.stateNode], ['town-a', null, 'town']);
  assert.equal(save.inventory.find((item) => item.itemId === 'return-scroll')?.quantity, 9);
});

test('a player enters only an area next to the current town, and no second one while the GM has not started, so nobody is stranded', async () => {
  const engine = await startEngine(gameWorld({ areas: [
    area('town', 'town', ['road']), area('road', 'adventure', ['town', 'cave']), area('cave', 'adventure', ['road', 'far']), area('far', 'town', ['cave']),
  ] }));
  const refused = (command: string, message: RegExp) => {
    const before = structuredClone(engine.getSave());
    assert.match(engine.dispatch(command).message, message);
    assert.deepEqual(engine.getSave(), before);
  };
  refused('explore.enter cave', /not adjacent/);
  assert.equal(engine.dispatch('explore.enter road').success, true);
  refused('explore.enter cave', /only be entered from the current town/);
  assert.equal(engine.startAdventure('road').success, true);
});
