import assert from 'node:assert/strict';
import test from 'node:test';

import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { initializeCanonicalGame } from '../../worker/game-runtime.ts';
import { runOperationStage } from '../../worker/operation-store.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import {
  allowAdmin, anthromyth, CHECK, commit, createEnv, createSave, MemoryKV, openAdventure, PASSAGE, player, refusal, replaceSave,
  start, state, tool, UID, WOLF,
} from '../helpers/engine-env.ts';
import { promptValues } from '../helpers/prompt-fixture.ts';

test('a player creates, reads and deletes one save, and deleting it removes everything about the player', async () => {
  const env = createEnv();
  const empty = { status: 200, body: { initialized: false, record: null } };
  assert.deepEqual(await player(env, 'GET', 'save'), empty);
  assert.deepEqual(await player(env, 'POST', 'save', { worldId: 'anthromyth', language: 'en' }), { status: 400, body: { error: 'invalid_name' } });
  const { body: created } = await player(env, 'POST', 'save', { name: '  Mira  ', worldId: 'anthromyth', language: 'en' }, 'create');
  assert.equal(created.initialized, true);
  assert.deepEqual(created.record.profile, { isInitialized: true, name: 'Mira', profession: '', gender: '', other: '' });
  assert.deepEqual([created.record.game.characterStats.levelProgress, created.record.game.questStatuses], [0, {}]);
  assert.deepEqual((await player(env, 'GET', 'save')).body.record, created.record);

  await start(env);
  await commit(env, 'opening');
  await tool(env, 'anify_memory_remember', { operation_id: 'tea', character: 'Lynn', memory: 'Mira likes quiet tea.' });
  await tool(env, 'roll_check', { operation_id: 'pending', ...CHECK });
  const stub = env.USER_STATE.getByName(UID);
  const receipts = () => Promise.all([['create', 'save'], ['tea', 'memory-remember-Lynn'], ['pending', 'roll-check']].map(([id, stage]) => stub.getReceiptJson(id!, stage!)));
  assert.ok((await receipts()).slice(1).every(Boolean));
  assert.deepEqual(await player(env, 'DELETE', 'save', undefined, ''), { status: 400, body: { error: 'invalid_idempotency_key' } });
  assert.deepEqual(await player(env, 'DELETE', 'save'), empty);
  const { save, pending } = await state(env);
  assert.deepEqual([save, pending, await receipts()], [null, null, [null, null, null]]);
  assert.deepEqual((await tool(env, 'anify_memory_search', { character: 'Lynn', query: '' })).memories, []);
});

test('save read failures report unavailability without claiming corruption or deleting the save', async () => {
  const env = createEnv();
  await createSave(env);
  const stub = env.USER_STATE.getByName(UID);
  const read = stub.getSnapshotJson;
  stub.getSnapshotJson = async () => { throw new Error('WebSocket connection failed.'); };
  assert.deepEqual(await player(env, 'GET', 'save'), { status: 503, body: { error: 'save_read_failed' } });
  stub.getSnapshotJson = read;
  assert.equal((await player(env, 'GET', 'save')).body.record.profile.name, 'Mira');
});

test('player mutations refuse malformed requests, a missing key and a missing save', async () => {
  const env = createEnv();
  for (const [path, body, error] of [
    ['save', '{', 'invalid_json_body'], ['action', '{', 'invalid_json_body'], ['action', {}, 'missing_command'],
    ['world', '{', 'invalid_json_body'], ['world', {}, 'missing_world_id'],
  ] as const) assert.deepEqual(await player(env, 'POST', path, body), { status: 400, body: { error } }, path);
  const loadWorld = { worldId: 'anthromyth', language: 'en' };
  for (const [path, body] of [['action', { command: 'inventory.show' }], ['world', loadWorld]] as const) {
    assert.deepEqual(await player(env, 'POST', path, body, ''), { status: 400, body: { error: 'invalid_idempotency_key' } });
    const refused = await player(env, 'POST', path, body);
    assert.deepEqual([refused.status, refused.body.data.errorCode], [409, 'E_SAVE_NOT_INITIALIZED']);
  }
  assert.match((await refusal(env, 'anify_start_adventure', { operation_id: 'no-save', session_intent: 'new' })).message, /Canonical save is not initialized/);
  await createSave(env);
  const { status, body } = await player(env, 'POST', 'world', loadWorld);
  assert.deepEqual([status, body.success, body.data.worldLoaded, body.data.save.language], [200, true, 'anthromyth', 'en']);
});

test('no command moves a player directly', async () => {
  const env = createEnv();
  await createSave(env);
  const before = await state(env);
  for (const command of ['map.travel aurora-crystal-healer', `state.set-area ${PASSAGE}`, `adventure.enter ${PASSAGE}`]) {
    assert.match((await refusal(env, 'anify_game_action', { operation_id: crypto.randomUUID(), command })).message, /not available to players/);
  }
  assert.deepEqual((await state(env)).save, before.save);
});

test('concurrent mutations retry their compare-and-swap without losing data, and a repeated one is stored once', async () => {
  const env = createEnv();
  const remember = (operation_id: string, memory: string) => tool(env, 'anify_memory_remember', { operation_id, character: 'Lynn', memory, source: 'test' });
  const [first] = await Promise.all([remember('a', 'Mira prefers the eastern trail.'), remember('b', 'Mira carries a silver compass.')]);
  assert.equal(first.stored, true);
  assert.deepEqual(await remember('a', 'Mira prefers the eastern trail.'), first);
  await assert.rejects(remember('a', 'Something else.'), /different arguments/);
  const search = async (query: string) => (await tool(env, 'anify_memory_search', { character: 'Lynn', query })).memories.map(({ memory }: { memory: string }) => memory).sort();
  assert.deepEqual(await search(''), ['Mira carries a silver compass.', 'Mira prefers the eastern trail.']);
  assert.ok((await search('silver compass')).includes('Mira carries a silver compass.'));
});

// Exercise both real transports; only KV/DO persistence uses the existing in-memory fixture.
test('HTTP and MCP agree on post-acceptance kills, reward replay and origin return', async (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const seeded = createEnv();
  await openAdventure(seeded);
  await tool(seeded, 'roll_check', { ...CHECK, operation_id: 'battle' });
  const initial = structuredClone((await commit(seeded, 'battle', { choices: [], battle: { enemyId: WOLF } })).save);
  Object.assign(initial.game.player, { gold: 500, exp: 0 });
  initial.game.inventory = [{ itemId: 'return-scroll', quantity: 1 }];
  initial.game.battleState.enemies[0].hp = 1;
  initial.game.pendingQuestOffers = [{
    id: 'hunt', name: 'Two new wolves', description: 'Only kills after acceptance count.',
    completionConditions: [{ type: 'enemy_defeated', target: WOLF, count: 2 }], rewards: [{ type: 'gold', amount: 17 }, { type: 'exp', amount: 11 }],
  }];
  const battle = structuredClone(initial.game.battleState);
  // Everything but the times at which each run did the same thing.
  const comparable = ({ game: { quests, dynamicQuests, player: stats, inventory, equippedItems, flags, currentAreaId, battleState, pendingQuestOffers, adventure } }: any) => ({
    quests, stats, inventory, equippedItems, flags, currentAreaId, battleState, pendingQuestOffers,
    dynamicQuests: { ...dynamicQuests, quests: dynamicQuests.quests.map(({ createdAt: _created, completedAt: _completed, ...quest }: any) => quest) },
    adventure: adventure && [adventure.areaId, adventure.returnTownAreaId, adventure.phase, adventure.turnCount],
  });
  const play = async (execute: (env: Env, command: string, operation: string) => Promise<unknown>) => {
    const env = createEnv();
    allowAdmin(env);
    const replace = async (record: unknown) => assert.equal((await replaceSave(env, record)).status, 200);
    const load = async () => (await tool(env, 'anify_save_get')).save;
    const seen: unknown[] = [];
    await replace(initial);
    await execute(env, `battle.attack ${WOLF}`, 'before-acceptance');
    await execute(env, 'quest.offer-accept hunt', 'accept');
    let record = await load();
    assert.deepEqual(record.game.dynamicQuests.activeQuestIds, ['hunt']);
    seen.push(comparable(record));
    for (const kill of [1, 2]) {
      record.game.battleState = structuredClone(battle);
      await replace(record);
      const receipt = await execute(env, `battle.attack ${WOLF}`, `kill-${kill}`);
      record = await load();
      const { dynamicQuests, player: { gold, exp } } = record.game;
      assert.deepEqual([dynamicQuests.enemyDefeats.hunt[WOLF], dynamicQuests.completedQuestIds], [kill, kill === 2 ? ['hunt'] : []]);
      assert.deepEqual([gold, exp], [500 + (kill + 1) * 2 + (kill === 2 ? 17 : 0), (kill + 1) * 5 + (kill === 2 ? 11 : 0)]);
      assert.deepEqual(await execute(env, `battle.attack ${WOLF}`, `kill-${kill}`), receipt);
      assert.deepEqual(await load(), record, 'a retry must not change any canonical field');
      seen.push(comparable(record));
    }
    await execute(env, 'adventure.return', 'return-origin');
    const { game } = await load();
    assert.deepEqual([game.currentAreaId, game.adventure, game.battleState, game.inventory], ['town-market-bakery', null, null, []]);
    return [...seen, comparable({ game })];
  };
  const overHttp = await play(async (env, command, operation) => {
    const { status, body } = await player(env, 'POST', 'action', { command }, operation);
    assert.equal(status, 200);
    return body;
  });
  assert.deepEqual(overHttp, await play((env, command, operation_id) => tool(env, 'anify_game_action', { operation_id, command })));
});

test('a reality save created in another world before the restriction stays playable and is never moved', async () => {
  const worldData = new MemoryKV({ ...promptValues, ...Object.fromEntries(['anthromyth', 'legacy-world', 'world-one'].map((id) => publishedWorld(companionWorld(id)))) });
  const env = createEnv({ worldData });
  const legacy = await initializeCanonicalGame({ provider: new KvDataProvider(env.WORLD_DATA), uid: UID, worldId: 'legacy-world', language: 'en',
    profile: { name: 'Old', profession: '', gender: '', other: '' } });
  await runOperationStage({ namespace: env.USER_STATE, uid: UID, operationId: 'legacy', stage: 'test', arguments: {}, execute: async (context) => { context.save = legacy; return {}; } });
  const post = (path: string, body: unknown) => player(env, 'POST', path, body);
  const stored = async () => (await state(env)).save;

  assert.equal((await player(env, 'GET', 'save')).body.record.game.worldId, 'legacy-world');
  assert.deepEqual(await post('save', { name: 'New', worldId: 'anthromyth' }), { status: 409, body: { error: 'save_already_initialized' } });
  assert.deepEqual(await post('world', { worldId: 'anthromyth', language: 'en' }), { status: 409, body: { error: 'world_switch_requires_enter' } });
  await assert.rejects(tool(env, 'anify_save_initialize', { operation_id: 'force', name: 'X', profession: 'X', gender: 'X', world_id: 'legacy-world', force: true }), /Reality exists only/);
  assert.deepEqual(await stored(), JSON.parse(JSON.stringify(legacy)));

  assert.equal((await post('world', { worldId: 'legacy-world', language: 'en' })).status, 200);
  assert.equal((await post('action', { command: 'inventory.drop potion 1' })).status, 200);
  const played = await stored();
  assert.equal(played!.game.inventory[0]!.quantity, 4);
  const { companion } = (await post('companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'world-one', companionId: companion.id };
  assert.equal((await post('adventure/enter', { ...slot, language: 'en' })).status, 200);
  assert.equal((await post('adventure/leave', slot)).status, 200);
  assert.deepEqual(await stored(), played);
});

test('a world storage failure inside an adventure is an error, not a closed world, and writes nothing', async () => {
  const worldData = new MemoryKV({ ...promptValues, ...Object.fromEntries(['anthromyth', 'world-one'].map((id) => publishedWorld(companionWorld(id)))) });
  const read = worldData.get.bind(worldData);
  let failing = false;
  worldData.get = async (key) => {
    if (failing && key.startsWith('worlds:')) throw new Error('KV GET failed: 503 Service Unavailable');
    return read(key);
  };
  const env = createEnv({ worldData });
  const post = (path: string, body: unknown) => player(env, 'POST', path, body);
  assert.equal((await post('save', { name: 'Mira', language: 'en' })).status, 200);
  const { companion } = (await post('companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'world-one', companionId: companion.id };
  assert.equal((await post('adventure/enter', { ...slot, language: 'en' })).status, 200);
  await start(env, { area_id: 'wilds' });
  await commit(env, 'opening');
  await tool(env, 'roll_check', CHECK);
  const before = await state(env);
  const action = { command: 'inventory.drop potion 1', active: slot };

  failing = true;
  assert.deepEqual(await post('action', action), { status: 500, body: { error: 'internal_error' } });
  assert.deepEqual(await post('adventure/leave', slot), { status: 500, body: { error: 'internal_error' } });
  assert.deepEqual(await state(env), before);
  failing = false;
  assert.deepEqual(await post('adventure/leave', slot), { status: 409, body: { error: 'pending_turn' } });

  delete worldData.values['worlds:world-one:published'];
  assert.deepEqual(await post('action', action), { status: 404, body: { error: 'world_not_available' } });
  assert.deepEqual(await state(env), before, 'neither the save, the pending turn nor the version changes');
  assert.deepEqual(await post('adventure/leave', slot), { status: 200, body: { active: null } });
});

test('a world that is closed takes no new save, and a forced restart keeps the old one', async () => {
  const world = anthromyth();
  world.world.available = false;
  const closed = createEnv({ world });
  assert.deepEqual(await player(closed, 'POST', 'save', { name: 'Mira' }), { status: 404, body: { error: 'world_not_available' } });
  assert.equal((await state(closed)).save, null);

  const env = createEnv();
  await openAdventure(env);
  const before = await state(env);
  env.WORLD_DATA = closed.WORLD_DATA;
  const restart = { operation_id: 'restart', name: 'New', profession: 'Ranger', gender: 'Female', force: true };
  assert.match((await refusal(env, 'anify_save_initialize', restart)).message, /World is not available/);
  assert.deepEqual(await state(env), before);
});
