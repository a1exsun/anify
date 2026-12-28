import assert from 'node:assert/strict';
import test from 'node:test';

import { companionWorld, publishedCharacter, publishedWorld } from '../helpers/companion-worlds.ts';
import {
  allowAdmin, anthromyth, CHECK, commit, createEnv, createSave, MemoryKV, openAdventure, PASSAGE, player, refusal, replaceSave,
  send, start, state, tool, UID, WOLF,
} from '../helpers/engine-env.ts';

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
  await tool(env, 'anify_memory_remember', { operation_id: 'tea', character: 'lynn', memory: 'Mira likes quiet tea.' });
  await tool(env, 'roll_check', { operation_id: 'pending', ...CHECK });
  const stub = env.USER_STATE.getByName(UID);
  const receipts = () => Promise.all([['create', 'save'], ['tea', 'memory-remember-lynn'], ['pending', 'roll-check']].map(([id, stage]) => stub.getReceiptJson(id!, stage!)));
  assert.ok((await receipts()).slice(1).every(Boolean));
  assert.deepEqual(await player(env, 'DELETE', 'save', undefined, ''), { status: 400, body: { error: 'invalid_idempotency_key' } });
  assert.deepEqual(await player(env, 'DELETE', 'save'), empty);
  const { save, pending } = await state(env);
  assert.deepEqual([save, pending, await receipts()], [null, null, [null, null, null]]);
  assert.deepEqual((await tool(env, 'anify_memory_search', { character: 'lynn', query: '' })).memories, []);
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
    ['save', '{', 'invalid_json_body'], ['action', '{', 'invalid_json_body'], ['action', { active: null }, 'missing_command'], ['action', { command: 'inventory.show' }, 'invalid_active'],
  ] as const) assert.deepEqual(await player(env, 'POST', path, body), { status: 400, body: { error } }, path);
  const command = { command: 'inventory.show', active: null };
  assert.deepEqual(await player(env, 'POST', 'action', command, ''), { status: 400, body: { error: 'invalid_idempotency_key' } });
  const refused = await player(env, 'POST', 'action', command);
  assert.deepEqual([refused.status, refused.body.data.errorCode], [409, 'E_SAVE_NOT_INITIALIZED']);
  assert.match((await refusal(env, 'anify_start_adventure', { operation_id: 'no-save', session_intent: 'new' })).message, /Canonical save is not initialized/);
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

test('a command that no table of commands lists is refused, also when every object has a function of that name', async () => {
  const env = createEnv();
  await createSave(env);
  for (const command of ['battle.start', 'map.toString']) {
    const refused = await player(env, 'POST', 'action', { command, active: null });
    assert.deepEqual([refused.status, refused.body.refusal], [409, { code: 'invalidCommand' }], command);
  }
});

test('concurrent mutations retry their compare-and-swap without losing data, and a repeated one is stored once', async () => {
  const env = createEnv();
  const remember = (operation_id: string, memory: string) => tool(env, 'anify_memory_remember', { operation_id, character: 'lynn', memory, source: 'test' });
  const [first] = await Promise.all([remember('a', 'Mira prefers the eastern trail.'), remember('b', 'Mira carries a silver compass.')]);
  assert.equal(first.stored, true);
  assert.deepEqual(await remember('a', 'Mira prefers the eastern trail.'), first);
  await assert.rejects(remember('a', 'Something else.'), /different arguments/);
  const search = async (query: string) => (await tool(env, 'anify_memory_search', { character: 'lynn', query })).memories.map(({ memory }: { memory: string }) => memory).sort();
  assert.deepEqual(await search(''), ['Mira carries a silver compass.', 'Mira prefers the eastern trail.']);
  assert.ok((await search('silver compass')).includes('Mira carries a silver compass.'));
});

test('a run of Shell reaches only the memories of its own characters, and memories have an ID as their owner', async () => {
  const env = createEnv();
  const call = async (characters: string | null, name: string, args: object) => {
    const response = await send(env, '/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, headers: characters ? { 'x-anify-characters': characters } : {} });
    const { error, result } = await response.json() as any;
    return error?.message ?? result.structuredContent;
  };
  const remember = (characters: string | null, character: string) => call(characters, 'anify_memory_remember', { operation_id: crypto.randomUUID(), character, memory: `Of ${character}.` });
  const search = async (characters: string | null, character: string) => { const found = await call(characters, 'anify_memory_search', { character }); return found.memories?.map(({ memory }: { memory: string }) => memory) ?? found; };
  assert.equal((await remember('ada', 'ada')).stored, true);
  assert.equal((await remember('ada,bo', 'bo')).stored, true);
  assert.deepEqual([await search('ada', 'ada'), await search('ada,bo', 'bo')], [['Of ada.'], ['Of bo.']]);
  assert.deepEqual([await search('ada', 'bo'), await remember('ada', 'bo')], Array(2).fill('This run reaches only the memories of its characters: ada.'));
  assert.equal(await search('(none)', 'ada'), 'This run reaches only the memories of its characters: (none).');
  assert.deepEqual(await search(null, 'bo'), ['Of bo.'], 'a native client names nobody, and the refused call stored nothing');
  const trial = `draft-${'Ab_-'.repeat(8)}-12`;
  assert.equal((await remember(trial, trial)).stored, true, 'a character that somebody tries out remembers too');
  for (const character of ['Ada', 'ada_b', '../ada', 'draft-Ab-12']) assert.match(await remember(null, character), /must be a character ID/, character);
});

test('a character chat of Shell learns who the player is without the save, and everybody else gets the save', async () => {
  const env = createEnv();
  const begin = async (operation: string, headers: Record<string, string>) => {
    const response = await send(env, '/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anify_begin_operation', arguments: {} } }, headers: { 'x-anify-operation-id': operation, ...headers } });
    return (await response.json() as any).result.structuredContent;
  };
  const chat = { 'x-anify-characters': 'lynn' };
  assert.deepEqual(await begin('early', chat), { operation_id: 'early' }, 'nobody has a profile yet');
  await tool(env, 'anify_save_initialize', { operation_id: 'init', name: 'Mira', profession: 'Mage', gender: 'female', other: 'Tall' });
  assert.deepEqual(await begin('chat', chat), { operation_id: 'chat', player: { name: 'Mira', profession: 'Mage', gender: 'female' } });
  for (const [operation, headers] of [['gm', { ...chat, 'x-anify-gm-thread-id': 'gm:one' }], ['native', {}]] as const) {
    const result = await begin(operation, headers);
    assert.deepEqual([result.operation_id, result.pending, result.save.profile.other], [operation, false, 'Tall']);
  }
});

test('memories are found by the words of Chinese and English, the ones with most words first', async () => {
  const env = createEnv();
  const memories = ['玩家最喜欢的颜色是蓝色。', '我们去了北方的集市，我买了一把剑。', '玩家怕黑。', '玩家喜欢猫。', '玩家喜欢喝茶。', 'Mira likes the color blue.', 'Mira is afraid of the dark.'];
  for (const [index, memory] of memories.entries()) await tool(env, 'anify_memory_remember', { operation_id: `memory-${index}`, character: 'lynn', memory });
  const found = async (query: string) => (await tool(env, 'anify_memory_search', { character: 'lynn', query })).memories.map(({ memory }: { memory: string }) => memories.indexOf(memory));
  assert.equal((await found('玩家喜欢的颜色'))[0], 0);
  assert.equal((await found('喜欢猫'))[0], 3, 'the character next to a word orders what the word found');
  assert.deepEqual((await found('玩家喜欢什么')).toSorted(), [0, 2, 3, 4], '的 and 我 bring in nothing');
  for (const [query, only] of [['我怕黑吗', [2]], ['剑', [1]], ['颜色？', [0]], ['我的', []], ['下雨天', []], ['color', [5]], ['afraid of the dark', [6, 5]], ['dragon', []], ['！', []]] as const) {
    assert.deepEqual(await found(query), only, query);
  }
  assert.equal((await found(' ')).length, memories.length);
});

// Exercise both real transports; only KV/DO persistence uses the existing in-memory fixture.
test('HTTP and MCP agree on post-acceptance kills, reward replay and origin return', async (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const seeded = createEnv();
  await openAdventure(seeded);
  await tool(seeded, 'roll_check', { ...CHECK, operation_id: 'battle' });
  await commit(seeded, 'battle', { choices: [], battle: { enemyId: WOLF } });
  const initial = (await state(seeded)).save as any;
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
    const { status, body } = await player(env, 'POST', 'action', { command, active: null }, operation);
    assert.equal(status, 200);
    return body;
  });
  assert.deepEqual(overHttp, await play((env, command, operation_id) => tool(env, 'anify_game_action', { operation_id, command })));
});

/** A player with progress in reality and in a companion adventure; `active` is the save being played. */
async function twoSaves(active: 'reality' | 'adventure') {
  const env = createEnv({ worldData: new MemoryKV(Object.fromEntries([publishedCharacter('mo'), ...['anthromyth', 'world-one'].map((id) => publishedWorld(companionWorld(id)))])) });
  const db = env.USER_STATE as unknown as { reload(): void };
  const post = async (path: string, body: unknown, key?: string) => {
    const answer = await player(env, 'POST', path, body, key);
    assert.equal(answer.status, 200, `${path}: ${JSON.stringify(answer.body)}`);
    return answer.body;
  };
  await post('save', { name: 'Mira', language: 'en' });
  await tool(env, 'anify_memory_remember', { operation_id: 'chat', character: 'lynn', memory: 'Mira likes tea.' });
  const slot = { worldId: 'world-one', characterId: 'mo' };
  const enter = () => post('adventure/enter', { ...slot, language: 'en' });
  await enter();
  await post('action', { command: 'inventory.drop potion 1', active: slot }, 'drop-in-adventure');
  if (active === 'reality') await post('adventure/leave', slot);
  /** Stores the active save as an older Engine left it and opens the database again, as a release does. */
  const reopenWith = async (change: (save: any) => void, extra: object = {}) => {
    const { version, save } = await state(env);
    change(save);
    assert.equal(JSON.parse(await env.USER_STATE.getByName(UID).commitStageJson(JSON.stringify({
      expected_version: version, operation_id: 'old-engine', stage: 'test', input_json: '{}', result_json: '{}', memory_updates: [],
      save_json: JSON.stringify(save), ...extra,
    }))).status, 'committed');
    db.reload();
  };
  return { env, post, slot, enter, reopenWith };
}

test('an unreadable reality save counts as none: the player starts anew and keeps the companion adventure', async () => {
  const { env, post, slot, enter, reopenWith } = await twoSaves('reality');
  await reopenWith((save) => { save.game.version = 4; }, { pending_json: JSON.stringify({ operation_id: 'old', check_result: { adventure_session_id: 'old' } }) });
  assert.deepEqual(await player(env, 'GET', 'save'), { status: 200, body: { initialized: false, record: null } });
  assert.equal(JSON.parse(await env.USER_STATE.getByName(UID).getSnapshotJson()).pending, null);
  assert.deepEqual((await tool(env, 'anify_memory_search', { character: 'lynn', query: '' })).memories, []);

  assert.equal((await post('save', { name: 'Mira', language: 'en' })).record.game.version, 5);
  await post('action', { command: 'inventory.drop potion 1', active: null });
  await enter();
  assert.equal((await state(env)).save!.game.inventory[0]!.quantity, 4, 'the adventure kept its progress');
  await post('action', { command: 'inventory.drop potion 1', active: slot });
});

test('a save is read only when its adventure says how far its prologue is, so one that began before that counts as none', async () => {
  const adventure = { sessionId: 'old', phase: 'active', turnCount: 3, choices: ['One', 'Two', 'Three'] };
  for (const [value, readable] of [
    [null, true], [{ ...adventure, prologueStep: null }, true], [{ ...adventure, prologueStep: 0 }, true], [{ ...adventure, prologueStep: 7 }, true],
    [{ ...adventure, campaignZero: true, showcase: 1 }, false], [{ ...adventure, prologueStep: -1 }, false], [{ ...adventure, prologueStep: 1.5 }, false], [{ ...adventure, prologueStep: '1' }, false],
  ] as const) {
    const { env, reopenWith } = await twoSaves('reality');
    await reopenWith((save) => { save.game.adventure = value; });
    assert.equal((await state(env)).save !== null, readable, JSON.stringify(value));
  }
});

test('an unreadable reality save under a companion adventure leaves that adventure active', async () => {
  const { env, post, slot, reopenWith } = await twoSaves('reality');
  await reopenWith((save) => { save.game.version = 4; }, { switch_to: { slot, world_revision: 1 } });
  assert.deepEqual((await state(env)).active, slot);
  await post('action', { command: 'inventory.drop potion 1', active: slot });
  assert.equal((await state(env)).save!.game.inventory[0]!.quantity, 3);
  await post('adventure/leave', slot);
  assert.equal((await player(env, 'GET', 'save')).body.initialized, false);
  await post('save', { name: 'Mira', language: 'en' });
});

test('readable saves stay as they are when the database opens again, also with a longer name than the page allows', async () => {
  for (const active of ['reality', 'adventure'] as const) {
    const { env, reopenWith } = await twoSaves(active);
    await reopenWith((save) => { save.profile.name = 'A name the GM tool accepted'; });
    const before = await state(env);
    (env.USER_STATE as unknown as { reload(): void }).reload();
    assert.deepEqual(await state(env), before);
    assert.deepEqual([before.active !== null, before.save!.profile.name], [active === 'adventure', 'A name the GM tool accepted']);
  }
});

test('an unreadable companion save puts the player back into an untouched reality, and the adventure starts anew', async () => {
  const { env, post, slot, enter, reopenWith } = await twoSaves('adventure');
  await reopenWith((save) => { delete save.game.pendingQuestOffers; });
  const now = await state(env);
  assert.deepEqual([now.active, now.save!.game.worldId], [null, 'anthromyth']);
  assert.deepEqual((await tool(env, 'anify_memory_search', { character: 'lynn', query: '' })).memories.length, 1);
  await post('action', { command: 'inventory.drop potion 1', active: null });

  await enter();
  assert.equal((await state(env)).save!.game.inventory[0]!.quantity, 5, 'a new adventure');
  await post('action', { command: 'inventory.drop potion 1', active: slot }, 'drop-in-adventure');
  assert.equal((await state(env)).save!.game.inventory[0]!.quantity, 4, 'the old receipt is gone with its save');
});

test('an adventure with a companion of the player\'s own making counts as none, and reality stays', async () => {
  const { env, post, enter, reopenWith } = await twoSaves('adventure');
  await reopenWith((save) => { save.game.companion = { id: `companion-${crypto.randomUUID()}`, name: 'Mo', description: 'Quiet.' }; });
  const now = await state(env);
  assert.deepEqual([now.active, now.save!.game.worldId], [null, 'anthromyth']);
  await post('action', { command: 'inventory.drop potion 1', active: null });
  await enter();
  assert.equal((await state(env)).save!.game.inventory[0]!.quantity, 5, 'a new adventure');
});

test('a world storage failure inside an adventure is an error, not a closed world, and writes nothing', async () => {
  const worldData = new MemoryKV(Object.fromEntries([publishedCharacter('mo'), ...['anthromyth', 'world-one'].map((id) => publishedWorld(companionWorld(id)))]));
  const read = worldData.get.bind(worldData);
  let failing = false;
  worldData.get = async (key) => {
    if (failing && key.startsWith('worlds:')) throw new Error('KV GET failed: 503 Service Unavailable');
    return read(key);
  };
  const env = createEnv({ worldData });
  const post = (path: string, body: unknown) => player(env, 'POST', path, body);
  assert.equal((await post('save', { name: 'Mira', language: 'en' })).status, 200);
  const slot = { worldId: 'world-one', characterId: 'mo' };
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
