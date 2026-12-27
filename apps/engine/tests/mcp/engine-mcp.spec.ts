import assert from 'node:assert/strict';
import test from 'node:test';
import promptDocuments from '../../prompts/documents.json' with { type: 'json' };

import { runOperationStage } from '../../worker/operation-store.ts';
import { anthromyth, createEnv, MemoryKV, memoryR2, openAdventure, PASSAGE, refusal, send, state, tool, UID, WOLF } from '../helpers/engine-env.ts';

test('health answers without a sign-in and names the service', async () => {
  const response = await send(createEnv(), '/health', { token: null });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'anify-engine-mcp' });
});

test('Engine MCP accepts only a Firebase bearer', async () => {
  const response = await send(createEnv(), '/mcp', { token: null });
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate') ?? '', /Bearer realm="Anify Engine MCP"/);
  const status = await tool(createEnv(), 'anify_auth_status');
  assert.equal('email' in status, false, 'the GM does not need it');
  const { authenticated, uid } = status;
  assert.deepEqual([authenticated, uid], [true, UID]);
});

test('a refused sign-in reaches the page of every allowed origin', async () => {
  const env = createEnv();
  env.CORS_ORIGIN = 'https://first.test,https://second.test';
  const task = `/api/v1/adventure-media/${crypto.randomUUID()}`;
  for (const [method, path] of [['POST', '/mcp'], ['GET', '/api/v1/adventure-media?adventure_session_id=x'], ['GET', task], ['POST', `${task}/cancel`]] as const) {
    for (const token of [null, 'not-a-token']) {
      const { status, headers } = await send(env, path, { method, token, headers: { origin: 'https://second.test' } });
      assert.deepEqual([status, headers.get('access-control-allow-origin'), headers.get('cache-control')], [401, 'https://second.test', 'no-store'], path);
    }
  }
});

test('a body that is no JSON gets the JSON-RPC parse error', async () => {
  const response = await send(createEnv(), '/mcp', { method: 'POST', body: '{"jsonrpc":' });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
});

test('the tool list offers every tool the prompts name, and never the fields Engine owns', async () => {
  const response = await send(createEnv(), '/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  const tools = (await response.json() as any).result.tools as Array<{ name: string; inputSchema: any }>;
  const names = tools.map(({ name }) => name);
  const named = new Set(JSON.stringify(promptDocuments).match(/\b(?:anify_[a-z_]+|roll_check)\b/gu));
  assert.ok(named.size > 10);
  assert.deepEqual([...named].filter((name) => !names.includes(name)), []);
  const schema = (name: string) => tools.find((entry) => entry.name === name)!.inputSchema;
  assert.deepEqual(schema('roll_check').required, ['adventure_session_id', 'revision', 'dc', 'action', 'action_kind', 'ability', 'stakes']);
  const { resolution } = schema('anify_apply_gm_resolution').properties;
  assert.equal(resolution.additionalProperties, false);
  for (const field of ['revision', 'ruleDelta']) assert.equal(field in resolution.properties, false, field);
});

// Each handler was read before its tool came into one of these lists. A tool that writes anything, even a receipt, is not read-only.
const READ_ONLY: Record<string, object> = {
  anify_prompt_get: { ids: ['installer'] }, anify_auth_status: {}, anify_pending_turn_get: {}, anify_save_get: {},
  anify_get_context: {}, anify_adventure_media_status: {}, anify_memory_search: { character: 'lynn' },
};
const ONLY_ADDS = ['anify_begin_operation', 'roll_check'];

test('Codex may run only the checked tools without asking the player', async () => {
  const response = await send(createEnv(), '/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  const tools = (await response.json() as any).result.tools as Array<{ name: string; annotations?: Record<string, boolean> }>;
  const names = (matches: (hints: Record<string, boolean>) => boolean) => tools.filter(({ annotations = {} }) => matches(annotations)).map(({ name }) => name).sort();
  assert.deepEqual(names((hints) => hints.readOnlyHint === true), Object.keys(READ_ONLY).sort());
  // The rule of Codex for the other tools: both hints count as true when they are missing.
  assert.deepEqual(names((hints) => !hints.readOnlyHint && hints.destructiveHint === false && hints.openWorldHint === false), ONLY_ADDS);
});

test('the read-only tools leave the state of the player as it is', async () => {
  const env = createEnv();
  const { sessionId } = (await openAdventure(env)).game.adventure!;
  const { task_id } = await tool(env, 'anify_generate_adventure_image', { adventure_session_id: sessionId, summary: 'A grove.', prompt: 'A grove.' });
  // Every commit raises the version, also one that stores only a receipt.
  const before = await state(env);
  for (const [name, args] of Object.entries(READ_ONLY)) {
    await tool(env, name, name === 'anify_adventure_media_status' ? { task_id } : { ...args });
    assert.deepEqual(await state(env), before, name);
  }
  await tool(env, 'anify_begin_operation');
  assert.equal((await state(env)).version, before.version + 1);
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
  assert.equal(full.headers.get('access-control-allow-origin'), '*', 'Studio reads these files from another host');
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
  assert.deepEqual((await get('?language=en')).body.map(({ id, author }: { id: string; author: string }) => [id, author]), [['anthromyth', 'Anify']]);
  const { body } = await get('/anthromyth/metadata?language=en');
  assert.deepEqual([body.world.id, body.author, body.defaultAreaId, body.characterAffection.lynn_tale], ['anthromyth', 'Anify', 'town-market-bakery', { level: 6, progress: 0 }]);
  assert.equal(body.characters[0].characterId, 'lynn');
  assert.equal((await tool(env, 'anify_get_context')).characters[0].characterId, 'lynn');
  for (const path of ['/missing/metadata']) assert.deepEqual(await get(path), { status: 404, body: { error: 'World not found' } });
  assert.deepEqual(await get('', createEnv({ worldData: new MemoryKV({}) })), { status: 200, body: [] });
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

test('the catalog is searched by the words of Chinese and English, and every word must be there', async () => {
  const world = anthromyth();
  const [potion, sword] = [world.items.find(({ id }) => id === 'healing-potion')!, world.equipment[0]!];
  world.items = [
    { ...potion, id: 'fire-scroll', name: '火焰卷轴', description: '燃起大火。' },
    { ...potion, id: 'potion', name: '治疗药水', description: '恢复生命的药水。' },
  ];
  world.equipment = [{ ...sword, id: 'iron-sword', name: '铁剑', description: 'A reliable iron blade.' }, { ...sword, id: 'fire-sword', name: '火焰剑', description: '发光的剑。' }];
  const env = createEnv({ world });
  const found = async (catalog_query: string) => (await tool(env, 'anify_get_context', { catalog_query })).catalog_matches.map(({ id }: { id: string }) => id);
  for (const [query, ids] of [
    ['治疗的药水', ['potion']], ['治疗药水', ['potion']], ['剑', ['iron-sword', 'fire-sword']], ['剑？', ['iron-sword', 'fire-sword']], ['铁剑', ['iron-sword']],
    ['火焰剑', ['fire-sword', 'fire-scroll']], ['火焰 剑', ['fire-sword']], ['治疗卷轴', []], ['盾', []], ['的', ['potion', 'fire-sword']],
    ['Iron sword', ['iron-sword']], ['iron-sword', ['iron-sword']], ['reliable blade', ['iron-sword']], ['iron shield', []], ['？！', []],
  ] as const) assert.deepEqual(await found(query), ids, query);
});

test('anify_get_context names the enemies of the current area only, and none where nothing is met', async () => {
  const world = anthromyth();
  world.enemies!.push({ ...world.enemies![0]!, id: 'crab' });
  world.areas.push({ ...world.areas.find(({ id }) => id === PASSAGE)!, id: 'marsh', encounterEnemyIds: ['crab'] });
  const env = createEnv({ world });
  const met = async (area_id: string) => (await tool(env, 'anify_get_context', { area_id })).active_area.encounterEnemyIds;
  assert.deepEqual([await met('marsh'), await met(PASSAGE), await met('town-market-bakery')], [['crab'], [WOLF], []]);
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
