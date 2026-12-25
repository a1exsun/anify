import assert from 'node:assert/strict';
import test from 'node:test';

import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { adventureMediaStatus, generateAdventureMedia } from '../../worker/adventure-media.ts';
import { ENGINE_MCP_CONTRACT_VERSION } from '../../worker/contract.ts';
import { initializeCanonicalGame } from '../../worker/game-runtime.ts';
import { runOperationStage } from '../../worker/operation-store.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import {
  ADMIN_TOKEN, allowAdmin, anthromyth, CHECK, commit, createEnv, createSave, MemoryKV, memoryR2, openAdventure, PASSAGE, player,
  refusal, refuseCommit, replaceSave, resume, saveEditor, scene, send, start, state, TOKEN, tool, UID, WOLF,
} from '../helpers/engine-env.ts';
import { promptDocuments, promptValues } from '../helpers/prompt-fixture.ts';

// --- engine-mcp

test('health exposes the exact MCP contract version used by deployment smoke tests', async () => {
  const response = await send(createEnv(), '/health', { token: null });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'anify-engine-mcp', contract_version: ENGINE_MCP_CONTRACT_VERSION });
});

test('Engine MCP accepts only a Firebase bearer', async () => {
  const response = await send(createEnv(), '/mcp', { token: null });
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate') ?? '', /Bearer realm="Anify Engine MCP"/);
  const { authenticated, uid } = await tool(createEnv(), 'anify_auth_status');
  assert.deepEqual([authenticated, uid], [true, UID]);
});

test('the tool list offers every tool the prompts name, and never the fields Engine owns', async () => {
  const response = await send(createEnv(), '/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  const tools = (await response.json() as any).result.tools as Array<{ name: string; inputSchema: any }>;
  const names = tools.map(({ name }) => name);
  const named = new Set(JSON.stringify(promptDocuments).match(/\b(?:anify_[a-z_]+|roll_check)\b/gu));
  assert.ok(named.size > 10);
  assert.deepEqual([...named].filter((name) => !names.includes(name)), []);
  const schema = (name: string) => tools.find((entry) => entry.name === name)!.inputSchema;
  assert.deepEqual(schema('roll_check').required, ['adventure_session_id', 'revision', 'dc', 'action', 'ability', 'stakes']);
  const { resolution } = schema('anify_apply_gm_resolution').properties;
  assert.equal(resolution.additionalProperties, false);
  for (const field of ['revision', 'ruleDelta']) assert.equal(field in resolution.properties, false, field);
});

test('the public R2 gateway serves whole files and byte ranges by their exact name', async () => {
  const video = 'intro/gen-1.mp4';
  const env = createEnv({ files: memoryR2(video, 'gs/hall with space.png', 'gs/场景.png', 'gs/literal%20name.png') });
  for (const [range, contentRange, text] of [['bytes=0-4', 'bytes 0-4/15', 'intro'], ['bytes=6-', 'bytes 6-14/15', 'gen-1.mp4'], ['bytes=-3', 'bytes 12-14/15', 'mp4']] as const) {
    const response = await send(env, `/r2/${video}`, { headers: { range } });
    assert.deepEqual([response.status, response.headers.get('content-range'), await response.text()], [206, contentRange, text]);
  }
  const full = await send(env, `/r2/${video}`, { token: null });
  assert.deepEqual([full.status, full.headers.get('accept-ranges'), full.headers.get('content-range'), full.headers.get('content-type'), await full.text()],
    [200, 'bytes', null, 'application/octet-stream', video]);
  for (const name of ['hall with space.png', '场景.png', 'literal%20name.png']) {
    assert.equal(await (await send(env, `/r2/gs/${encodeURIComponent(name)}`)).text(), `gs/${name}`);
  }
  assert.equal((await send(env, '/r2/gs/%E0%A4%A.png')).status, 400);
});

test('the world routes list, describe and refuse worlds by their publication', async () => {
  const env = createEnv();
  const get = async (path: string, from = env) => {
    const response = await send(from, `/api/v1/worlds${path}`, { token: null });
    return { status: response.status, body: await response.json() as any };
  };
  assert.deepEqual((await get('?language=en')).body.map(({ id }: { id: string }) => id), ['anthromyth']);
  assert.equal((await get('/anthromyth?language=en')).body.id, 'anthromyth');
  const { body } = await get('/anthromyth/metadata?language=en');
  assert.deepEqual([body.world.id, body.defaultAreaId, body.characterAffection.lynn_tale], ['anthromyth', 'town-market-bakery', { level: 6, progress: 0 }]);
  assert.equal(body.characters[0].codexPluginId, 'anify-lynn');
  for (const path of ['/missing', '/missing/metadata']) assert.deepEqual(await get(path), { status: 404, body: { error: 'World not found' } });
  assert.deepEqual(await get('', createEnv({ worldData: new MemoryKV(promptValues) })), { status: 200, body: [] });
});

test('anify_get_context finds items and equipment by name and otherwise leaves the catalog out', async () => {
  const env = createEnv();
  const matches = async (args: object) => (await tool(env, 'anify_get_context', { ...args })).catalog_matches;
  assert.deepEqual(await matches({ catalog_query: 'healing potion' }), [
    { id: 'healing-potion', name: 'Healing Potion', description: 'Restores health.', rarity: 'common', type: 'consumable', kind: 'item' }]);
  assert.deepEqual(await matches({ catalog_query: 'iron sword' }), [
    { id: 'iron-sword', name: 'Iron Sword', description: 'A reliable iron blade.', type: 'weapon', rarity: 'common', kind: 'equipment' }]);
  assert.deepEqual(await matches({}), []);
});

test('MCP traces are written only on request, without a private companion but with ordinary prompts', async (t) => {
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => { lines.push(line); });
  const env = createEnv();
  await openAdventure(env);
  assert.deepEqual(lines, []);
  Object.assign(env, { ANIFY_ENABLE_MCP_TRACE: '1' });
  const image = async () => tool(env, 'anify_generate_adventure_image', {
    adventure_session_id: (await state(env)).save!.game.adventure!.sessionId, summary: 'Pier', prompt: 'Two figures on a pier.' });
  await image();
  assert.equal(JSON.parse(lines.at(-1)!).anify_mcp_trace.tool, 'anify_generate_adventure_image');
  assert.match(lines.at(-1)!, /Two figures on a pier\./);
  await runOperationStage({ namespace: env.USER_STATE, uid: UID, operationId: 'companion', stage: 'test', arguments: {}, execute: async (context) => {
    context.save!.game.companion = { id: 'companion-1', name: 'Hidden Mo', description: 'Private fox.' };
    return {};
  } });
  assert.match((await image()).prompt, /Hidden Mo, the player's companion: Private fox\./);
  await tool(env, 'anify_save_get');
  assert.match(lines.at(-2)!, /Two figures on a pier\./);
  assert.doesNotMatch(lines.join('\n'), /Hidden Mo|Private fox/);
});

test('a failed tool call logs one diagnostic without its arguments', async (t) => {
  const lines: string[] = [];
  t.mock.method(console, 'error', (line: string) => { lines.push(line); });
  await refusal(createEnv(), 'roll_check', { operation_id: 'logged-failure', action: 'Expose sk-super-secret-provider-key', dc: 41 }, 'trusted-shell-operation');
  assert.equal(lines.length, 1);
  const { code, tool: name, operationId } = JSON.parse(lines[0]!);
  assert.deepEqual([code, name, operationId], ['ANIFY_MCP_CALL_FAILED', 'roll_check', 'trusted-shell-operation']);
  assert.doesNotMatch(lines[0]!, /super-secret|Expose/u);
});

// --- player-saves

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

// --- admin

test('admin access fails closed before reading or changing any save', async () => {
  const env = createEnv();
  const save = await openAdventure(env);
  const before = await state(env);
  const read = async (token: string | null = ADMIN_TOKEN) => (await send(env, saveEditor(), { token, headers: { 'x-admin': 'true' } })).status;
  assert.deepEqual([await read(null), await read(TOKEN), await read()], [401, 403, 503]);
  allowAdmin(env, async () => new Response(null, { status: 403 }));
  assert.deepEqual([await read(), (await replaceSave(env, save)).status], [403, 403]);
  allowAdmin(env, async () => { throw new Error('unavailable'); });
  assert.equal(await read(), 503);
  assert.deepEqual(await state(env), before);
  allowAdmin(env);
  assert.equal(await read(), 200);
  env.ENVIRONMENT = 'production';
  assert.equal(await read(), 404);
});

test('admin replacements target a designated player, replay safely and reject stale edits and revoked access', async (t) => {
  const env = createEnv();
  const original = await openAdventure(env);
  const uid = 'test-player-2';
  let allowed = true;
  allowAdmin(env, async (input) => {
    const { searchParams } = new URL(input);
    assert.deepEqual([searchParams.get('actorUid'), searchParams.get('playerUid')], [UID, uid]);
    return new Response(null, { status: allowed ? 204 : 403 });
  });
  const read = () => send(env, saveEditor(uid), { token: ADMIN_TOKEN });
  assert.deepEqual(await (await read()).json(), { initialized: false, record: null, version: 0 });
  const record = structuredClone(original);
  record.uid = record.game.userId = uid;
  record.game.player.gold = 432;
  const put = (key: string, value: unknown = record, expectedVersion = 0) => replaceSave(env, value, { uid, key, expectedVersion });
  assert.equal((await put('')).status, 400);
  assert.equal((await put('bad-version', record, -1)).status, 400);
  assert.deepEqual(await put('bad-owner', { ...record, uid: 'another' }), { status: 400, body: { error: 'save_owner_mismatch' } });
  const first = await put('admin-edit');
  assert.equal(first.status, 200);
  assert.deepEqual(await put('admin-edit'), first);
  assert.equal((await put('stale-edit')).status, 409);
  assert.deepEqual((await state(env)).save, original);
  // The editor sends back the values that Engine derives; they are answered again but never stored.
  assert.equal(typeof first.body.record.game.characterStats.attack, 'number');
  assert.equal((await put('derived', first.body.record, 1)).status, 200);
  const { game } = (await state(env, uid)).save!;
  assert.equal(game.player.gold, 432);
  for (const derived of ['characterStats', 'questStatuses', 'mediaUnlocked']) assert.equal(derived in game, false, derived);

  // Another writer wins between the admin's version check and its CAS commit.
  const stub = env.USER_STATE.getByName(uid);
  const write = stub.commitStageJson;
  t.mock.method(stub, 'commitStageJson', async (input: string) => {
    const { version, save } = await state(env, uid);
    save!.game.player.gold = 99;
    await write(JSON.stringify({ expected_version: version, operation_id: 'gameplay', stage: 'game-action', input_json: '{}', result_json: '{}',
      save_json: JSON.stringify(save), pending_json: null, memory_updates: [] }));
    return write(input);
  }, { times: 1 });
  assert.equal((await put('racing-edit', record, 2)).status, 409);
  assert.equal((await state(env, uid)).save?.game.player.gold, 99);
  allowed = false;
  assert.deepEqual([(await put('admin-edit')).status, (await read()).status], [403, 403]);
});

test('an admin edit during a turn clears its pending check, and neither its commit nor its cached state is accepted', async () => {
  const env = createEnv();
  const cached = await openAdventure(env);
  const args = { ...CHECK, adventure_session_id: cached.game.adventure!.sessionId, revision: cached.game.resumeCheckpoint.revision };
  const { operation_id } = await tool(env, 'roll_check', args);
  allowAdmin(env);
  const edited = structuredClone(cached);
  edited.game.resumeCheckpoint.revision += 1;
  edited.game.player.gold = 321;
  assert.equal((await replaceSave(env, edited)).status, 200);
  const replaced = await state(env);
  assert.equal(replaced.pending, null);
  await refuseCommit(env, operation_id);
  assert.equal((await tool(env, 'roll_check', args)).status, 'state_changed');
  assert.deepEqual(await state(env), replaced);
});

test('an admin edit of an active companion adventure cannot change whose adventure it is or reach reality', async () => {
  const env = createEnv();
  const reality = await openAdventure(env);
  allowAdmin(env);
  const { companion } = (await player(env, 'POST', 'companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'anthromyth', companionId: companion.id };
  assert.equal((await player(env, 'POST', 'adventure/enter', { ...slot, language: 'en' })).status, 200);
  const before = await state(env);
  for (const record of [reality, { ...before.save, game: { ...before.save!.game, companion: { ...companion, description: 'Forged.' } } }]) {
    assert.deepEqual(await replaceSave(env, record), { status: 409, body: { error: 'save_slot_mismatch' } });
  }
  // A stale page is refused before anything is recorded: not even the account version or a receipt changes.
  assert.equal((await player(env, 'POST', 'action', { command: 'inventory.drop return-scroll 1' }, 'stale-page')).status, 409);
  assert.deepEqual(await state(env), before);
  assert.equal(await env.USER_STATE.getByName(UID).getReceiptJson('stale-page', 'browser-game-action'), null);

  const edited = structuredClone(before.save!);
  edited.game.player.gold = 77;
  assert.equal((await replaceSave(env, edited)).status, 200);
  assert.equal((await state(env)).save!.game.player.gold, 77);
  assert.equal((await player(env, 'POST', 'adventure/leave', slot)).status, 200);
  assert.deepEqual((await state(env)).save, reality);
});

test('prompt edits stay drafts until one atomic publication, for admins with the current revision only', async () => {
  const env = createEnv();
  const request = async (path: string, method = 'GET', body?: unknown, token = ADMIN_TOKEN) => {
    const response = await send(env, `/api/v1/prompts/${path}`, { method, body, token });
    return { status: response.status, body: await response.json() as any };
  };
  const save = async (expectedRevision: number, documents: unknown) => (await request('admin/state', 'PUT', { expectedRevision, documents })).status;
  const publish = async (expectedRevision: number) => (await request('admin/publish', 'POST', { expectedRevision })).status;
  const host = (documents: typeof promptDocuments) => documents.find(({ id }) => id === 'host.base')!;
  assert.equal((await request('admin/state', 'GET', undefined, TOKEN)).status, 403);
  assert.equal((await request('admin/state', 'GET', undefined, 'invalid')).status, 401);
  const { body: draft } = await request('admin/state');
  assert.equal(draft.revision, 1);
  host(draft.documents).content = 'Updated host instructions.';
  draft.documents.push({ id: 'gm.test', title: 'Test prompt', category: 'gm', content: 'Test', filePath: null, variables: [] });
  assert.deepEqual([await save(1, draft.documents), await save(1, draft.documents)], [200, 409]);
  assert.equal((await request('latest', 'GET', undefined, TOKEN)).body.revision, 1, 'saving a draft cannot change runtime prompts');
  assert.deepEqual([await publish(1), await publish(2)], [409, 200]);
  const { body: latest } = await request('latest', 'GET', undefined, TOKEN);
  assert.deepEqual([latest.revision, host(latest.documents).content], [2, 'Updated host instructions.']);
  const read = await tool(env, 'anify_prompt_get', { ids: ['gm-adventure', 'host.base'] });
  assert.deepEqual([read.revision, host(read.documents).content], [2, 'Updated host instructions.']);
  assert.notEqual(host((await request('admin/history/1')).body.documents).content, 'Updated host instructions.');
  assert.deepEqual([(await request('admin/history')).status, (await request('admin/history/999')).status], [200, 404]);

  // A malformed draft is not saved, and an incomplete one is not published.
  assert.equal(await save(2, promptDocuments.map((document) => (document.id === 'host.turn' ? { ...document, content: '{{unknown}}' } : document))), 400);
  assert.equal(await save(2, promptDocuments.filter(({ id }) => id !== 'host.base')), 200);
  assert.equal(await publish(3), 400);
  assert.equal((await request('latest', 'GET', undefined, TOKEN)).body.revision, 2);
  assert.deepEqual([await save(3, promptDocuments), await publish(4)], [200, 200]);
  await env.PROMPT_DB!.prepare("UPDATE users SET role = 'member'").run();
  assert.equal(await save(5, promptDocuments), 403);
});

// --- gm-turns

test('a Shell run binds the adventure it starts or resumes to its GM thread, and no other thread takes it over', async () => {
  const env = createEnv();
  await createSave(env);
  await assert.rejects(start(env, { gm_thread_id: 'gm:invented' }, 'start', 'gm:actual'), /does not match/);
  await assert.rejects(start(env, {}, 'start', 'character:wrong'), /Invalid Shell GM thread/);
  const started = await start(env, {}, 'start', 'gm:actual');
  assert.equal(started.adventure.gmThreadId, 'gm:actual');
  assert.deepEqual([started.context.world_id, started.context.language, started.context.active_area.type], ['anthromyth', 'zh', 'adventure']);
  assert.deepEqual(await start(env, {}, 'start', 'gm:actual'), started);
  await assert.rejects(start(env, {}, 'start', 'gm:another'), /different arguments/);

  const unbound = createEnv();
  const { adventure } = (await openAdventure(unbound)).game;
  assert.equal(adventure!.gmThreadId, null);
  const bound = { ...adventure, gmThreadId: 'gm:history' };
  assert.deepEqual((await resume(unbound, 'resume', 'gm:history')).adventure, bound);
  assert.deepEqual((await state(unbound)).save!.game.adventure, bound);
  await assert.rejects(resume(unbound, 'wrong-resume', 'gm:replacement'), /does not match/);
  assert.deepEqual((await resume(unbound)).adventure, bound, 'a native client resumes without a thread');
  await assert.rejects(tool(unbound, 'roll_check', CHECK, 'wrong-turn', 'gm:other'), /does not match/);
  assert.equal((await tool(unbound, 'roll_check', CHECK, 'turn', 'gm:history')).status, 'resolved');
});

test('setup rejections provide the selected canonical area and preserve the save for corrected retry', async () => {
  const env = createEnv();
  await createSave(env);
  await tool(env, 'anify_game_action', { operation_id: 'select-area', command: `explore.enter ${PASSAGE}` });
  const before = await state(env);
  const operation_id = 'setup';
  for (const args of [{ session_intent: 'resume' }, { session_intent: 'new' }, { session_intent: 'new', area_id: 'display name instead of id' }]) {
    const { code, next_step } = await refusal(env, 'anify_start_adventure', { operation_id, ...args });
    assert.equal(code, 'GM_ADVENTURE_REQUIRED');
    assert.deepEqual([next_step.tool, next_step.arguments], ['anify_start_adventure', { operation_id, session_intent: 'new', area_id: PASSAGE }]);
    assert.deepEqual(await state(env), before);
  }
  const { save } = await start(env);
  assert.deepEqual([save.game.adventure.phase, save.game.adventure.returnTownAreaId, save.game.pendingAdventureOriginAreaId], ['opening', 'town-market-bakery', null]);
});

test('an opening only opens: it takes an object, brings no effects, and commits once', async () => {
  const env = createEnv();
  await createSave(env);
  await start(env);
  const before = await state(env);
  const text = await refusal(env, 'anify_apply_gm_resolution', { operation_id: 'opening', resolution: JSON.stringify(scene()) });
  assert.match(text.message, /resolution must be a JSON object/);
  for (const effects of [
    { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } },
    { choices: [], battle: { enemyId: WOLF } },
    { gold: 100 },
  ]) {
    const { code, next_step } = await refuseCommit(env, 'opening', effects);
    assert.deepEqual([code, next_step.tool], ['GM_OPENING_REQUIRED', 'anify_apply_gm_resolution']);
  }
  assert.deepEqual(await state(env), before);
  const { save } = await tool(env, 'anify_apply_gm_resolution', { operation_id: 'opening', resolution: scene(), gm_memory: ['The compass reacts to mist.'] });
  assert.deepEqual([save.game.adventure.phase, save.game.adventure.turnCount, save.gm_memory], ['active', 1, ['The compass reacts to mist.']]);
  assert.deepEqual(save.turn_log.map((entry: any) => [entry.schema_version, entry.turn, entry._validation.valid]), [['anify-turn-entry-v1', 1, true]]);
  assert.equal((await tool(env, 'anify_pending_turn_get')).pending, false);
});

test('roll_check keeps its bounds and rolls twice for advantage', async () => {
  const env = createEnv();
  await openAdventure(env);
  await assert.rejects(tool(env, 'roll_check', { ...CHECK, dc: 41 }), /dc must be between 1 and 40/);
  const roll = await tool(env, 'roll_check', { ...CHECK, advantage: 'advantage', dc: 15, modifier: 2 });
  assert.deepEqual([roll.dc, roll.modifier, roll.advantage, roll.rolls.length], [15, 2, 'advantage', 2]);
  assert.equal(roll.kept_roll, Math.max(...roll.rolls));
  assert.ok(['critical_success', 'success', 'failure', 'critical_failure'].includes(roll.outcome));
});

test('a complete turn commits its check, story, items and flags to the save, and refuses what the GM may not decide', async () => {
  const env = createEnv();
  const opened = await openAdventure(env);
  const check = await tool(env, 'roll_check', { ...CHECK, action: 'Inspect', modifier: 3 });
  assert.equal(check.actionKind, 'investigate');
  assert.ok(check.ruleAdvice);
  const { turn } = await tool(env, 'anify_pending_turn_get');
  assert.deepEqual([turn.kind, turn.action_kind], ['resolution', 'investigate']);
  for (const shown of [check, turn]) assert.equal('resolution' in shown, false, 'the rule result stays inside Engine');
  const before = await state(env);
  for (const [extra, message] of [
    [{ revision: 999, ruleDelta: { player: { gold: 999_999 } } }, /Engine-owned fields: revision, ruleDelta/],
    [{ flags: { 'track-source-identified': true } }, /resolution\.flags must be an array of non-empty strings/],
    [{ items: [{ name: 'Invented Potion', quantity: 1 }] }, /resolution\.items\[0\]\.itemId is required/],
    [{ items: [{ itemId: 'invented-potion', quantity: 1 }] }, /Catalog item "invented-potion" was not found/],
  ] as const) assert.match((await refuseCommit(env, check.operation_id, extra)).message, message);
  assert.deepEqual(await state(env), before);

  const torch = { itemId: 'field-torch', quantity: 1, name: 'Field Torch', description: 'A torch found beside the trail.', icon: '🔥' };
  await commit(env, check.operation_id, { flags: ['track-source-identified'], items: [torch] });
  const { save, pending } = await state(env);
  const entry = save!.turn_log[1] as any;
  assert.deepEqual([save!.turn_log.length, entry.turn, entry._validation.valid, entry.check.action, pending], [2, 2, true, 'Inspect', null]);
  assert.deepEqual([entry.player_action.text, entry.player_action.custom, entry.player_action.choice], ['Inspect', false, 2]);
  assert.equal(save!.game.resumeCheckpoint.revision, opened.game.resumeCheckpoint.revision + 1);
  assert.deepEqual(save!.game.inventory.find(({ itemId }) => itemId === 'field-torch'), { ...torch, kind: 'other' });
  const found = ['success', 'critical_success'].includes(check.outcome);
  assert.equal(save!.game.flags[found ? 'clue-found' : 'investigation-cost'], true, 'Engine applies the rule result itself');
  assert.equal(save!.game.flags['track-source-identified'], true);
  assert.equal(save!.game.storyProgress.campaigns.prologue!.completed, true, 'the flag completes the last task of its campaign');
});

test('a quest offer needs known goals and rewards, is accepted from the browser and pays once completed', async () => {
  const env = createEnv();
  await openAdventure(env);
  const traced = [{ type: 'flag_set', target: 'diversion-traced' }];
  const quest = { id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Trace it.', completionConditions: traced };
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  for (const [change, message] of [
    [{ rewards: { exp: 25 } }, /resolution\.questOffers\[0\]\.rewards must be an array/],
    [{ completionConditions: undefined }, /completionConditions must list at least one condition/],
    [{ id: 'crystal diversion' }, /id must be lowercase-hyphenated/],
    [{ rewards: [{ type: 'item', id: 'invented-amulet', amount: 1 }] }, /reward item "invented-amulet" is not in the world item catalog/],
    [{ completionConditions: [{ type: 'enemy_defeated', target: 'invented-beast' }] }, /unknown enemy "invented-beast"/],
  ] as const) assert.match((await refuseCommit(env, operation_id, { questOffers: [{ ...quest, ...change }] })).message, message);
  assert.deepEqual((await state(env)).save!.game.pendingQuestOffers, []);

  await commit(env, operation_id, { questOffers: [{ ...quest, category: 'side', objectives: [{ id: 'trace', description: 'Trace the handoff mark.' }],
    rewards: [{ type: 'exp', amount: 25 }] }] });
  assert.equal((await player(env, 'POST', 'action', { command: 'quest.offer-accept crystal-diversion' })).body.success, true);
  const accepted = (await state(env)).save!.game;
  assert.deepEqual([accepted.pendingQuestOffers, accepted.dynamicQuests.activeQuestIds], [[], ['crystal-diversion']]);

  const next = await tool(env, 'roll_check', CHECK);
  assert.match((await refuseCommit(env, next.operation_id, { questOffers: [quest] })).message, /"crystal-diversion" is already offered, active, completed/);
  const { game } = (await commit(env, next.operation_id, { flags: ['diversion-traced'] })).save;
  assert.deepEqual([game.dynamicQuests.activeQuestIds, game.dynamicQuests.completedQuestIds], [[], ['crystal-diversion']]);
  assert.equal(game.player.exp, accepted.player.exp + 25);
});

test('continuous native turns use one check and one commit each, and repeats return the first result', async () => {
  const env = createEnv();
  let save = await openAdventure(env);
  for (const action of ['Inspect a marker', 'Inspect another marker']) {
    const args = { ...CHECK, action, adventure_session_id: save.game.adventure!.sessionId, revision: save.game.resumeCheckpoint.revision };
    const check = await tool(env, 'roll_check', args);
    assert.equal(check.status, 'resolved');
    const prepared = await state(env);
    assert.deepEqual([prepared.save, prepared.pending?.check_result.check_id], [save, check.check_id]);
    const { check_id, rolls } = await tool(env, 'roll_check', { ...args, operation_id: check.operation_id });
    assert.deepEqual([check_id, rolls], [check.check_id, check.rolls]);
    const committed = await commit(env, check.operation_id);
    assert.deepEqual(committed.next_turn, { adventure_session_id: args.adventure_session_id, revision: args.revision + 1 });
    assert.deepEqual(await commit(env, check.operation_id), committed);
    ({ save } = committed);
  }
  const { pending, save: stored } = await state(env);
  assert.deepEqual([pending, stored!.turn_log.length], [null, 3]);
});

test('a check needs the current session and revision and takes no rule fields from the model', async () => {
  const env = createEnv();
  const save = await openAdventure(env);
  const before = await state(env);
  for (const invalid of [{ revision: undefined }, { adventure_session_id: undefined }, { ruleDelta: { gold: 999 } }]) {
    await refusal(env, 'roll_check', { ...CHECK, ...invalid });
  }
  const current = { ...CHECK, adventure_session_id: save.game.adventure!.sessionId, revision: save.game.resumeCheckpoint.revision };
  for (const stale of [{ revision: current.revision - 1 }, { adventure_session_id: 'previous-session' }]) {
    const answer = await tool(env, 'roll_check', { ...current, ...stale }, 'shell-turn');
    assert.deepEqual([answer.status, answer.operation_id, answer.rolls, answer.save], ['state_changed', 'shell-turn', undefined, save]);
    assert.deepEqual([answer.next_step.tool, answer.next_step.arguments], ['roll_check', { ...current, operation_id: 'shell-turn' }]);
  }
  assert.deepEqual(await state(env), before);
  assert.equal(await env.USER_STATE.getByName(UID).getReceiptJson('shell-turn', 'roll-check'), null);
  assert.equal((await tool(env, 'roll_check', current, 'shell-turn')).status, 'resolved');
});

test('two checks at the same time persist one roll', async () => {
  const env = createEnv();
  await openAdventure(env);
  const [a, b] = await Promise.all([tool(env, 'roll_check', CHECK), tool(env, 'roll_check', CHECK)]);
  assert.deepEqual([a.status, b.status].sort(), ['recovered', 'resolved']);
  assert.deepEqual([a.check_id, a.operation_id], [b.check_id, b.operation_id]);
});

test('an unfinished turn is recovered by the next native or Shell run and commits once', async () => {
  for (const [original, recovery] of [[undefined, undefined], ['original-shell', 'recovery-shell']]) {
    const env = createEnv();
    await openAdventure(env);
    const first = await tool(env, 'roll_check', CHECK, original);
    const later = { ...CHECK, action: 'A later player request', adventure_session_id: first.adventure_session_id, revision: first.revision };
    const recovered = await tool(env, 'roll_check', later, recovery);
    assert.deepEqual([recovered.status, recovered.operation_id, recovered.check_id, recovered.action], ['recovered', first.operation_id, first.check_id, CHECK.action]);
    assert.ok(recovered.save);
    const committed = await commit(env, recovered.operation_id, {}, recovery);
    assert.deepEqual(await commit(env, recovered.operation_id, {}, recovery), committed);
    if (recovery) assert.deepEqual(await tool(env, 'roll_check', later, recovery), recovered);
    assert.equal((await state(env)).save!.turn_log.length, 2);
  }
});

test('a later Shell run finishes a pending fight only under its original operation, and only with a battle', async () => {
  const env = createEnv();
  await openAdventure(env);
  const check = await tool(env, 'roll_check', { ...CHECK, action: 'The corrupted forest wolf rushes through the outer door' }, 'original');
  assert.equal(check.actionKind, 'combat', 'a forest is no rest');
  const battle = { choices: [], battle: { enemyId: WOLF } };
  const before = await state(env);
  const { code, pending_kind, next_step } = await refuseCommit(env, 'recovery', battle, 'recovery');
  assert.deepEqual([code, pending_kind, next_step.tool, next_step.arguments], ['GM_OPERATION_MISMATCH', 'resolution', 'anify_pending_turn_get', {}]);
  assert.equal((await tool(env, next_step.tool, next_step.arguments)).turn.operation_id, 'original');
  for (const run of ['recovery', 'recovery', 'finalizer']) assert.equal((await tool(env, 'anify_begin_operation', {}, run)).operation_id, 'original');
  assert.match((await refuseCommit(env, 'unrelated-old-run', {}, 'recovery')).message, /does not match the trusted Shell operation/);
  assert.match((await refuseCommit(env, 'original', {}, 'finalizer')).message, /Combat resolutions must start an Engine battle/);
  const now = await state(env);
  assert.deepEqual([now.save, now.pending], [before.save, before.pending]);

  const committed = await commit(env, 'original', battle, 'finalizer');
  const { game, turn_log } = committed.save;
  assert.deepEqual([game.resumeCheckpoint.stateNode, game.battleState.enemies[0].id], ['battle.await_action', WOLF]);
  assert.deepEqual([turn_log.at(-1).options, turn_log.at(-1)._validation.valid], [[], true]);
  assert.equal((await tool(env, 'anify_begin_operation', {}, 'finalizer')).operation_id, 'original');
  assert.deepEqual(await commit(env, 'original', battle, 'finalizer'), committed);
});

test('a commit without its check is refused with the arguments of the missing check and plays on after it', async () => {
  for (const [operation_id, run, code] of [['native-turn', undefined, 'GM_CHECK_REQUIRED'], ['previous-turn', 'shell-turn', 'GM_OPERATION_MISMATCH']] as const) {
    const env = createEnv();
    const { game } = await openAdventure(env);
    const before = await state(env);
    const offer = { questOffers: [{ id: 'inspect-tools', name: 'Inspect tools', description: 'Inspect them.', completionConditions: [{ type: 'flag_set', target: 'tools-inspected' }] }] };
    const error = await refuseCommit(env, operation_id, offer, run);
    assert.equal(error.code, code);
    assert.equal(error.next_step.tool, 'roll_check');
    assert.deepEqual(error.next_step.arguments, { operation_id: run ?? operation_id, adventure_session_id: game.adventure!.sessionId, revision: game.resumeCheckpoint.revision });
    assert.deepEqual(await refuseCommit(env, operation_id, offer, run), error);
    assert.deepEqual(await state(env), before);
    const check = await tool(env, 'roll_check', { ...CHECK, ...error.next_step.arguments }, run);
    assert.equal((await commit(env, check.operation_id, offer, run)).save.game.pendingQuestOffers.length, 1);
  }
});

// --- openings-and-campaign-zero

const OPENING = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};
const NO_PLAYER_YET = /The opening is saved and the player has not acted yet/u;

async function campaignZeroEnv({ wolfHealth = 20 } = {}) {
  const world = anthromyth();
  world.world.campaignZero = { originAreaId: 'chaos-space', areaId: PASSAGE, opening: OPENING };
  world.areas.push({ ...world.areas[1]!, id: 'chaos-space', name: 'Chaos Space' });
  world.areas.find(({ id }) => id === PASSAGE)!.connectedAreas.push('chaos-space');
  world.enemies![0]!.health = wolfHealth;
  const env = createEnv({ world });
  return { env, fresh: (await createSave(env)).save };
}

const paint = (env: Env, key = 'painting', body: unknown = { active: null }) => player(env, 'POST', 'prologue', body, key);

/** Campaign 0 with its opening on screen. */
async function openPainting(options?: { wolfHealth: number }) {
  const { env } = await campaignZeroEnv(options);
  const { status, body } = await paint(env);
  assert.deepEqual([status, body.prologue], [200, 'resume']);
  return { env, record: body.record };
}

test('a new reality save waits in town until the player opens the painting, which commits its opening once', async () => {
  const { env, fresh } = await campaignZeroEnv();
  assert.deepEqual([fresh.game.currentAreaId, fresh.game.adventure, fresh.game.resumeCheckpoint.stateNode, fresh.turn_log], ['chaos-space', null, 'town', []]);
  assert.equal((await player(env, 'GET', 'save')).body.prologue, 'available');
  const before = await state(env);
  for (const body of [{}, { active: {} }, { active: null, areaId: 'other' }]) assert.equal((await paint(env, 'bad', body)).status, 400);
  assert.equal((await paint(env, '')).status, 400);
  assert.deepEqual(await state(env), before);

  const clicks = await Promise.all(['one', 'two', 'one', 'later'].map((key) => paint(env, key)));
  const { version, save } = await state(env);
  assert.equal(version, before.version + 1);
  for (const { status, body } of clicks) assert.deepEqual([status, body.record.game.adventure.sessionId], [200, save!.game.adventure!.sessionId]);
  const { adventure, currentAreaId, resumeCheckpoint } = save!.game;
  assert.deepEqual([currentAreaId, resumeCheckpoint.stateNode], [PASSAGE, 'adventure.await_choice']);
  assert.deepEqual([adventure!.campaignZero, adventure!.phase, adventure!.returnTownAreaId, adventure!.choices], [true, 'active', 'chaos-space', OPENING.choices]);
  assert.deepEqual(save!.turn_log.map((entry: any) => [entry.turn, entry.narration, entry.options, entry._validation.valid]), [[1, OPENING.narrative, OPENING.choices, true]]);
});

async function assertOpeningRunWaits(env: Env, run: string, thread: string) {
  const before = await state(env);
  for (const args of [{}, { revision: 0 }, { operation_id: 'made-up' }]) {
    const { code, message, next_step } = await refusal(env, 'roll_check', { ...CHECK, ...args }, run, thread);
    assert.deepEqual([code, next_step.tool], ['GM_AWAIT_PLAYER', undefined]);
    assert.match(message, NO_PLAYER_YET);
  }
  for (const id of [run, 'made-up']) assert.match((await refuseCommit(env, id, { gold: 5 }, run, thread)).message, NO_PLAYER_YET);
  assert.deepEqual(await state(env), before);
  // The player's own message arrives in a later run.
  const played = await tool(env, 'roll_check', CHECK, `${run}-player`, thread);
  assert.equal(played.status, 'resolved');
  const { save } = await commit(env, played.operation_id, { gold: 5 }, `${run}-player`, thread);
  assert.equal(save.turn_log.length, before.save!.turn_log.length + 1);
}

test('the Shell run that commits an opening adds no turn, and repeats of that opening return the first result', async () => {
  const env = createEnv();
  const [run, thread] = ['opening-run', 'gm:opening'];
  await createSave(env);
  // An earlier run started the adventure and stopped before its opening; this one resumes it.
  await start(env, {}, 'stopped-run', thread);
  await resume(env, run, thread);
  const first = await commit(env, run, { narrative: 'Mist gathers.' }, run, thread);
  assert.match(first.awaiting_player, NO_PLAYER_YET);
  const saved = await state(env);
  for (const narrative of ['Mist gathers.', 'Reworded mist gathers.']) assert.deepEqual(await commit(env, run, { narrative }, run, thread), first);
  assert.deepEqual(await state(env), saved);
  await assertOpeningRunWaits(env, run, thread);
});

test('a GM run that starts Campaign 0 only presents the opening Engine committed', async () => {
  const { env } = await campaignZeroEnv();
  assert.match((await start(env, {}, 'present-run', 'gm:intro')).awaiting_player, NO_PLAYER_YET);
  await assertOpeningRunWaits(env, 'present-run', 'gm:intro');
});

test('a GM run that attaches Campaign 0 is told to present the opening, never to roll for it', async () => {
  const { env } = await openPainting();
  const attached = await resume(env, 'attach-run', 'gm:intro');
  assert.deepEqual([attached.adventure.gmThreadId, attached.adventure.phase], ['gm:intro', 'active']);
  assert.match(attached.awaiting_player, /The opening is saved\. If the player has not acted yet, reply now/u);
  const before = await state(env);
  for (const operation_id of ['attach-run', 'made-up']) {
    const error = await refuseCommit(env, operation_id, {}, 'attach-run');
    assert.deepEqual([error.code, error.next_step.tool], ['GM_AWAIT_PLAYER', undefined]);
    assert.match(error.message, /If the player has not acted yet, reply now/u);
    assert.doesNotMatch(JSON.stringify(error), /roll_check/u);
  }
  assert.deepEqual(await state(env), before);
});

test('the player\'s choice is played when the run that presented Campaign 0 stopped before or after it reached Engine', async () => {
  const thread = 'gm:intro';
  const { env: unattached } = await openPainting();
  const { env: restarted } = await campaignZeroEnv();
  await start(restarted, {}, 'stopped-run', thread);
  for (const env of [unattached, restarted]) {
    await resume(env, 'choice-run', thread);
    const check = await tool(env, 'roll_check', { ...CHECK, action: OPENING.choices[0] }, 'choice-run', thread);
    assert.equal(check.status, 'resolved');
    assert.equal((await commit(env, check.operation_id, { gold: 5 }, 'choice-run', thread)).save.turn_log.at(-1).player_action.choice, 1);
  }
});

test('a run that attaches Campaign 0 while a check is unfinished still recovers and commits that turn', async () => {
  const { env } = await openPainting();
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  await resume(env, 'attach-run', 'gm:intro');
  assert.equal((await tool(env, 'roll_check', CHECK, 'attach-run', 'gm:intro')).status, 'recovered');
  assert.equal((await commit(env, operation_id, { gold: 5 }, 'attach-run', 'gm:intro')).save.turn_log.length, 2);
});

test('a run that attaches an ordinary adventure plays the action it brought', async () => {
  const env = createEnv();
  await openAdventure(env);
  await assert.rejects(tool(env, 'roll_check', { ...CHECK, operation_id: 'opening' }), NO_PLAYER_YET, 'but the opening itself is no turn');
  await resume(env, 'player-run', 'gm:late');
  assert.equal((await tool(env, 'roll_check', CHECK, 'player-run', 'gm:late')).status, 'resolved');
});

test('every Campaign 0 player turn must commit an Anify feature', async () => {
  const { env } = await openPainting();
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  const before = await state(env);
  assert.equal((await paint(env, 'pending')).status, 200);
  for (const extra of [{}, { flags: ['decree-found'] }, { relationChanges: [{ characterId: 'lynn_tale', favorability: 5 }] }]) {
    const { code, next_step } = await refuseCommit(env, operation_id, extra);
    assert.deepEqual([code, next_step.tool, next_step.arguments], ['GM_FEATURE_REQUIRED', 'anify_apply_gm_resolution', { operation_id, resolution: scene() }]);
  }
  const decree = { itemId: 'original-oracle-decree-copy', quantity: 1, name: 'Original Oracle Decree Copy' };
  for (const icon of ['decree.png', '/decree.png', '/r2/', '/r2/web/a decree.png', '/r2/web/../decree.png']) {
    assert.match((await refuseCommit(env, operation_id, { items: [{ ...decree, icon }] })).message, /icon must be an http\(s\) URL, a \/r2\/ path or a single emoji/, icon);
  }
  assert.deepEqual(await state(env), before);
  const seal = '/r2/web/v1/worlds/印章.png';
  const { save } = await commit(env, operation_id, { items: [{ ...decree, icon: '📜' }, { ...decree, itemId: 'sealed-copy', icon: seal }] });
  assert.deepEqual(save.game.inventory.slice(-2).map(({ icon }: { icon: string }) => icon), ['📜', seal]);
  const quest = { id: 'oracle-doubt', name: 'Doubt in the Oracle', description: 'Trace the decree.', completionConditions: [{ type: 'flag_set', target: 'doubt-traced' }] };
  for (const feature of [{ gold: 120 }, { questOffers: [quest] }]) {
    assert.equal((await commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, feature)).committed, true);
  }
});

test('Campaign 0 delivers its ten steps in order with its prepared media, and corrects a stray turn on the same check', async () => {
  const { env, record } = await openPainting({ wolfHealth: 1 });
  const { sessionId } = record.game.adventure;
  const gold = { gold: 5 };
  const battle = { choices: [], battle: { enemyId: WOLF } };
  const finale = { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } };
  const media = (kind: 'image' | 'video', extra: object = {}) =>
    tool(env, `anify_generate_adventure_${kind}`, { adventure_session_id: sessionId, summary: 'The sealed door.', prompt: 'Chains over a white door.', ...extra });
  const fixedAsset = async (kind: 'image' | 'video') => (await env.ADVENTURE_MEDIA!.getByName(UID).get((await media(kind)).task_id))!.fixed_asset;
  const unlocked = async () => (await player(env, 'GET', 'save')).body.record.game.mediaUnlocked;
  /** Roll for a step and have every turn that belongs to another step refused. */
  const check = async (step: number, strays: object[], action = 'Attack whatever comes next') => {
    const checked = await tool(env, 'roll_check', { ...CHECK, action });
    assert.equal(checked.campaignZeroStep.step, step);
    const before = await state(env);
    for (const stray of strays) {
      const { code, message } = await refuseCommit(env, checked.operation_id, stray);
      assert.equal(code, 'GM_FEATURE_REQUIRED');
      for (const part of [`step ${step} of 10`, checked.campaignZeroStep.story, checked.campaignZeroStep.commit]) assert.ok(message.includes(part), part);
    }
    assert.deepEqual(await state(env), before);
    return checked.operation_id as string;
  };

  for (const step of [1, 2, 3]) await commit(env, await check(step, [{}], 'Press on'), gold);
  assert.deepEqual(await unlocked(), { image: false, video: false });
  await assert.rejects(media('video'), /unlocks the video memory/);
  await assert.rejects(media('image'), /unlocks the album memory/);
  // Combat wording never forces a battle into a door step, nor a second one into the finale.
  for (const [step, showcase] of [[4, 'illustration'], [5, 'illustration'], [6, 'illustration'], [7, 'video'], [8, 'image']] as const) {
    const other = showcase === 'video' ? 'image' : 'video';
    const operation_id = await check(step, [{}, gold, { showcase: other }, battle, finale, { ...finale, showcase }]);
    if (showcase === 'illustration') {
      await assert.rejects(commit(env, operation_id, { showcase }), /needs its illustration first/);
      const { status, url } = await media('image', { operation_id });
      assert.deepEqual([status, new URL(url).pathname], ['completed', `/r2/intro/immersive-${step - 3}.png`]);
    } else {
      await assert.rejects(media('image', { operation_id }), /only its three door scenes/);
    }
    await commit(env, operation_id, { showcase });
    if (step === 7) {
      assert.deepEqual(await unlocked(), { image: false, video: true });
      assert.equal(await fixedAsset('video'), 'intro/gen-1.mp4');
      await assert.rejects(media('image'), /unlocks the album memory/);
    }
  }
  assert.deepEqual(await unlocked(), { image: true, video: true });
  assert.equal(await fixedAsset('image'), 'intro/gen-1.png');

  await commit(env, await check(9, [{}, gold, finale]), battle);
  const battling = await state(env);
  for (const key of ['painting', 'battle']) {
    const { body } = await paint(env, key);
    assert.deepEqual([body.prologue, body.record.game.resumeCheckpoint.stateNode], ['resume', 'battle.await_action']);
  }
  assert.deepEqual(await state(env), battling);
  for (let strike = 1; (await state(env)).save!.game.battleState; strike += 1) {
    assert.ok(strike <= 20, 'A beast with one health must fall.');
    await tool(env, 'anify_game_action', { operation_id: `strike-${strike}`, command: `battle.attack ${WOLF}` });
  }
  const { save } = await commit(env, await check(10, [{}, gold, battle]), finale);
  assert.deepEqual([save.game.adventure, save.game.currentAreaId], [null, 'aurora-crystal-healer']);
});

test('Campaign 0 restarts from its origin town with its opening, and its painting stays shut once completed', async () => {
  const { env } = await openPainting();
  const { game } = (await tool(env, 'anify_game_action', { operation_id: 'home', command: 'adventure.return' })).save;
  assert.deepEqual([game.currentAreaId, game.adventure], ['chaos-space', null]);
  const { save } = await start(env, { operation_id: 'restart' }, undefined, 'gm:restart');
  assert.deepEqual([save.game.adventure.campaignZero, save.game.adventure.gmThreadId, save.game.adventure.phase], [true, 'gm:restart', 'active']);
  assert.deepEqual([save.turn_log.length, save.turn_log.at(-1).narration], [2, OPENING.narrative]);

  await commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } });
  const finished = await state(env);
  const { body } = await paint(env);
  assert.deepEqual([body.prologue, body.record.game.adventure], ['completed', null]);
  assert.equal((await paint(env, 'new-click')).status, 409);
  assert.deepEqual(await state(env), finished);
});

// --- media-tools

test('media tools queue a task for the signed-in player only, without changing player state', async () => {
  const env = createEnv();
  const args = { adventure_session_id: 'stale-session', summary: '雾气笼罩着水晶林地。', prompt: 'Silver mist drifts across a moonlit grove.' };
  await assert.rejects(tool(env, 'anify_generate_adventure_image', args), /active adventure/);
  const { sessionId } = (await openAdventure(env)).game.adventure!;
  const before = await state(env);
  for (const kind of ['image', 'video']) {
    const generate = (change: object) => tool(env, `anify_generate_adventure_${kind}`, { ...args, ...change });
    await assert.rejects(generate({}), /session does not match/);
    const current = { adventure_session_id: sessionId };
    for (const invalid of [{ summary: ' ' }, { prompt: 42 }, { prompt: 'x'.repeat(8001) }, { uid: 'another-user' }, { summary: undefined }]) {
      await assert.rejects(generate({ ...current, ...invalid }), /Invalid adventure media|Unsupported adventure media/);
    }
    const task = await generate(current);
    assert.deepEqual(task, { task_id: task.task_id, kind, status: 'queued', summary: args.summary, prompt: args.prompt, url: null, error: null });
    assert.deepEqual(await tool(env, 'anify_adventure_media_status', { task_id: task.task_id }), task);
    assert.equal(await env.ADVENTURE_MEDIA!.getByName('another-user').get(task.task_id), null);
  }
  assert.deepEqual(await state(env), before);
});

test('immersive images require the pending D20, bind recovered Shell operations and stay outside the gameplay commit', async () => {
  const env = createEnv();
  const { adventure } = (await openAdventure(env)).game;
  const operation_id = 'immersive-turn';
  const input = { adventure_session_id: adventure!.sessionId, summary: '下一阶段的林间小径。', prompt: 'The next path revealed by the check.', operation_id };
  const image = (change: object = {}, run?: string) => tool(env, 'anify_generate_adventure_image', { ...input, ...change }, run);
  await assert.rejects(image(), /current resolved D20 turn/);
  await assert.rejects(tool(env, 'anify_generate_adventure_video', input), /Unsupported/);
  await tool(env, 'roll_check', { ...CHECK, operation_id });
  const pending = await state(env);
  await assert.rejects(image({ operation_id: 'different-turn' }), /current resolved D20 turn/);
  await assert.rejects(image({}, 'unrelated-run'), /does not match/);
  assert.equal((await tool(env, 'roll_check', CHECK, 'recovery-run')).status, 'recovered');
  const { task_id } = await image({}, 'recovery-run');
  const illustration = { operation_id, turn_number: adventure!.turnCount + 1 };
  assert.deepEqual((await env.ADVENTURE_MEDIA!.getByName(UID).get(task_id))!.illustration, illustration);
  const after = await state(env);
  assert.deepEqual([after.save, after.pending], [pending.save, pending.pending]);
  const { tasks } = await (await send(env, `/api/v1/adventure-media?adventure_session_id=${input.adventure_session_id}`)).json() as { tasks: any[] };
  assert.deepEqual(tasks[0].illustration, illustration);
  assert.equal('check_result' in tasks[0], false);
  await commit(env, operation_id, {}, 'recovery-run');
  await assert.rejects(image({}, 'recovery-run'), /current resolved D20 turn/);
});

test('media history is private to its player and session, and its links open only the file of their own task', async () => {
  const input = { adventure_session_id: 'current', summary: 'Forest', prompt: 'Silver forest' };
  const file = 'private-adventure-media/example.png';
  const env = createEnv({ files: { get: async () => ({ body: new Uint8Array(4) }), head: async () => ({ size: 4, httpMetadata: { contentType: 'image/png' } }) } as unknown as R2Bucket });
  // Local development signs links for the Worker that holds the files.
  env.ANIFY_MEDIA_ORIGIN = 'https://api.preview.anify.ai';
  const own = env.ADVENTURE_MEDIA!.getByName(UID);
  const job = Object.assign(await own.enqueue('image', input), { status: 'completed' });
  job.asset_key = `private-adventure-media/${job.task_id}.png`;
  await own.enqueue('video', { ...input, adventure_session_id: 'another-session' });
  await env.ADVENTURE_MEDIA!.getByName('another-user').enqueue('video', input);

  const path = '/api/v1/adventure-media?adventure_session_id=current&limit=1';
  assert.equal((await send(env, path, { token: null })).status, 401);
  assert.equal((await send(env, `/api/v1/adventure-media/${job.task_id}`, { token: null })).status, 401);
  const preflight = await send({ ...env, CORS_ORIGIN: 'https://web.test' }, path, { method: 'OPTIONS', token: null,
    headers: { origin: 'https://web.test', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.deepEqual([preflight.status, preflight.headers.get('access-control-allow-origin')], [204, 'https://web.test']);
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /authorization/);
  for (const query of ['limit=0', 'limit=101', 'limit=1.5', 'limit=1&limit=2', 'uid=another-user']) {
    assert.equal((await send(env, `/api/v1/adventure-media?adventure_session_id=current&${query}`)).status, 400, query);
  }
  assert.equal((await send(env, '/api/v1/adventure-media')).status, 400);

  const response = await send(env, path);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const { tasks } = await response.json() as { tasks: any[] };
  assert.deepEqual(tasks.map((task) => [task.task_id, task.adventure_session_id, typeof task.created_at, 'asset_key' in task]), [[job.task_id, 'current', 'number', false]]);
  // A repeated generation returns the existing completed job without GPU work.
  const repeating = { ...env, ADVENTURE_MEDIA: { getByName: () => ({ ...own, enqueue: async () => job }) } } as unknown as Env;
  await openAdventure(repeating);
  job.adventure_session_id = (await state(repeating)).save!.game.adventure!.sessionId;
  const generated = await generateAdventureMedia('image', { ...input, adventure_session_id: job.adventure_session_id }, UID, repeating, 'http://localhost:18787');
  const status = await adventureMediaStatus({ task_id: job.task_id }, UID, env, 'http://localhost:18787');
  for (const { url } of [tasks[0], generated, status]) {
    assert.equal(new URL(url).origin, env.ANIFY_MEDIA_ORIGIN);
    assert.equal((await send(env, url, { token: null })).status, 200);
  }
  for (const change of [{ asset_key: file }, { kind: 'video' }]) {
    const original = { ...job };
    Object.assign(job, change);
    assert.equal((await send(env, tasks[0].url)).status, 404);
    Object.assign(job, original);
  }
  delete env.ANIFY_MEDIA_SIGNING_KEY;
  assert.equal((await send(env, path.replace('current', job.adventure_session_id))).status, 503);
});
