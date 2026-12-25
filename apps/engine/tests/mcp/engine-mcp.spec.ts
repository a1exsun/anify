import { promptDatabaseFixture, promptValues, promptDocuments } from '../helpers/prompt-fixture.ts';
import { readUserState, runOperationStage } from '../../worker/operation-store.ts';
import assert from 'node:assert/strict';
import test, { after, mock } from 'node:test';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

import { handleRequest } from '../../worker/index.ts';
import { adventureMediaStatus, generateAdventureMedia } from '../../worker/adventure-media.ts';
import { verifyMediaAsset } from '../../worker/media-assets.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';
import type { CanonicalSaveRecord } from '../../worker/canonical-save.ts';
import { ENGINE_MCP_CONTRACT_VERSION } from '../../worker/contract.ts';
import { userStateNamespace } from '../helpers/user-state-fixture.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { initializeCanonicalGame } from '../../worker/game-runtime.ts';

const TEST_TOKEN = 'local-e2e-token';

// Exercise the real Firebase JWT verifier for admin requests without network access.
const adminKeys = await generateKeyPair('RS256');
const adminJwk = { ...await exportJWK(adminKeys.publicKey), kid: 'admin-test-key', alg: 'RS256', use: 'sig' };
const ADMIN_TOKEN = await new SignJWT({ email: 'admin@test.invalid', email_verified: true })
  .setProtectedHeader({ alg: 'RS256', kid: 'admin-test-key' }).setSubject('e2e-user')
  .setIssuer('https://securetoken.google.com/anify-oiy-ai').setAudience('anify-oiy-ai')
  .setIssuedAt().setExpirationTime('1h').sign(adminKeys.privateKey);
const originalFetch = globalThis.fetch;
const jwksMock = mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com') return Response.json({ keys: [adminJwk] });
  return originalFetch(input, init);
});
after(() => jwksMock.mock.restore());

test('health exposes the exact MCP contract version used by deployment smoke tests', async () => {
  const response = await handleRequest(new Request('https://engine.test/health'), createEnv());

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: 'ok',
    service: 'anify-engine-mcp',
    contract_version: ENGINE_MCP_CONTRACT_VERSION,
  });
});

test('Engine MCP accepts only a Firebase bearer and does not expose its own OAuth server', async () => {
  const env = createEnv();
  const unauthorized = await handleRequest(new Request('https://engine.test/mcp'), env);
  assert.equal(unauthorized.status, 401);
  assert.match(
    unauthorized.headers.get('www-authenticate') ?? '',
    /Bearer realm="Anify Engine MCP"/,
  );
  assert.doesNotMatch(unauthorized.headers.get('www-authenticate') ?? '', /resource_metadata/u);

  for (const path of [
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
    '/authorize',
    '/register',
    '/token',
  ]) {
    const response = await handleRequest(new Request(`https://engine.test${path}`), env);
    assert.equal(response.status, 404, `${path} should be owned only by Anify Web`);
  }
});

test('Engine does not expose the retired global Memory REST API', async () => {
  const env = createEnv();
  for (const path of [
    '/api/v1/memories',
    '/api/v1/memories/memory-1',
    '/api/v1/memories/memory-1/favorite',
    '/api/v1/memories/memory-1/read',
  ]) {
    const response = await handleRequest(new Request(`https://engine.test${path}`), env);
    assert.equal(response.status, 404, `${path} must not expose global world memory state`);
    assert.deepEqual(await response.json(), { error: 'Not found.' });
  }
});

test('Engine does not expose the retired /player/reset path', async () => {
  const response = await handleRequest(new Request('https://engine.test/api/v1/player/reset', {
    method: 'POST',
    headers: { authorization: `Bearer ${TEST_TOKEN}` },
  }), createEnv());

  assert.equal(response.status, 404);
});

test('MCP tools list exposes the minimal coarse-grained Engine API and conditional resolution contract', async () => {
  const body = await callMcp(createEnv(), { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const tools = body.result.tools as Array<{
    name: string;
    description: string;
    inputSchema: {
      properties: Record<string, any>;
      required?: string[];
      oneOf?: Array<Record<string, any>>;
      additionalProperties?: boolean;
    };
  }>;
  assert.deepEqual(tools.map((tool) => tool.name), [
    'anify_prompt_get',
    'anify_auth_status',
    'anify_begin_operation',
    'anify_pending_turn_get',
    'anify_save_initialize',
    'anify_save_get',
    'anify_start_adventure',
    'anify_get_context',
    'anify_generate_adventure_image',
    'anify_generate_adventure_video',
    'anify_adventure_media_status',
    'roll_check',
    'anify_apply_gm_resolution',
    'anify_game_action',
    'anify_memory_remember',
    'anify_memory_search',
  ]);
  const getContext = tools.find((tool) => tool.name === 'anify_get_context');
  assert.deepEqual(getContext?.inputSchema.properties.catalog_query, {
    type: 'string',
    minLength: 1,
    maxLength: 120,
  });
  const startAdventure = tools.find((tool) => tool.name === 'anify_start_adventure');
  assert.deepEqual(startAdventure?.inputSchema.oneOf, [
    {
      properties: { session_intent: { const: 'new' } },
      required: ['area_id'],
    },
    {
      properties: { session_intent: { const: 'resume' } },
      not: {
        anyOf: [
          { required: ['area_id'] },
          { required: ['gm_thread_id'] },
        ],
      },
    },
  ]);
  const roll = tools.find((tool) => tool.name === 'roll_check');
  assert.deepEqual(roll?.inputSchema.required, ['adventure_session_id', 'revision', 'dc', 'action', 'ability', 'stakes']);
  assert.equal(roll?.inputSchema.additionalProperties, false);
  const applyResolution = tools.find((tool) => tool.name === 'anify_apply_gm_resolution');
  assert.match(applyResolution?.description ?? '', /Engine binds the canonical pending revision and rule delta/);
  assert.equal(Object.hasOwn(applyResolution?.inputSchema.properties ?? {}, 'turn_entry'), false);
  assert.equal(Object.hasOwn(applyResolution?.inputSchema.properties.resolution.properties ?? {}, 'revision'), false);
  assert.equal(Object.hasOwn(applyResolution?.inputSchema.properties.resolution.properties ?? {}, 'ruleDelta'), false);
  assert.equal(Object.hasOwn(applyResolution?.inputSchema.properties ?? {}, 'resolution_packet'), false);
  assert.deepEqual(applyResolution?.inputSchema.properties.resolution.properties.flags, {
    type: 'array',
    items: { type: 'string', minLength: 1 },
    uniqueItems: true,
  });
  assert.deepEqual(applyResolution?.inputSchema.properties.resolution.properties.items, {
    description:
      'Inventory items justified by this resolution. Catalog items need itemId and quantity only; new narrative items also require name and may include description and icon.',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        itemId: { type: 'string', minLength: 1 },
        quantity: { type: 'integer', minimum: 1 },
        name: { type: 'string', minLength: 1 },
        description: { type: 'string', minLength: 1 },
        icon: { type: 'string', minLength: 1 },
      },
      required: ['itemId', 'quantity'],
      additionalProperties: false,
    },
  });
  const questOfferSchema = applyResolution?.inputSchema.properties.resolution.properties.questOffers;
  assert.deepEqual(questOfferSchema.items.required, ['id', 'name', 'description', 'completionConditions']);
  assert.equal(questOfferSchema.items.properties.completionConditions.minItems, 1);
  assert.equal(questOfferSchema.items.properties.id.pattern, '^[a-z0-9]+(?:-[a-z0-9]+)*$');
  assert.equal(questOfferSchema.items.additionalProperties, false);
  assert.deepEqual(questOfferSchema.items.properties.rewards, {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['exp', 'gold', 'item', 'equipment', 'skill'] },
        id: { type: 'string', minLength: 1 },
        amount: { type: 'integer', minimum: 1 },
      },
      required: ['type', 'amount'],
      additionalProperties: false,
    },
  });
  assert.deepEqual(applyResolution?.inputSchema.properties.resolution.properties.battle, {
    type: 'object',
    properties: {
      enemyId: { type: 'string', minLength: 1 },
    },
    required: ['enemyId'],
    additionalProperties: false,
  });
  assert.deepEqual(applyResolution?.inputSchema.properties.resolution.properties.adventureEnd, {
    type: 'object',
    properties: {
      reason: {
        type: 'string',
        enum: ['completed', 'death'],
      },
      destinationAreaId: { type: 'string', minLength: 1 },
      flagsSet: {
        type: 'array',
        items: { type: 'string', minLength: 1 },
        uniqueItems: true,
      },
    },
    required: ['reason'],
    additionalProperties: false,
  });
  assert.deepEqual(
    applyResolution?.inputSchema.properties.resolution.properties.gold,
    { type: 'integer', minimum: 1, maximum: 999999 },
  );
});

test('GET /r2 serves the exact canonical R2 object key', async () => {
  const response = await handleRequest(
    new Request('https://engine.test/r2/intro/immersive-1.png'),
    createEnv({
      gsAssets: new MemoryR2(['intro/immersive-1.png']) as unknown as R2Bucket,
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.equal(await response.text(), 'intro/immersive-1.png');
});

test('R2 gateway answers byte ranges so browsers can stream media', async () => {
  const env = createEnv({ gsAssets: new MemoryR2(['intro/gen-1.mp4']) as unknown as R2Bucket });
  const request = (range?: string) => handleRequest(new Request('https://engine.test/r2/intro/gen-1.mp4', { headers: range ? { range } : {} }), env);
  for (const [range, contentRange, text] of [['bytes=0-4', 'bytes 0-4/15', 'intro'], ['bytes=6-', 'bytes 6-14/15', 'gen-1.mp4'], ['bytes=-3', 'bytes 12-14/15', 'mp4']]) {
    const response = await request(range);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), contentRange);
    assert.equal(await response.text(), text);
  }
  const full = await request();
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal(full.headers.get('content-range'), null);
  assert.equal(await full.text(), 'intro/gen-1.mp4');
});

test('R2 gateway decodes URL filenames once and rejects malformed encoding', async () => {
  for (const filename of ['hall with space.png', '场景.png', 'literal%20name.png']) {
    const key = `gs/${filename}`;
    const env = createEnv({ gsAssets: new MemoryR2([key]) as unknown as R2Bucket });
    const response = await handleRequest(new Request(`https://engine.test/r2/gs/${encodeURIComponent(filename)}`), env);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), key);
  }
  const invalid = await handleRequest(new Request('https://engine.test/r2/gs/%E0%A4%A.png'), createEnv({ gsAssets: new MemoryR2([]) as unknown as R2Bucket }));
  assert.equal(invalid.status, 400);
});

test('GET /api/v1/worlds/:worldId/metadata exposes world metadata for local frontend clients', async () => {
  const response = await handleRequest(
    new Request('https://engine.test/api/v1/worlds/anthromyth/metadata?language=en'),
    createEnv(),
  );

  assert.equal(response.status, 200);
  const body = await response.json() as WorldMetadata & { defaultAreaId: string; characterAffection: Record<string, { level: number; progress: number }> };
  assert.equal(body.world.id, 'anthromyth');
  assert.equal(body.defaultAreaId, 'town-market-bakery');
  assert.deepEqual(body.characterAffection.lynn_tale, { level: 6, progress: 0 });
  assert.ok(body.areas.length > 0);
  assert.equal(body.characters.find(({ id }) => id === 'lynn_tale')?.codexPluginId, 'anify-lynn');
});

test('world catalog routes list canonical summaries and reject missing or malformed KV data', async () => {
  const env = createEnv();
  const listResponse = await handleRequest(
    new Request('https://engine.test/api/v1/worlds?language=en'),
    env,
  );
  assert.equal(listResponse.status, 200);
  const worlds = await listResponse.json() as Array<{ id: string }>;
  assert.deepEqual(worlds.map(({ id }) => id), ['anthromyth']);

  const worldResponse = await handleRequest(
    new Request('https://engine.test/api/v1/worlds/anthromyth?language=en'),
    env,
  );
  assert.equal(worldResponse.status, 200);
  assert.equal((await worldResponse.json() as { id: string }).id, 'anthromyth');

  for (const path of [
    '/api/v1/worlds/missing',
    '/api/v1/worlds/missing/metadata',
  ]) {
    const response = await handleRequest(new Request(`https://engine.test${path}`), env);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'World not found' });
  }

  const empty = createEnv({ worldData: new MemoryKV({ ...promptValues, 'worlds:index': '["anthromyth"]' }) as unknown as KVNamespace });
  const emptyResponse = await handleRequest(new Request('https://engine.test/api/v1/worlds'), empty);
  assert.equal(emptyResponse.status, 200);
  assert.deepEqual(await emptyResponse.json(), []);
});

test('save read failures report unavailability without claiming corruption or deleting the save', async () => {
  const env = createEnv();
  const headers = { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': 'read-recovery-create' };
  await handleRequest(new Request('https://engine.test/api/v1/player/save', {
    method: 'POST', headers, body: JSON.stringify({ name: 'Recovery', worldId: 'anthromyth', language: 'en' }),
  }), env);
  const stub = env.USER_STATE.getByName('e2e-user');
  const read = stub.getSnapshotJson.bind(stub);
  stub.getSnapshotJson = async () => { throw new Error('WebSocket connection failed.'); };
  const unavailable = await handleRequest(new Request('https://engine.test/api/v1/player/save', { headers }), env);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'save_read_failed' });
  stub.getSnapshotJson = read;
  const recovered = await handleRequest(new Request('https://engine.test/api/v1/player/save', { headers }), env);
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json() as any).record.profile.name, 'Recovery');
});

test('POST /api/v1/player/save persists the initialized Engine-owned player profile', async () => {
  const env = createEnv();
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json',
    'idempotency-key': 'player-save-create',
  };
  const response = await handleRequest(
    new Request('https://engine.test/api/v1/player/save', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: '  Mira  ', worldId: 'anthromyth', language: 'en' }),
    }),
    env,
  );

  assert.equal(response.status, 200);
  const created = await response.json() as any;
  assert.equal(created.initialized, true);
  assert.equal(created.record.game.characterStats.levelProgress, 0);
  assert.deepEqual(created.record.profile, {
    isInitialized: true,
    name: 'Mira',
    profession: '',
    gender: '',
    other: '',
  });
  assert.deepEqual(created.record.game.questStatuses, {});

  const loadedResponse = await handleRequest(
    new Request('https://engine.test/api/v1/player/save', { headers }),
    env,
  );
  assert.equal(loadedResponse.status, 200);
  const loaded = await loadedResponse.json() as any;
  assert.equal(loaded.record.profile.name, 'Mira');
  assert.deepEqual(loaded.record.game.questStatuses, {});
});

test('POST /api/v1/player/save rejects a missing player name', async () => {
  const response = await handleRequest(
    new Request('https://engine.test/api/v1/player/save', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        'content-type': 'application/json',
        'idempotency-key': 'player-save-invalid',
      },
      body: JSON.stringify({ worldId: 'anthromyth', language: 'en' }),
    }),
    createEnv(),
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_name' });
});

test('admin PUT replaces the complete owned save and clears pending state', async () => {
  const env = createEnv();
  allowAdminSaveAccess(env);
  const headers = { authorization: `Bearer ${ADMIN_TOKEN}` };
  await initializeActiveAdventure(env);
  await callTool(env, 'roll_check', {
    operation_id: 'admin-replace-pending',
    action: 'Inspect the tracks',
    actor: 'Mira',
    ability: 'INT(Investigation)',
    dc: 12,
    stakes: 'Find the trail.',
  });

  const loadedResponse = await handleRequest(
    new Request('https://engine.test/api/v1/player/save', { headers }),
    env,
  );
  const loaded = await loadedResponse.json() as any;
  loaded.record.profile.name = 'Admin Mira';
  loaded.record.game.player.gold = 321;

  const replacedResponse = await handleRequest(
    new Request('https://engine.test/api/v1/admin/players/e2e-user/save', {
      method: 'PUT',
      headers: {
        ...headers,
        'content-type': 'application/json',
        'idempotency-key': 'admin-save-replace',
      },
      body: JSON.stringify({ record: loaded.record, expectedVersion: (await readUserState(env.USER_STATE, 'e2e-user')).version }),
    }),
    env,
  );

  assert.equal(replacedResponse.status, 200);
  const replaced = await replacedResponse.json() as any;
  assert.equal(replaced.record.profile.name, 'Admin Mira');
  assert.equal(replaced.record.game.player.gold, 321);
  assert.equal(typeof replaced.record.game.characterStats.attack, 'number');

  const snapshot = JSON.parse(
    await env.USER_STATE.getByName('e2e-user').getSnapshotJson(),
  ) as UserStateSnapshot;
  assert.equal(snapshot.pending, null);
  assert.equal(snapshot.save?.profile.name, 'Admin Mira');
  assert.equal(snapshot.save?.game.player.gold, 321);
  assert.equal(Object.hasOwn(snapshot.save?.game ?? {}, 'characterStats'), false);
  assert.equal(Object.hasOwn(snapshot.save?.game ?? {}, 'questStatuses'), false);
  assert.equal(Object.hasOwn(snapshot.save?.game ?? {}, 'mediaUnlocked'), false);
});

test('admin PUT rejects records owned by another user', async () => {
  const env = createEnv();
  allowAdminSaveAccess(env);
  const headers = { authorization: `Bearer ${ADMIN_TOKEN}` };
  await initializeActiveAdventure(env);
  const loaded = await (
    await handleRequest(new Request('https://engine.test/api/v1/player/save', { headers }), env)
  ).json() as any;
  loaded.record.uid = 'another-user';

  const response = await handleRequest(
    new Request('https://engine.test/api/v1/admin/players/e2e-user/save', {
      method: 'PUT',
      headers: {
        ...headers,
        'content-type': 'application/json',
        'idempotency-key': 'admin-save-wrong-owner',
      },
      body: JSON.stringify({ record: loaded.record, expectedVersion: (await readUserState(env.USER_STATE, 'e2e-user')).version }),
    }),
    env,
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'save_owner_mismatch' });
});

test('player save lifecycle exposes canonical summaries and one authenticated delete path', async () => {
  const env = createEnv();
  const headers = { authorization: `Bearer ${TEST_TOKEN}` };

  const emptySave = await handleRequest(
    new Request('https://engine.test/api/v1/player/save', { headers }),
    env,
  );
  assert.deepEqual(await emptySave.json(), { initialized: false, record: null });

  await initializeActiveAdventure(env);

  const missingKey = await handleRequest(new Request('https://engine.test/api/v1/player/save', {
    method: 'DELETE',
    headers,
  }), env);
  assert.equal(missingKey.status, 400);
  assert.deepEqual(await missingKey.json(), { error: 'invalid_idempotency_key' });

  const deleted = await handleRequest(new Request('https://engine.test/api/v1/player/save', {
    method: 'DELETE',
    headers: { ...headers, 'idempotency-key': 'delete-save' },
  }), env);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { initialized: false, record: null });
});

test('DELETE /api/v1/player/save purges canonical state, memories, and operation receipts', async () => {
  const env = createEnv();
  const headers = { authorization: `Bearer ${TEST_TOKEN}` };
  await initializeActiveAdventure(env);
  await callTool(env, 'anify_memory_remember', {
    operation_id: 'reset-memory',
    character: 'Lynn',
    memory: 'Mira likes quiet tea.',
  });
  await callTool(env, 'roll_check', {
    operation_id: 'reset-pending-turn',
    action: 'Inspect the tracks',
    actor: 'Mira',
    ability: 'INT(Investigation)',
    dc: 12,
    stakes: 'Find the trail before the mist closes in.',
  });

  const stub = env.USER_STATE.getByName('e2e-user');
  const before = JSON.parse(await stub.getSnapshotJson()) as UserStateSnapshot;
  assert.ok(before.save);
  assert.equal(before.pending?.kind, 'resolution');
  assert.equal(JSON.parse(await stub.getCharacterMemories('Lynn')).length, 1);
  assert.notEqual(await stub.getReceiptJson('setup-turn', 'save-initialize'), null);
  assert.notEqual(await stub.getReceiptJson('reset-memory', 'memory-remember-Lynn'), null);
  assert.notEqual(await stub.getReceiptJson('reset-pending-turn', 'roll-check'), null);

  const deleted = await handleRequest(new Request('https://engine.test/api/v1/player/save', {
    method: 'DELETE',
    headers: { ...headers, 'idempotency-key': 'delete-all-user-state' },
  }), env);
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { initialized: false, record: null });

  const after = JSON.parse(await stub.getSnapshotJson()) as UserStateSnapshot;
  assert.equal(after.save, null);
  assert.equal(after.pending, null);
  assert.deepEqual(JSON.parse(await stub.getCharacterMemories('Lynn')), []);
  assert.equal(await stub.getReceiptJson('setup-turn', 'save-initialize'), null);
  assert.equal(await stub.getReceiptJson('reset-memory', 'memory-remember-Lynn'), null);
  assert.equal(await stub.getReceiptJson('reset-pending-turn', 'roll-check'), null);

  const searched = await callTool(env, 'anify_memory_search', { character: 'Lynn', query: '' });
  assert.deepEqual(searched.result.structuredContent.memories, []);
});

test('player mutation routes reject malformed requests before touching canonical state', async () => {
  const env = createEnv();
  const headers = {
    authorization: `Bearer ${TEST_TOKEN}`,
    'content-type': 'application/json',
  };

  for (const [path, body, expected] of [
    ['/save', '{', { error: 'invalid_json_body' }],
    ['/action', '{', { error: 'invalid_json_body' }],
    ['/action', '{}', { error: 'missing_command' }],
    ['/world', '{', { error: 'invalid_json_body' }],
    ['/world', '{}', { error: 'missing_world_id' }],
  ] as const) {
    const response = await handleRequest(new Request(`https://engine.test/api/v1/player${path}`, {
      method: 'POST',
      headers,
      body,
    }), env);
    assert.equal(response.status, 400, path);
    assert.deepEqual(await response.json(), expected);
  }

  for (const [path, body] of [
    ['/action', { command: 'inventory.show' }],
    ['/world', { worldId: 'anthromyth', language: 'en' }],
  ] as const) {
    const missingKey = await handleRequest(new Request(`https://engine.test/api/v1/player${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }), env);
    assert.equal(missingKey.status, 400);
    assert.deepEqual(await missingKey.json(), { error: 'invalid_idempotency_key' });

    const uninitialized = await handleRequest(new Request(`https://engine.test/api/v1/player${path}`, {
      method: 'POST',
      headers: { ...headers, 'idempotency-key': `uninitialized-${path.slice(1)}` },
      body: JSON.stringify(body),
    }), env);
    assert.equal(uninitialized.status, 409);
    assert.equal((await uninitialized.json() as any).data.errorCode, 'E_SAVE_NOT_INITIALIZED');
  }

  await callTool(env, 'anify_save_initialize', {
    operation_id: 'world-load-setup',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
  });
  const loadedWorld = await handleRequest(new Request('https://engine.test/api/v1/player/world', {
    method: 'POST',
    headers: { ...headers, 'idempotency-key': 'load-anthromyth' },
    body: JSON.stringify({ worldId: 'anthromyth', language: 'en' }),
  }), env);
  assert.equal(loadedWorld.status, 200);
  const loaded = await loadedWorld.json() as any;
  assert.equal(loaded.success, true);
  assert.equal(loaded.data.worldLoaded, 'anthromyth');
  assert.equal(loaded.data.save.language, 'en');
});

test('adventure media MCP queues tasks scoped to the authenticated user without changing player state', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const args = { adventure_session_id: before.save!.game.adventure!.sessionId, summary: '雾气笼罩着水晶林地。', prompt: 'Silver mist drifts across a moonlit grove.' };
  const callsBefore = jwksMock.mock.callCount();
  for (const kind of ['image', 'video']) {
    const result = await callTool(env, `anify_generate_adventure_${kind}`, args);
    const media = result.result.structuredContent;
    assert.deepEqual(media, { task_id: media.task_id, kind, status: 'queued', summary: args.summary, prompt: args.prompt, url: null, error: null });
    const status = await callTool(env, 'anify_adventure_media_status', { task_id: media.task_id });
    assert.deepEqual(status.result.structuredContent, media);
    assert.equal(await env.ADVENTURE_MEDIA!.getByName('another-user').get(media.task_id), null);
  }
  assert.equal(jwksMock.mock.callCount(), callsBefore);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
});

test('adventure media MCP rejects missing saves, stale sessions and invalid input', async () => {
  const env = createEnv();
  const args = { adventure_session_id: 'stale-session', summary: 'Scene', prompt: 'Visual scene' };
  await assert.rejects(callTool(env, 'anify_generate_adventure_image', args), /active adventure/);
  await initializeActiveAdventure(env);
  const state = await readUserState(env.USER_STATE, 'e2e-user');
  for (const kind of ['image', 'video']) {
    const name = `anify_generate_adventure_${kind}`;
    await assert.rejects(callTool(env, name, args), /session does not match/);
    const valid = { ...args, adventure_session_id: state.save!.game.adventure!.sessionId };
    for (const invalid of [{ ...valid, summary: ' ' }, { ...valid, prompt: 42 }, { ...valid, prompt: 'x'.repeat(8001) }, { ...valid, uid: 'another-user' }, { ...valid, summary: undefined }]) {
      await assert.rejects(callTool(env, name, invalid), /Invalid adventure media|Unsupported adventure media/);
    }
    const unauthorized = await handleRequest(new Request('https://engine.test/mcp', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: valid } }),
    }), env);
    assert.equal(unauthorized.status, 401);
  }
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), state);
});

test('retired player summary and media REST routes are absent', async () => {
  for (const [method, path] of [['GET', '/summary'], ['POST', '/image'], ['POST', '/video'], ['GET', '/image/task'], ['GET', '/video/task']]) {
    const response = await handleRequest(new Request(`https://engine.test/api/v1/player${path}`, {
      method, headers: { authorization: `Bearer ${TEST_TOKEN}` },
    }), createEnv());
    assert.equal(response.status, 404);
  }
});

test('canonical save initialization and adventure start share one record', async () => {
  const env = createEnv();
  await callTool(env, 'anify_save_initialize', {
    operation_id: 'setup-turn',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
  });

  const body = await callTool(env, 'anify_start_adventure', {
    operation_id: 'setup-turn',
    session_intent: 'new',
    area_id: 'market-servants-passage',
    gm_thread_id: 'gm-thread-1',
  });
  const structured = body.result.structuredContent;
  assert.equal(structured.started, true);
  assert.equal(structured.context.world_id, 'anthromyth');
  assert.equal(structured.context.language, 'zh');
  assert.equal(typeof structured.context.world.defaultAreaId, 'string');
  assert.equal(structured.context.active_area.type, 'adventure');
  assert.equal(structured.save.schema_version, 'anify-save-v2');
  assert.equal(structured.save.game.adventure.phase, 'opening');
  assert.equal(structured.save.game.adventure.gmThreadId, 'gm-thread-1');
  assert.equal(typeof structured.save.game.adventure.sessionId, 'string');
  assert.equal(structured.save.game.currentAreaId, 'market-servants-passage');

  const loaded = await callTool(env, 'anify_save_get', {});
  assert.equal(
    loaded.result.structuredContent.save.game.adventure.sessionId,
    structured.save.game.adventure.sessionId,
  );
  assert.equal(loaded.result.structuredContent.save.game.worldId, 'anthromyth');
});

test('Shell binds a new adventure even when the model omits gm_thread_id', async () => {
  const env = createEnv();
  await callTool(env, 'anify_save_initialize', { operation_id: 'setup', name: 'Mira', profession: 'Ranger', gender: 'Female' });
  const args = { operation_id: 'start', session_intent: 'new', area_id: 'market-servants-passage' };
  await assert.rejects(callTool(env, 'anify_start_adventure', { ...args, gm_thread_id: 'gm:invented' }, 'start', 'gm:actual'), /does not match/);
  await assert.rejects(callTool(env, 'anify_start_adventure', args, 'start', 'character:wrong'), /Invalid Shell GM thread/);
  const started = await callTool(env, 'anify_start_adventure', args, 'start', 'gm:actual');
  assert.equal(started.result.structuredContent.adventure.gmThreadId, 'gm:actual');
  const replay = await callTool(env, 'anify_start_adventure', args, 'start', 'gm:actual');
  assert.deepEqual(replay, started);
  await assert.rejects(callTool(env, 'anify_start_adventure', args, 'start', 'gm:another'), /different arguments/);
});

test('Shell resumes and binds an unbound adventure without resetting its progress or replacing a binding', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = (await readUserState(env.USER_STATE, 'e2e-user')).save!.game.adventure!;
  assert.equal(before.gmThreadId, null);
  const resumed = await callTool(env, 'anify_start_adventure', { operation_id: 'resume', session_intent: 'resume' }, 'resume', 'gm:existing-history');
  assert.deepEqual(resumed.result.structuredContent.adventure, { ...before, gmThreadId: 'gm:existing-history' });
  assert.deepEqual((await readUserState(env.USER_STATE, 'e2e-user')).save!.game.adventure, { ...before, gmThreadId: 'gm:existing-history' });
  await assert.rejects(callTool(env, 'anify_start_adventure', { operation_id: 'wrong-resume', session_intent: 'resume' }, 'wrong-resume', 'gm:replacement'), /does not match/);
  const nativeResume = await callTool(env, 'anify_start_adventure', { operation_id: 'native-resume', session_intent: 'resume' });
  assert.equal(nativeResume.result.structuredContent.adventure.gmThreadId, 'gm:existing-history');
});

test('anify_get_context searches canonical item and equipment ids without exposing the full catalog', async () => {
  const env = createEnv();
  const itemContext = await callTool(env, 'anify_get_context', { catalog_query: 'healing potion' });
  assert.deepEqual(itemContext.result.structuredContent.catalog_matches, [
    {
      id: 'healing-potion',
      name: 'Healing Potion',
      description: 'Restores health.',
      rarity: 'common',
      type: 'consumable',
      kind: 'item',
    },
  ]);

  const equipmentContext = await callTool(env, 'anify_get_context', { catalog_query: 'iron sword' });
  assert.deepEqual(equipmentContext.result.structuredContent.catalog_matches, [
    {
      id: 'iron-sword',
      name: 'Iron Sword',
      description: 'A reliable iron blade.',
      type: 'weapon',
      rarity: 'common',
      kind: 'equipment',
    },
  ]);

  const ordinaryContext = await callTool(env, 'anify_get_context', {});
  assert.deepEqual(ordinaryContext.result.structuredContent.catalog_matches, []);
});

test('anify_start_adventure rejects an uninitialized canonical save', async () => {
  const body = await callMcpAllowError(createEnv(), {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_start_adventure',
      arguments: { operation_id: 'missing-save-turn', session_intent: 'new' },
    },
  });

  assert.match(body.error.message, /Canonical save is not initialized/);
});

test('anify_begin_operation returns a safe logical turn id', async () => {
  const body = await callTool(createEnv(), 'anify_begin_operation', {});
  assert.match(body.result.structuredContent.operation_id, /^[A-Za-z0-9._:-]{1,128}$/u);
});

test('roll_check validates bounds and resolves advantage rolls', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const body = await callTool(env, 'roll_check', {
    operation_id: 'roll-turn',
    action: 'Sneak past the sentry',
    actor: 'party',
    ability: 'DEX(Stealth)',
    advantage: 'advantage',
    dc: 15,
    modifier: 2,
    secret: false,
    stakes: 'Cross unseen or alert the sentry.',
  });
  const result = body.result.structuredContent;
  assert.equal(result.dc, 15);
  assert.equal(result.modifier, 2);
  assert.equal(result.advantage, 'advantage');
  assert.equal(result.rolls.length, 2);
  assert.ok(result.kept_roll >= 1 && result.kept_roll <= 20);
  assert.ok(['critical_success', 'success', 'failure', 'critical_failure'].includes(result.outcome));

  const invalid = await callMcpAllowError(createEnv(), {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'roll_check', arguments: { operation_id: 'invalid-roll', action: 'x', dc: 41 } },
  });
  assert.match(invalid.error.message, /dc must be between 1 and 40/);
});

test('roll_check retries replay the original result without rerolling', async () => {
  const env = { ...createEnv(), ANIFY_E2E_DICE_SEED: '424242' };
  await initializeActiveAdventure(env);
  const args = {
    operation_id: 'retry-roll',
    action: 'seeded probe',
    ability: 'INT(Investigation)',
    dc: 10,
    stakes: 'Learn whether the probe is stable.',
  };
  const first = await callTool(env, 'roll_check', args);
  const replay = await callTool(env, 'roll_check', args);
  assert.deepEqual(replay.result.structuredContent, first.result.structuredContent);
});

test('mcp trace lines are emitted only when ANIFY_ENABLE_MCP_TRACE is on', async () => {
  const captured: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => {
    captured.push(args.map(String).join(' '));
  };
  try {
    await callTool({ ...createEnv(), ANIFY_ENABLE_MCP_TRACE: '1' }, 'anify_auth_status', {});
    const traceLine = captured.find((line) => line.includes('anify_mcp_trace'));
    assert.ok(traceLine, 'expected a trace line when the flag is on');
    const parsed = JSON.parse(traceLine as string);
    assert.equal(parsed.anify_mcp_trace.tool, 'anify_auth_status');
    assert.equal(parsed.anify_mcp_trace.result.authenticated, true);
    assert.ok(typeof parsed.anify_mcp_trace.duration_ms === 'number');

    captured.length = 0;
    await callTool(createEnv(), 'anify_auth_status', {});
    assert.ok(
      !captured.some((line) => line.includes('anify_mcp_trace')),
      'trace must stay silent without the flag',
    );
  } finally {
    console.log = original;
  }
});

test('failed MCP tool calls emit one structured redacted diagnostic without request arguments', async () => {
  const captured: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    captured.push(args.map(String).join(' '));
  };
  try {
    const body = await callMcpAllowError(createEnv(), {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'roll_check',
        arguments: {
          operation_id: 'logged-failure',
          action: 'Expose sk-super-secret-provider-key',
          dc: 41,
        },
      },
    }, 'trusted-shell-operation');
    assert.equal(body.result.isError, true);
    assert.equal(body.result.structuredContent.error.code, 'GM_OPERATION_MISMATCH');
    assert.equal(body.result.structuredContent.error.next_step.arguments.operation_id, 'trusted-shell-operation');
  } finally {
    console.error = original;
  }

  assert.equal(captured.length, 1);
  const diagnostic = JSON.parse(captured[0] as string);
  assert.deepEqual(diagnostic, {
    code: 'ANIFY_MCP_CALL_FAILED',
    method: 'tools/call',
    tool: 'roll_check',
    operationId: 'trusted-shell-operation',
    errorName: 'GmResolutionRejected',
    message: 'This new action used a previous Shell run\'s operation_id. No check was rolled.',
  });
  assert.doesNotMatch(captured[0] as string, /super-secret|Expose|arguments/u);
});

test('combined roll_check keeps Engine-owned resolution state out of the model contract', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const body = await callTool(env, 'roll_check', {
    operation_id: 'resolve-turn',
    action: 'Search the crystal grove for tracks',
    ability: 'INT(Investigation)',
    dc: 12,
    stakes: 'Find the trail before it fades.',
  });
  const result = body.result.structuredContent;
  assert.equal(result.actionKind, 'investigate');
  assert.ok(result.ruleAdvice, 'ruleAdvice should be present');
  assert.equal(Object.hasOwn(result, 'resolution'), false);
  assert.equal(Object.hasOwn(result, 'resolution_packet'), false);
  assert.equal(Object.hasOwn(result, 'turn_entry'), false);

  const pending = await callTool(env, 'anify_pending_turn_get', {});
  assert.equal(pending.result.structuredContent.turn.kind, 'resolution');
  assert.equal(pending.result.structuredContent.turn.action_kind, 'investigate');
  assert.equal(Object.hasOwn(pending.result.structuredContent.turn, 'resolution'), false);
  assert.equal(Object.hasOwn(pending.result.structuredContent.turn, 'resolution_packet'), false);
});

test('combined roll_check does not classify forest as rest and recognizes a hostile rush', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const action = 'The corrupted forest wolf rushes through the outer door';
  const body = await callTool(env, 'roll_check', {
    operation_id: 'hostile-rush-turn',
    action,
    actor: 'Mira',
    ability: 'DEX(Acrobatics)',
    dc: 14,
    stakes: 'React before the wolf controls the doorway.',
  });

  assert.equal(body.result.structuredContent.actionKind, 'combat');
  assert.match(body.result.structuredContent.ruleAdvice, /combat/u);
});

test('a later Shell run can finish only the exact pending Engine operation', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const action = 'Fight the wolf at the ruined gate';
  await callTool(env, 'roll_check', {
    operation_id: 'shell-run-original',
    action,
    actor: 'Mira',
    ability: 'STR(Athletics)',
    dc: 12,
    stakes: 'Stop the wolf or lose control of the gate.',
  }, 'shell-run-original');

  const resumedCheckOperation = await callTool(env, 'anify_begin_operation', {}, 'shell-run-recovery');
  assert.equal(resumedCheckOperation.result.structuredContent.operation_id, 'shell-run-original');

  const forged = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'unrelated-old-run',
  }, 'shell-run-recovery');
  assert.equal(forged.result.isError, true);
  assert.match(forged.result.structuredContent.error.message, /does not match the trusted Shell operation/);
  assert.equal(forged.result.structuredContent.error.next_step.tool, 'anify_pending_turn_get');

  const repeatedRecoveryOperation = await callTool(env, 'anify_begin_operation', {}, 'shell-run-recovery');
  assert.equal(repeatedRecoveryOperation.result.structuredContent.operation_id, 'shell-run-original');

  const resumedResolutionOperation = await callTool(env, 'anify_begin_operation', {}, 'shell-run-finalizer');
  assert.equal(resumedResolutionOperation.result.structuredContent.operation_id, 'shell-run-original');
  const resolution = {
    type: 'adventure',
    narrative: 'The wolf is forced into the ruined gate choke point.',
    choices: [],
    battle: { enemyId: 'corrupted-forest-wolf' },
  };
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'shell-run-original',
    resolution,
  }, 'shell-run-finalizer');

  assert.equal(committed.result.structuredContent.save.game.resumeCheckpoint.stateNode, 'battle.await_action');
  assert.equal(committed.result.structuredContent.save.game.battleState.enemies[0].id, 'corrupted-forest-wolf');

  const repeatedFinalizerOperation = await callTool(env, 'anify_begin_operation', {}, 'shell-run-finalizer');
  assert.equal(repeatedFinalizerOperation.result.structuredContent.operation_id, 'shell-run-original');
  const replayed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'shell-run-original',
    resolution,
  }, 'shell-run-finalizer');
  assert.deepEqual(replayed.result.structuredContent, committed.result.structuredContent);
});

test('the one-time opening commits directly to the canonical save', async () => {
  const env = createEnv();
  await callTool(env, 'anify_save_initialize', {
    operation_id: 'opening-turn',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
    other: 'Keeps a silver compass.',
  });
  await callTool(env, 'anify_start_adventure', {
    operation_id: 'opening-turn',
    session_intent: 'new',
    area_id: 'market-servants-passage',
  });
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'opening-turn',
    resolution: {
      type: 'adventure',
      narrative: 'Mist gathers around the crystal grove.',
      choices: ['Follow the light', 'Inspect the tracks', 'Call to the sentry'],
    },
    gm_memory: ['The compass reacts to crystal mist.'],
  });
  const save = committed.result.structuredContent.save;
  assert.equal(save.game.adventure.phase, 'active');
  assert.deepEqual(save.gm_memory, ['The compass reacts to crystal mist.']);
  assert.equal(save.turn_log[0].schema_version, 'anify-turn-entry-v1');
  assert.equal(save.turn_log[0]._validation.valid, true);
  assert.equal(save.turn_log[0].turn, 1);
  const pending = await callTool(env, 'anify_pending_turn_get', {});
  assert.equal(pending.result.structuredContent.pending, false);
});

test('opening rejects serialized resolution objects and allows a corrected retry without advancing twice', async () => {
  const env = createEnv();
  const operation_id = 'opening-object-retry';
  await callTool(env, 'anify_save_initialize', {
    operation_id, name: 'Mira', profession: 'Ranger', gender: 'Female', other: 'Keeps a silver compass.',
  });
  await callTool(env, 'anify_start_adventure', {
    operation_id,
    session_intent: 'new',
    area_id: 'market-servants-passage',
  });
  const resolution = {
    type: 'adventure',
    narrative: 'Mist gathers at the passage entrance.',
    choices: ['Inspect the mist', 'Follow the path', 'Listen nearby'],
  };
  const invalid = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id,
    resolution: JSON.stringify(resolution),
  });
  assert.match(invalid.error.message, /resolution must be a JSON object/);
  const before = await callTool(env, 'anify_save_get', {});
  assert.equal(before.result.structuredContent.save.game.adventure.phase, 'opening');
  assert.equal(before.result.structuredContent.save.turn_log.length, 0);

  const corrected = await callTool(env, 'anify_apply_gm_resolution', { operation_id, resolution });
  assert.equal(corrected.result.structuredContent.save.game.adventure.phase, 'active');
  assert.equal(corrected.result.structuredContent.save.turn_log.length, 1);
});

test('opening cannot immediately end the adventure or bypass active-turn rules', async () => {
  const env = createEnv();
  const operation_id = 'opening-must-remain-active';
  await callTool(env, 'anify_save_initialize', { operation_id, name: 'Mira', profession: 'Ranger', gender: 'Female' });
  await callTool(env, 'anify_start_adventure', { operation_id, session_intent: 'new', area_id: 'market-servants-passage' });
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  for (const effects of [
    { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'crystal-outpost' } },
    { choices: [], battle: { enemyId: 'corrupted-forest-wolf' } },
    { choices: ['A', 'B', 'C'], gold: 100 },
  ]) {
    const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', {
      operation_id, resolution: { type: 'adventure', narrative: 'The party arrives.', ...effects },
    });
    assert.equal(rejected.result.isError, true);
    assert.equal(rejected.result.structuredContent.error.code, 'GM_OPENING_REQUIRED');
    assert.equal(rejected.result.structuredContent.error.next_step.tool, 'anify_apply_gm_resolution');
    assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  }
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id, resolution: { type: 'adventure', narrative: 'The party arrives.', choices: ['A', 'B', 'C'] },
  });
  assert.equal(committed.result.structuredContent.save.game.adventure.phase, 'active');
  assert.equal(committed.result.structuredContent.save.game.adventure.turnCount, 1);
});

test('setup rejections provide the selected canonical area and preserve the save for corrected retry', async () => {
  const env = createEnv();
  const operation_id = 'setup-recovery';
  await callTool(env, 'anify_save_initialize', { operation_id, name: 'Mira', profession: 'Ranger', gender: 'Female' });
  await callTool(env, 'anify_game_action', { operation_id: 'select-area', command: 'explore.enter market-servants-passage' });
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  for (const args of [
    { operation_id, session_intent: 'resume' },
    { operation_id, session_intent: 'new' },
    { operation_id, session_intent: 'new', area_id: 'display name instead of id' },
  ]) {
    const rejected = await callToolAllowError(env, 'anify_start_adventure', args);
    assert.equal(rejected.result.isError, true);
    assert.equal(rejected.result.structuredContent.error.code, 'GM_ADVENTURE_REQUIRED');
    assert.deepEqual(rejected.result.structuredContent.error.next_step.arguments, {
      operation_id, session_intent: 'new', area_id: 'market-servants-passage',
    });
    assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  }
  const started = await callTool(env, 'anify_start_adventure', {
    operation_id, session_intent: 'new', area_id: 'market-servants-passage',
  });
  assert.equal(started.result.structuredContent.adventure.phase, 'opening');
  const text = started.result.content[0].text;
  assert.ok(text.indexOf('"adventure"') < text.indexOf('"context"'));
  assert.ok(text.indexOf('"resumeCheckpoint"') < text.indexOf('"storyProgress"'));
});

test('anify_apply_gm_resolution rejects client-authored Engine resolution fields', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  await callTool(env, 'roll_check', {
    operation_id: 'packet-turn',
    action: 'Inspect the tracks',
    ability: 'INT(Investigation)',
    dc: 10,
    stakes: 'Identify where the tracks lead.',
  });
  const invalid = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: 'packet-turn',
        resolution: {
          type: 'adventure',
          revision: 999,
          ruleDelta: { player: { gold: 999_999 } },
          narrative: 'The tracks point toward the old gate.',
          choices: ['Follow them', 'Mark the trail', 'Return to camp'],
        },
      },
    },
  });
  assert.match(invalid.error.message, /Engine-owned fields: revision, ruleDelta/);
});

test('GM quest offers reject malformed rewards before persistence and valid offers accept through Browser actions', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  await callTool(env, 'roll_check', {
    operation_id: 'quest-offer-turn',
    action: 'Post a courier investigation quest',
    ability: 'INT(Investigation)',
    dc: 5,
    stakes: 'Turn the known evidence into a formal investigation.',
  });

  const invalid = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'quest-offer-turn',
    resolution: {
      type: 'adventure',
      narrative: 'Lynn drafts the investigation notice.',
      choices: ['Inspect the crawlway', 'Question a courier', 'Return to the courtyard'],
      questOffers: [{
        id: 'crystal-diversion',
        name: 'Crystal Diversion',
        description: 'Trace the courier diversion.',
        rewards: { exp: 25 },
      }],
    },
  });
  assert.match(invalid.error.message, /resolution\.questOffers\[0\]\.rewards must be an array/);
  const traced = [{ type: 'flag_set', target: 'crystal-diversion-traced' }];
  for (const [offer, message] of [
    [{ id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Trace it.' }, /completionConditions must list at least one condition/],
    [{ id: 'crystal diversion', name: 'Crystal Diversion', description: 'Trace it.', completionConditions: traced }, /id must be lowercase-hyphenated/],
    [{ id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Trace it.', completionConditions: traced, rewards: [{ type: 'item', id: 'invented-amulet', amount: 1 }] }, /reward item "invented-amulet" is not in the world item catalog/],
    [{ id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Trace it.', completionConditions: [{ type: 'enemy_defeated', target: 'invented-beast' }] }, /unknown enemy "invented-beast"/],
  ] as const) {
    const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', {
      operation_id: 'quest-offer-turn',
      resolution: { type: 'adventure', narrative: 'Lynn drafts the notice.', choices: ['A', 'B', 'C'], questOffers: [offer] },
    });
    assert.match(rejected.error?.message ?? rejected.result.structuredContent.error.message, message);
  }
  const unchanged = await callTool(env, 'anify_save_get', {});
  assert.deepEqual(unchanged.result.structuredContent.save.game.pendingQuestOffers, []);

  await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'quest-offer-turn',
    resolution: {
      type: 'adventure',
      narrative: 'Lynn posts the investigation notice.',
      choices: ['Inspect the crawlway', 'Question a courier', 'Return to the courtyard'],
      questOffers: [{
        id: 'crystal-diversion',
        name: 'Crystal Diversion',
        description: 'Trace the courier diversion.',
        category: 'side',
        objectives: [{ id: 'trace-route', description: 'Trace the next handoff mark.' }],
        rewards: [{ type: 'exp', amount: 25 }],
        completionConditions: [{ type: 'flag_set', target: 'crystal-diversion-traced' }],
      }],
    },
  });

  const response = await handleRequest(new Request('https://engine.test/api/v1/player/action', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${TEST_TOKEN}`,
      'content-type': 'application/json',
      'idempotency-key': 'accept-crystal-diversion',
    },
    body: JSON.stringify({ command: 'quest.offer-accept crystal-diversion' }),
  }), env);
  assert.equal(response.status, 200);
  const accepted = await response.json() as any;
  assert.equal(accepted.success, true);

  const loaded = await callTool(env, 'anify_save_get', {});
  const save = loaded.result.structuredContent.save.game;
  assert.deepEqual(save.pendingQuestOffers, []);
  assert.equal(save.dynamicQuests.activeQuestIds.includes('crystal-diversion'), true);
  assert.deepEqual(save.dynamicQuests.quests.find((quest: { id: string }) => quest.id === 'crystal-diversion')?.rewards, [
    { type: 'exp', amount: 25 },
  ]);

  await callTool(env, 'roll_check', {
    operation_id: 'quest-offer-repeat', action: 'Repost the notice', ability: 'CHA(Persuasion)', dc: 5, stakes: 'Spread the word.',
  });
  const repeated = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'quest-offer-repeat',
    resolution: {
      type: 'adventure', narrative: 'Lynn reposts the notice.', choices: ['A', 'B', 'C'],
      questOffers: [{ id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Again.', completionConditions: [{ type: 'flag_set', target: 'crystal-diversion-traced' }] }],
    },
  });
  assert.match(repeated.error?.message ?? repeated.result.structuredContent.error.message, /"crystal-diversion" is already offered, active, completed/);
  const completed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'quest-offer-repeat',
    resolution: { type: 'adventure', narrative: 'The handoff mark leads to the courier.', choices: ['A', 'B', 'C'], flags: ['crystal-diversion-traced'] },
  });
  const finished = completed.result.structuredContent.save.game;
  assert.deepEqual(finished.dynamicQuests.activeQuestIds, []);
  assert.deepEqual(finished.dynamicQuests.completedQuestIds, ['crystal-diversion']);
  assert.equal(finished.player.exp, save.player.exp + 25);
});

test('browser deterministic actions and MCP reads share the same canonical save', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const response = await handleRequest(new Request('https://engine.test/api/v1/player/action', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${TEST_TOKEN}`,
      'content-type': 'application/json',
      'idempotency-key': 'browser-action-1',
    },
    body: JSON.stringify({ command: 'inventory.drop return-scroll 1' }),
  }), env);
  assert.equal(response.status, 200);
  const action = await response.json() as any;
  assert.equal(action.success, true);

  const loaded = await callTool(env, 'anify_save_get', {});
  const inventory = loaded.result.structuredContent.save.game.inventory as Array<{
    itemId: string;
    quantity: number;
  }>;
  assert.ok(inventory.some((item) => item.itemId === 'return-scroll' && item.quantity === 99));
});

test('browser adventure entry updates currentAreaId before the GM starts the canonical session', async () => {
  const env = createEnv();
  await callTool(env, 'anify_save_initialize', {
    operation_id: 'browser-entry-setup',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
  });

  const response = await handleRequest(new Request('https://engine.test/api/v1/player/action', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${TEST_TOKEN}`,
      'content-type': 'application/json',
      'idempotency-key': 'browser-entry-action',
    },
    body: JSON.stringify({ command: 'explore.enter market-servants-passage' }),
  }), env);
  assert.equal(response.status, 200);
  const entered = await response.json() as any;
  assert.equal(entered.data.save.currentAreaId, 'market-servants-passage');
  assert.equal(entered.data.save.pendingAdventureOriginAreaId, 'town-market-bakery');
  assert.equal(entered.data.save.adventure, null);

  const started = await callTool(env, 'anify_start_adventure', {
    operation_id: 'browser-entry-start',
    session_intent: 'new',
    area_id: 'market-servants-passage',
    gm_thread_id: 'gm:browser-entry',
  });
  assert.equal(started.result.structuredContent.save.game.adventure.areaId, 'market-servants-passage');
  assert.equal(started.result.structuredContent.save.game.adventure.returnTownAreaId, 'town-market-bakery');
  assert.equal(started.result.structuredContent.save.game.pendingAdventureOriginAreaId, null);
});

test('anify_game_action rejects changed retries for the same operation stage', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  await callTool(env, 'anify_game_action', {
    operation_id: 'game-action-turn',
    command: 'inventory.drop return-scroll 1',
  });
  const changed = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_game_action',
      arguments: { operation_id: 'game-action-turn', command: 'inventory.drop return-scroll 2' },
    },
  });
  assert.match(changed.error.message, /different arguments/);
});

test('player APIs reject every direct location mutation command', async () => {
  const env = createEnv();
  await callTool(env, 'anify_save_initialize', {
    operation_id: 'location-guard-setup',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
  });

  for (const [operationId, command] of [
    ['location-guard-map', 'map.travel slit-of-light-forest'],
    ['location-guard-realm', 'map.enter anthromyth'],
    ['location-guard-state', 'state.set-area slit-of-light-forest'],
    ['location-guard-interact', 'explore.interact market-servants-passage'],
    ['location-guard-adventure', 'adventure.enter forest-narrow-passage-left'],
  ] as const) {
    const response = await callMcpAllowError(env, {
      jsonrpc: '2.0',
      id: operationId,
      method: 'tools/call',
      params: {
        name: 'anify_game_action',
        arguments: { operation_id: operationId, command },
      },
    });
    assert.match(response.error.message, /not available to players/);
  }

  const loaded = await callTool(env, 'anify_save_get', {});
  assert.equal(loaded.result.structuredContent.save.game.currentAreaId, 'town-market-bakery');
  assert.equal(loaded.result.structuredContent.save.game.adventure, null);
});

test('remote character memory tools store and search Engine user data', async () => {
  const env = createEnv();

  const remembered = await callTool(env, 'anify_memory_remember', {
    operation_id: 'memory-turn',
    character: 'Lynn',
    memory: 'Lynn promised to remember that Mira likes quiet tea.',
    source: 'test',
  });
  assert.equal(remembered.result.structuredContent.stored, true);

  const storedRaw = await env.USER_STATE.getByName('e2e-user').getCharacterMemories('Lynn');
  const stored = JSON.parse(storedRaw) as Array<{ character: string; memory: string; source: string }>;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].character, 'Lynn');
  assert.equal(stored[0].source, 'test');

  const replay = await callTool(env, 'anify_memory_remember', {
    operation_id: 'memory-turn',
    character: 'Lynn',
    memory: 'Lynn promised to remember that Mira likes quiet tea.',
    source: 'test',
  });
  assert.deepEqual(replay.result.structuredContent, remembered.result.structuredContent);
  assert.equal(JSON.parse(await env.USER_STATE.getByName('e2e-user').getCharacterMemories('Lynn')).length, 1);

  const body = await callTool(env, 'anify_memory_search', {
    character: 'Lynn',
    query: 'quiet tea',
  });
  const memories = body.result.structuredContent.memories;
  assert.equal(memories.length, 1);
  assert.match(memories[0].memory, /quiet tea/);
});

test('concurrent user mutations retry their SQLite compare-and-swap without losing data', async () => {
  const env = createEnv();
  await Promise.all([
    callTool(env, 'anify_memory_remember', {
      operation_id: 'parallel-memory-a',
      character: 'Lynn',
      memory: 'Mira prefers the eastern trail.',
    }),
    callTool(env, 'anify_memory_remember', {
      operation_id: 'parallel-memory-b',
      character: 'Lynn',
      memory: 'Mira carries a silver compass.',
    }),
  ]);

  const body = await callTool(env, 'anify_memory_search', { character: 'Lynn', query: '' });
  const memories = body.result.structuredContent.memories as Array<{ memory: string }>;
  assert.equal(memories.length, 2);
  assert.deepEqual(
    new Set(memories.map((entry) => entry.memory)),
    new Set(['Mira prefers the eastern trail.', 'Mira carries a silver compass.']),
  );
});

test('Engine MCP commits a complete D20 turn atomically to the canonical save', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);

  const resolved = await callTool(env, 'roll_check', {
    operation_id: 'full-turn',
    action: 'Inspect the tracks',
    actor: 'Mira',
    ability: 'INT(Investigation)',
    advantage: 'normal',
    dc: 12,
    modifier: 3,
    secret: false,
    stakes: 'Find the trail before the mist closes in.',
  });
  const resolvedPayload = resolved.result.structuredContent;
  const revisionBefore = (await callTool(env, 'anify_save_get', {})).result.structuredContent.save.game.resumeCheckpoint.revision;
  const invalidFlags = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: 'full-turn',
        resolution: {
          type: 'adventure',
          narrative: 'The trail bends toward the ruined gate.',
          choices: ['Follow the trail', 'Inspect the gate', 'Warn the party'],
          flags: { 'track-source-identified': true },
        },
      },
    },
  });
  assert.match(invalidFlags.error.message, /resolution\.flags must be an array of non-empty strings/);

  const invalidItem = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: 'full-turn',
        resolution: {
          type: 'adventure',
          narrative: 'The trail bends toward the ruined gate.',
          choices: ['Follow the trail', 'Inspect the gate', 'Warn the party'],
          items: [{ name: 'Invented Potion', quantity: 1 }],
        },
      },
    },
  });
  assert.match(invalidItem.error.message, /resolution\.items\[0\]\.itemId is required/);

  const unknownItem = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: 'full-turn',
        resolution: {
          type: 'adventure',
          narrative: 'The trail bends toward the ruined gate.',
          choices: ['Follow the trail', 'Inspect the gate', 'Warn the party'],
          items: [{ itemId: 'invented-potion', quantity: 1 }],
        },
      },
    },
  });
  assert.match(unknownItem.error.message, /Catalog item "invented-potion" was not found/);

  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'full-turn',
    resolution: {
      type: 'adventure',
      narrative: 'The trail bends toward the ruined gate.',
      choices: ['Follow the trail', 'Inspect the gate', 'Warn the party'],
      flags: ['track-source-identified'],
      items: [{
        itemId: 'field-torch',
        quantity: 1,
        name: 'Field Torch',
        description: 'A torch found beside the trail.',
        icon: '🔥',
      }],
    },
  });
  const summary = committed.result.structuredContent.save;
  assert.equal(summary.turn_log.length, 2);
  assert.equal(summary.turn_log[1]._validation.valid, true);
  assert.equal(summary.turn_log[1].turn, 2);
  assert.equal(summary.turn_log[1].player_action.text, 'Inspect the tracks');
  assert.equal(summary.turn_log[1].player_action.custom, false);
  assert.equal(summary.turn_log[1].player_action.choice, 2);
  assert.equal(summary.turn_log[1].check.action, 'Inspect the tracks');
  assert.equal(Object.hasOwn(summary.turn_log[1].check, 'operation_id'), false);
  assert.equal(summary.game.resumeCheckpoint.revision, revisionBefore + 1);

  const loaded = await callTool(env, 'anify_save_get', {});
  const save = loaded.result.structuredContent.save;
  assert.equal(save.turn_log.length, 2);
  assert.equal(save.turn_log[1]._validation.valid, true);
  assert.equal(save.turn_log[1].player_action.text, 'Inspect the tracks');
  assert.deepEqual(
    save.game.inventory.find((item: { itemId: string }) => item.itemId === 'field-torch'),
    {
      itemId: 'field-torch',
      quantity: 1,
      name: 'Field Torch',
      description: 'A torch found beside the trail.',
      kind: 'other',
      icon: '🔥',
    },
  );
  const engineFlag = ['success', 'critical_success'].includes(resolvedPayload.outcome)
    ? 'clue-found'
    : 'investigation-cost';
  assert.equal(save.game.flags[engineFlag], true);
  assert.equal(save.game.flags['track-source-identified'], true);
  const pending = await callTool(env, 'anify_pending_turn_get', {});
  assert.equal(pending.result.structuredContent.pending, false);
});

test('Engine MCP keeps rule deltas server-owned and applies them during an adventure turn', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const resolved = await callTool(env, 'roll_check', {
    operation_id: 'numeric-turn',
    action: 'Inspect the corrupted gate hinges',
    actor: 'Mira',
    ability: 'INT(Investigation)',
    dc: 12,
    stakes: 'Find a safe way through or lose time.',
  });
  const payload = resolved.result.structuredContent;

  const changed = await callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: 'numeric-turn',
        resolution: {
          type: 'adventure',
          narrative: 'The sentries break formation.',
          choices: ['Advance', 'Regroup', 'Search the ruins'],
          ruleDelta: { player: { gold: 999_999 } },
        },
      },
    },
  });
  assert.match(changed.error.message, /Engine-owned fields: ruleDelta/);

  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'numeric-turn',
    resolution: {
      type: 'adventure',
      narrative: 'The sentries break formation.',
      choices: ['Advance', 'Regroup', 'Search the ruins'],
    },
  });
  const expectedFlag = ['success', 'critical_success'].includes(payload.outcome)
    ? 'clue-found'
    : 'investigation-cost';
  assert.equal(committed.result.structuredContent.save.game.flags[expectedFlag], true);
});

test('Engine MCP commits battle-start turns with no adventure choices and a valid turn entry', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const resolved = await callTool(env, 'roll_check', {
    operation_id: 'battle-turn',
    action: 'Fight the wolf at the ruined gate',
    actor: 'Mira',
    ability: 'STR(Athletics)',
    dc: 12,
    stakes: 'Stop the wolf or lose control of the gate.',
  });
  const missingBattle = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'battle-turn',
    resolution: {
      type: 'adventure',
      narrative: 'The corrupted wolf holds the ruined gate.',
      choices: ['Brace', 'Retreat', 'Call for help'],
    },
  });
  assert.match(missingBattle.error.message, /Combat resolutions must start an Engine battle/);

  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'battle-turn',
    resolution: {
      type: 'adventure',
      narrative: 'The corrupted wolf springs from the ruined gate.',
      choices: [],
      battle: { enemyId: 'corrupted-forest-wolf' },
    },
  });
  const save = committed.result.structuredContent.save;
  assert.equal(save.turn_log.at(-1)._validation.valid, true);
  assert.deepEqual(save.turn_log.at(-1).options, []);
  assert.equal(save.game.resumeCheckpoint.stateNode, 'battle.await_action');
  assert.equal(save.game.battleState.enemies[0].id, 'corrupted-forest-wolf');
});

async function initializeActiveAdventure(env: ReturnType<typeof createEnv>, gmThreadId?: string): Promise<void> {
  await callTool(env, 'anify_save_initialize', {
    operation_id: 'setup-turn',
    name: 'Mira',
    profession: 'Ranger',
    gender: 'Female',
    other: 'Keeps a silver compass.',
  });
  await callTool(env, 'anify_start_adventure', {
    operation_id: 'setup-turn',
    session_intent: 'new',
    area_id: 'market-servants-passage',
    ...(gmThreadId ? { gm_thread_id: gmThreadId } : {}),
  });
  await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: 'setup-turn',
    resolution: {
      type: 'adventure',
      narrative: 'Mist gathers around the crystal grove.',
      choices: ['Follow the light', 'Inspect the tracks', 'Call to the sentry'],
    },
  });
}

async function callTool(
  env: ReturnType<typeof createEnv>,
  name: string,
  args: Record<string, unknown>,
  trustedOperationId?: string,
  trustedGmThreadId?: string,
) {
  if (name === 'roll_check') {
    const { save } = await readUserState(env.USER_STATE, 'e2e-user');
    args = { adventure_session_id: save?.game.adventure?.sessionId, revision: save?.game.resumeCheckpoint.revision, ...args };
  }
  return callMcp(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }, trustedOperationId, trustedGmThreadId);
}

async function callToolAllowError(
  env: ReturnType<typeof createEnv>,
  name: string,
  args: Record<string, unknown>,
  trustedOperationId?: string,
) {
  return callMcpAllowError(env, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  }, trustedOperationId);
}

async function callMcp(
  env: ReturnType<typeof createEnv>,
  payload: Record<string, unknown>,
  trustedOperationId?: string,
  trustedGmThreadId?: string,
) {
  const body = await callMcpAllowError(env, payload, trustedOperationId, trustedGmThreadId);
  if (body.error) {
    throw new Error(body.error.message);
  }
  if (body.result?.isError) {
    throw new Error(JSON.stringify(body.result.content));
  }
  return body;
}

async function callMcpAllowError(
  env: ReturnType<typeof createEnv>,
  payload: Record<string, unknown>,
  trustedOperationId?: string,
  trustedGmThreadId?: string,
) {
  const response = await handleRequest(
    new Request('https://engine.test/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        'content-type': 'application/json',
        'idempotency-key': 'player-save-invalid',
        ...(trustedOperationId ? { 'x-anify-operation-id': trustedOperationId } : {}),
        ...(trustedGmThreadId ? { 'x-anify-gm-thread-id': trustedGmThreadId } : {}),
      },
      body: JSON.stringify(payload),
    }),
    env,
  );
  assert.equal(response.status, 200);
  const body = await response.json() as any;
  return body;
}

function createEnv(overrides: {
  world?: WorldMetadata;
  campaigns?: unknown[];
  gsAssets?: R2Bucket;
  worldData?: KVNamespace;
} = {}) {
  const kvValues: Record<string, string> = {
    ...promptValues,
    'worlds:anthromyth:published': JSON.stringify({
      schemaVersion: 1, worldId: 'anthromyth', revision: 1,
      locales: Object.fromEntries(['en', 'zh'].map((language) => [language, { metadata: overrides.world ?? testWorld(), campaigns: overrides.campaigns ?? [
      {
        id: 'campaign-prologue',
        title: 'Prologue',
        summary: 'First steps.',
        worldview: 'Compact test world.',
        presetStory: 'A short test campaign.',
        presetCharacters: [],
        tasks: [],
      },
    ] }])),
    }),
  };
  return {
    ANIFY_MEDIA_ASSETS: overrides.gsAssets,
    ANIFY_MEDIA_SIGNING_KEY: 'test-only-signing-key-with-32-characters',
    ADVENTURE_MEDIA: memoryMediaNamespace(),
    PROMPT_DB: promptDatabaseFixture(),
    WORLD_DATA: overrides.worldData ?? new MemoryKV(kvValues) as unknown as KVNamespace,
    USER_STATE: userStateNamespace(),
    FIREBASE_PROJECT_ID: 'anify-oiy-ai',
    GS_ASSETS: overrides.gsAssets,
    CORS_ORIGIN: 'https://engine.test',
    ENVIRONMENT: 'development',
    ANIFY_ENABLE_E2E_AUTH: '1',
    ANIFY_E2E_AUTH_TOKEN: TEST_TOKEN,
    ANIFY_E2E_AUTH_UID: 'e2e-user',
    ANIFY_E2E_AUTH_EMAIL: 'e2e-user@anify.local',
  } as unknown as Env;
}

class MemoryKV {
  private readonly values: Record<string, string>;

  constructor(values: Record<string, string>) {
    this.values = values;
  }

  async get(key: string): Promise<string | null> {
    return this.values[key] ?? null;
  }

  async list({ prefix = '' }: KVNamespaceListOptions) {
    return { keys: Object.keys(this.values).filter((name) => name.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }

  async put(key: string, value: string): Promise<void> {
    this.values[key] = value;
  }

  async delete(key: string): Promise<void> {
    delete this.values[key];
  }
}

class MemoryR2 {
  private readonly keys: string[];

  constructor(keys: string[]) {
    this.keys = keys;
  }

  async list(options: R2ListOptions): Promise<R2Objects> {
    const prefix = options.prefix ?? '';
    return {
      objects: this.keys
        .filter((key) => key.startsWith(prefix))
        .map((key) => ({ key })),
      truncated: false,
    } as R2Objects;
  }

  async get(key: string, options?: R2GetOptions): Promise<R2ObjectBody | null> {
    if (!this.keys.includes(key)) return null;
    const bytes = new TextEncoder().encode(key);
    // Mirror R2: a forwarded Range header comes back resolved to offset and length, with an undefined suffix.
    const header = options?.range instanceof Headers ? options.range.get('range') : null;
    const bounds = header ? /^bytes=(\d*)-(\d*)$/.exec(header) : null;
    const start = !bounds ? 0 : bounds[1] ? Number(bounds[1]) : bytes.length - Number(bounds[2]);
    const end = bounds?.[1] && bounds[2] ? Number(bounds[2]) + 1 : bytes.length;
    const range = bounds ? { offset: start, length: end - start, suffix: undefined } : undefined;
    return {
      body: new Response(bytes.slice(start, end)).body,
      size: bytes.length,
      range,
      writeHttpMetadata(headers: Headers) {
        headers.set('Content-Type', 'application/octet-stream');
      },
    } as R2ObjectBody;
  }
}

function testWorld(): WorldMetadata {
  return {
    world: {
      id: 'anthromyth',
      name: 'Anthromyth',
      description: 'A compact test world.',
      version: '1.0.0',
      type: 'campaign',
      available: true,
      defaultCharacter: 'lynn_tale',
    },
    areas: [
      { id: 'town-market-bakery', name: 'Market Town', type: 'town', mapX: 0, mapY: 0, icon: 'town', dangerLevel: 1, connectedAreas: ['market-servants-passage'], unlocked: true, shopItemIds: ['healing-potion'] },
      { id: 'aurora-crystal-healer', name: 'Healer Town', type: 'town', mapX: 2, mapY: 0, icon: 'town', dangerLevel: 1, connectedAreas: ['market-servants-passage'], unlocked: true },
      { id: 'market-servants-passage', name: 'Servants Passage', type: 'adventure', mapX: 1, mapY: 0, icon: 'forest', dangerLevel: 3, connectedAreas: ['town-market-bakery', 'aurora-crystal-healer'], encounterEnemyIds: ['corrupted-forest-wolf'], unlocked: true },
    ],
    starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 100 }] },
    characters: [
      {
        id: 'lynn_tale',
        codexPluginId: 'anify-lynn',
        location: 'town-market-bakery',
        name: 'Lynn',
        description: 'Guide.',
        role: 'companion',
        baseFavorability: 50,
        attributes: { perception: 10, agility: 10, strength: 10, intelligence: 10, charisma: 10 },
      },
    ],
    equipment: [
      {
        id: 'iron-sword',
        name: 'Iron Sword',
        description: 'A reliable iron blade.',
        type: 'weapon',
        rarity: 'common',
        icon: '',
        level: 1,
        stats: [],
      },
    ],
    items: [
      { id: 'return-scroll', name: 'Return Scroll', description: 'Return to town.', type: 'consumable', rarity: 'common', icon: 'scroll', stackable: true, maxStack: 100, price: 1 },
      {
        id: 'healing-potion',
        name: 'Healing Potion',
        description: 'Restores health.',
        type: 'consumable',
        rarity: 'common', icon: 'potion', stackable: true, maxStack: 99, price: 10,
        useAction: { target: 'self', conditions: [], effects: [{ type: 'heal', resource: 'hp', amount: 5 }] },
      },
    ],
    quests: [
      {
        id: 'first-clue',
        name: 'First Clue',
        description: 'Find a clue.',
        category: 'main',
        level: 1,
        objectives: [{ id: 'find', description: 'Find the clue.', type: 'custom', count: 1 }],
        rewards: [{ type: 'exp', amount: 10 }],
      },
    ],
    enemies: [
      {
        id: 'corrupted-forest-wolf',
        name: 'Wolf',
        description: 'A corrupted wolf.',
        level: 1,
        health: 20,
        attributes: { perception: 8, agility: 8, strength: 6, intelligence: 2, charisma: 1 },
        abilities: [],
        drops: [],
        experience: 5,
        gold: 2,
      },
    ],
  };
}


test('an active quest proposal rejected before rule resolution can recover without duplicate state', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await callTool(env, 'anify_save_get', {});
  const args = {
    operation_id: 'quest-recovery-guidance',
    resolution: {
      type: 'adventure', narrative: 'A small investigation is offered.',
      choices: ['Accept later', 'Ask for details', 'Keep exploring'],
      questOffers: [{id:'inspect-tools',name:'Inspect tools',description:'Inspect the abandoned tools.',completionConditions:[{type:'flag_set',target:'tools-inspected'}]}],
    },
  };
  const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', args);
  assert.equal(rejected.error, undefined);
  assert.equal(rejected.result.isError, true);
  const rejection = rejected.result.structuredContent;
  assert.equal(rejection.committed, false);
  assert.equal(rejection.error.code, 'GM_CHECK_REQUIRED');
  assert.equal(rejection.error.pending_kind, null);
  assert.equal(rejection.error.next_step.tool, 'roll_check');
  assert.deepEqual(rejection.error.next_step.arguments, { operation_id: args.operation_id, adventure_session_id: before.result.structuredContent.save.game.adventure.sessionId, revision: before.result.structuredContent.save.game.resumeCheckpoint.revision });
  assert.match(rejection.error.next_step.instruction, /action, ability, dc and stakes/u);
  assert.match(rejection.error.next_step.instruction, /rolls and resolves rules atomically/u);
  assert.match(rejection.error.retry_instruction, /stop and report the blocker/u);
  // Codex clients that consume only text content receive the same recovery instructions.
  assert.deepEqual(JSON.parse(rejected.result.content[0].text), rejection);
  const repeated = await callToolAllowError(env, 'anify_apply_gm_resolution', args);
  assert.deepEqual(repeated.result, rejected.result);
  const unchanged = await callTool(env, 'anify_save_get', {});
  assert.deepEqual(unchanged.result.structuredContent.save, before.result.structuredContent.save);
  await callTool(env, 'roll_check', {operation_id:args.operation_id,action:'Request an investigation quest',ability:'CHA(Persuasion)',dc:5,stakes:'Agree the details of the investigation.'});
  const committed = await callTool(env, 'anify_apply_gm_resolution', args);
  assert.equal(committed.result.structuredContent.save.game.pendingQuestOffers.length, 1);
  const replayed = await callTool(env, 'anify_apply_gm_resolution', args);
  assert.deepEqual(replayed.result.structuredContent, committed.result.structuredContent);
});

test('GM commit rejection recovers the existing operation without consuming it under a different id', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const operation_id = 'original-player-action';
  await callTool(env, 'roll_check', {
    operation_id, action: 'Inspect the tracks', ability: 'INT(Investigation)', dc: 5, stakes: 'Find the trail.',
  });
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const resolution = {
    type: 'adventure', narrative: 'The trail leads onward.', choices: ['Follow', 'Inspect', 'Wait'],
  };
  const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'new-shell-run', resolution,
  }, 'new-shell-run');
  assert.equal(rejected.error, undefined);
  assert.equal(rejected.result.isError, true);
  const error = rejected.result.structuredContent.error;
  assert.equal(error.code, 'GM_OPERATION_MISMATCH');
  assert.equal(error.pending_kind, 'resolution');
  assert.equal(error.next_step.tool, 'anify_pending_turn_get');
  assert.deepEqual(error.next_step.arguments, {});
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);

  const pending = await callTool(env, error.next_step.tool, error.next_step.arguments);
  const recoveredId = pending.result.structuredContent.turn.operation_id;
  assert.equal(recoveredId, operation_id);
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: recoveredId, resolution,
  }, 'new-shell-run');
  assert.equal(committed.result.structuredContent.committed, true);
});

// Exercise both real transports; only KV/DO persistence uses the existing in-memory fixture.
test('HTTP and MCP agree on post-acceptance kills, reward replay and origin return', async (t) => {
  t.mock.method(Math, 'random', () => 0.5);
  const envs = { http: createEnv(), mcp: createEnv() };
  await initializeActiveAdventure(envs.mcp);
  await callTool(envs.mcp, 'roll_check', { operation_id: 'parity-battle', action: 'Attack the wolf', ability: 'STR(Attack)', dc: 1, stakes: 'Face the wolf.' });
  const started = await callTool(envs.mcp, 'anify_apply_gm_resolution', {
    operation_id: 'parity-battle',
    resolution: { type: 'adventure', narrative: 'The wolf attacks.', choices: [], battle: { enemyId: 'corrupted-forest-wolf' } },
  });
  const initial = structuredClone(started.result.structuredContent.save);
  initial.game.player.gold = 500;
  initial.game.player.exp = 0;
  initial.game.inventory = [{ itemId: 'return-scroll', quantity: 1 }];
  initial.game.battleState.enemies[0].hp = 1;
  initial.game.pendingQuestOffers = [{
    id: 'parity-hunt', name: 'Two new wolves', description: 'Only kills after acceptance count.',
    completionConditions: [{ type: 'enemy_defeated', target: 'corrupted-forest-wolf', count: 2 }],
    rewards: [{ type: 'gold', amount: 17 }, { type: 'exp', amount: 11 }],
  }];
  const battle = structuredClone(initial.game.battleState);
  const load = async (env: ReturnType<typeof createEnv>) => (await callTool(env, 'anify_save_get', {})).result.structuredContent.save;
  const replace = async (env: ReturnType<typeof createEnv>, record: unknown, id: string) => {
    allowAdminSaveAccess(env);
    const expectedVersion = (await readUserState(env.USER_STATE, 'e2e-user')).version;
    const response = await handleRequest(new Request('https://engine.test/api/v1/admin/players/e2e-user/save', {
      method: 'PUT', headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': id },
      body: JSON.stringify({ record, expectedVersion }),
    }), env);
    assert.equal(response.status, 200, await response.text());
  };
  const execute = async (mode: 'http' | 'mcp', command: string, operation: string) => {
    if (mode === 'mcp') {
      const response = await callTool(envs.mcp, 'anify_game_action', { operation_id: operation, command });
      return response.result.structuredContent;
    }
    const response = await handleRequest(new Request('https://engine.test/api/v1/player/action', {
      method: 'POST', headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': operation },
      body: JSON.stringify({ command }),
    }), envs.http);
    assert.equal(response.status, 200);
    return response.json();
  };
  const businessState = (record: typeof initial) => {
    const g = record.game;
    const quests = structuredClone(g.dynamicQuests);
    for (const quest of quests.quests) { delete quest.createdAt; delete quest.completedAt; }
    return {
      player: g.player, inventory: g.inventory, equippedItems: g.equippedItems,
      quests: g.quests, dynamicQuests: quests, flags: g.flags, currentAreaId: g.currentAreaId,
      pendingQuestOffers: g.pendingQuestOffers, pendingAdventureOriginAreaId: g.pendingAdventureOriginAreaId,
      battle: g.battleState,
      adventure: g.adventure && { areaId: g.adventure.areaId, returnTownAreaId: g.adventure.returnTownAreaId, phase: g.adventure.phase, turnCount: g.adventure.turnCount },
    };
  };
  const snapshots: Record<string, unknown[]> = { http: [], mcp: [] };
  for (const mode of ['http', 'mcp'] as const) {
    const env = envs[mode];
    await replace(env, initial, 'parity-seed');
    await execute(mode, 'battle.attack corrupted-forest-wolf', 'before-acceptance');
    await execute(mode, 'quest.offer-accept parity-hunt', 'accept-hunt');
    let record = await load(env);
    assert.ok(record.game.dynamicQuests.activeQuestIds.includes('parity-hunt'));
    assert.equal(record.game.dynamicQuests.enemyDefeats['parity-hunt']['corrupted-forest-wolf'] ?? 0, 0);
    snapshots[mode].push(businessState(record));
    for (let kill = 1; kill <= 2; kill++) {
      record.game.battleState = structuredClone(battle);
      await replace(env, record, `seed-battle-${kill}`);
      const receipt = await execute(mode, 'battle.attack corrupted-forest-wolf', `after-acceptance-${kill}`);
      record = await load(env);
      assert.equal(record.game.dynamicQuests.enemyDefeats['parity-hunt']['corrupted-forest-wolf'], kill);
      assert.equal(record.game.dynamicQuests.completedQuestIds.includes('parity-hunt'), kill === 2);
      assert.equal(record.game.player.gold, 500 + (kill + 1) * 2 + (kill === 2 ? 17 : 0));
      assert.equal(record.game.player.exp, (kill + 1) * 5 + (kill === 2 ? 11 : 0));
      assert.deepEqual(await execute(mode, 'battle.attack corrupted-forest-wolf', `after-acceptance-${kill}`), receipt);
      assert.deepEqual(await load(env), record, 'retry must not change any canonical field');
      snapshots[mode].push(businessState(record));
    }
    await execute(mode, 'adventure.return', 'return-origin');
    record = await load(env);
    assert.equal(record.game.currentAreaId, 'town-market-bakery');
    assert.equal(record.game.adventure, null);
    assert.equal(record.game.battleState, null);
    assert.equal(record.game.inventory.some((entry: { itemId: string }) => entry.itemId === 'return-scroll'), false);
    snapshots[mode].push(businessState(record));
  }
  assert.deepEqual(snapshots.http, snapshots.mcp);
});

function allowAdminSaveAccess(env: Env) {
  env.STUDIO_ADMIN_ACCESS = { fetch: async () => new Response(null, { status: 204 }) } as unknown as NonNullable<Env['STUDIO_ADMIN_ACCESS']>;
}

test('public PUT is removed and admin access fails closed before reading or changing any save', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const request = (path: string, method = 'GET', authenticated = true) => handleRequest(new Request(`https://engine.test${path}`, {
    method, headers: { ...(authenticated ? { authorization: `Bearer ${ADMIN_TOKEN}` } : {}), 'content-type': 'application/json', 'x-admin': 'true' },
    ...(method === 'PUT' ? { body: JSON.stringify(before.save) } : {}),
  }), env);
  assert.equal((await request('/api/v1/player/save', 'PUT')).status, 404);
  const path = '/api/v1/admin/players/e2e-user/save';
  assert.equal((await request(path, 'GET', false)).status, 401);
  assert.equal((await handleRequest(new Request(`https://engine.test${path}`, { headers: { authorization: `Bearer ${TEST_TOKEN}` } }), env)).status, 403);
  assert.equal((await request(path)).status, 503);
  env.STUDIO_ADMIN_ACCESS = { fetch: async () => new Response(null, { status: 403 }) } as unknown as NonNullable<Env['STUDIO_ADMIN_ACCESS']>;
  assert.equal((await request(path)).status, 403);
  assert.equal((await request(path, 'PUT')).status, 403);
  env.STUDIO_ADMIN_ACCESS = { fetch: async () => { throw new Error('unavailable'); } } as unknown as NonNullable<Env['STUDIO_ADMIN_ACCESS']>;
  assert.equal((await request(path)).status, 503);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  env.ENVIRONMENT = 'production';
  assert.equal((await request(path)).status, 404);
});

test('admin replacements target a designated player, replay safely and reject stale edits and revoked access', async (t) => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const original = await readUserState(env.USER_STATE, 'e2e-user');
  const target = 'test-player-2';
  let allowed = true;
  env.STUDIO_ADMIN_ACCESS = { fetch: async (input: string) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get('actorUid'), 'e2e-user');
    assert.equal(url.searchParams.get('playerUid'), target);
    return new Response(null, { status: allowed ? 204 : 403 });
  } } as unknown as NonNullable<Env['STUDIO_ADMIN_ACCESS']>;
  const headers = { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' };
  const path = `https://engine.test/api/v1/admin/players/${target}/save`;
  const empty = await handleRequest(new Request(path, { headers }), env);
  assert.deepEqual(await empty.json(), { initialized: false, record: null, version: 0 });
  const record = structuredClone(original.save!);
  record.uid = target;
  record.game.userId = target;
  record.game.player.gold = 432;
  const body = { record, expectedVersion: 0 };
  const put = (key: string, value: unknown = body) => handleRequest(new Request(path, {
    method: 'PUT', headers: { ...headers, 'idempotency-key': key }, body: JSON.stringify(value),
  }), env);
  assert.equal((await put('', body)).status, 400);
  assert.equal((await put('bad-version', { ...body, expectedVersion: -1 })).status, 400);
  assert.equal((await put('bad-owner', { ...body, record: { ...record, uid: 'another' } })).status, 400);
  const first = await put('admin-edit');
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.deepEqual(await (await put('admin-edit')).json(), result);
  assert.equal((await put('stale-edit')).status, 409);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), original);
  assert.equal((await readUserState(env.USER_STATE, target)).save?.game.player.gold, 432);
  // Another writer wins between the admin's version check and its CAS commit.
  const targetStub = env.USER_STATE.getByName(target);
  const commit = targetStub.commitStageJson.bind(targetStub);
  t.mock.method(targetStub, 'commitStageJson', async (input: string) => {
    const current = await readUserState(env.USER_STATE, target);
    const winner = structuredClone(current.save!);
    winner.game.player.gold = 99;
    await commit(JSON.stringify({
      expected_version: current.version, operation_id: 'concurrent-gameplay', stage: 'game-action',
      input_json: '{}', result_json: '{}', save_json: JSON.stringify(winner), pending_json: null, memory_updates: [],
    }));
    return commit(input);
  }, { times: 1 });
  const currentVersion = (await readUserState(env.USER_STATE, target)).version;
  assert.equal((await put('racing-edit', { record, expectedVersion: currentVersion })).status, 409);
  assert.equal((await readUserState(env.USER_STATE, target)).save?.game.player.gold, 99);
  allowed = false;
  assert.equal((await put('admin-edit')).status, 403);
  assert.equal((await handleRequest(new Request(path, { headers }), env)).status, 403);
});

function memoryMediaNamespace() {
  const users = new Map<string, Map<string, any>>();
  return { getByName(uid: string) {
    if (!users.has(uid)) users.set(uid, new Map());
    const jobs = users.get(uid)!;
    return {
      async enqueue(kind: string, input: Record<string, any>) {
        // Like MediaJobs, fixed illustrations complete at once and fixed memories start rendering.
        const status = !input.fixed_asset ? 'queued' : input.illustration ? 'completed' : 'running';
        const job = { ...input, kind, task_id: crypto.randomUUID(), status, error: null, asset_key: null, created_at: Date.now(), updated_at: Date.now() };
        jobs.set(job.task_id, job); return job;
      },
      async get(id: string) { return jobs.get(id) ?? null; },
      async illustration(sessionId: string, operationId: string) {
        return [...jobs.values()].find((job) => job.adventure_session_id === sessionId && job.illustration?.operation_id === operationId) ?? null;
      },
      async recent(sessionId: string, limit: number) {
        return [...jobs.values()].filter((job) => job.adventure_session_id === sessionId)
          .sort((a, b) => b.created_at - a.created_at).slice(0, limit);
      },
    };
  } };
}

test('generated media is private and signed assets cannot be replayed for another tenant', async () => {
  let reads = 0;
  const env = createEnv({ gsAssets: {
    async head() { return { size: 4, httpMetadata: { contentType: 'image/png' } }; },
    async get() { reads++; return { body: new Uint8Array([137,80,78,71]) }; },
  } as unknown as R2Bucket });
  await initializeActiveAdventure(env);
  const state = await readUserState(env.USER_STATE, 'e2e-user');
  const media = (await callTool(env, 'anify_generate_adventure_image', {
    adventure_session_id: state.save!.game.adventure!.sessionId, summary: 'Forest', prompt: 'Silver forest',
  })).result.structuredContent;
  const job = await env.ADVENTURE_MEDIA!.getByName('e2e-user').get(media.task_id);
  job!.status = 'completed'; job!.asset_key = `private-adventure-media/${media.task_id}.png`;
  const status = await handleRequest(new Request(`https://engine.test/api/v1/adventure-media/${media.task_id}`, {
    headers: { authorization: `Bearer ${TEST_TOKEN}` },
  }), env);
  assert.equal(status.status, 200);
  const result = await status.json() as { url: string };
  const asset = await handleRequest(new Request(result.url), env);
  assert.equal(asset.status, 200); assert.equal(reads, 1);
  assert.match(asset.headers.get('cache-control')!, /^private, max-age=\d+, immutable$/);
  const forged = new URL(result.url); forged.searchParams.set('uid', 'another-user');
  assert.equal((await handleRequest(new Request(forged), env)).status, 404);
  assert.equal((await handleRequest(new Request(`https://engine.test/r2/${job!.asset_key}`), env)).status, 404);
  assert.equal((await handleRequest(new Request(`https://engine.test/api/v1/adventure-media/${media.task_id}`), env)).status, 401);
  // A task only ever opens its own file, of its own kind.
  for (const change of [{ asset_key: `private-adventure-media/${crypto.randomUUID()}.png` }, { kind: 'video' }]) {
    const original = { ...job! };
    Object.assign(job!, change);
    const refused = await handleRequest(new Request(result.url), env);
    assert.deepEqual([refused.status, refused.headers.get('cross-origin-resource-policy')], [404, null]);
    Object.assign(job!, original);
  }
  assert.equal(reads, 1);
});

test('media history is authenticated, session-scoped and returns fresh private asset links', async () => {
  const env = createEnv();
  const own = env.ADVENTURE_MEDIA!.getByName('e2e-user');
  const input = { adventure_session_id: 'current', summary: 'Forest', prompt: 'Silver forest' };
  const image = await own.enqueue('image', input);
  image.status = 'completed'; image.asset_key = 'private-adventure-media/example.png';
  await own.enqueue('video', { ...input, adventure_session_id: 'another-session' });
  await env.ADVENTURE_MEDIA!.getByName('another-user').enqueue('video', input);
  const url = 'https://engine.test/api/v1/adventure-media?adventure_session_id=current&limit=1';
  assert.equal((await handleRequest(new Request(url), env)).status, 401);
  const preflight = await handleRequest(new Request(url, {
    method: 'OPTIONS',
    headers: { origin: 'https://web.test', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' },
  }), { ...env, CORS_ORIGIN: 'https://web.test' } as Env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://web.test');
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /authorization/);
  const headers = { authorization: `Bearer ${TEST_TOKEN}` };
  const response = await handleRequest(new Request(url, { headers }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const body = await response.json() as { tasks: Array<Record<string, any>> };
  assert.equal(body.tasks.length, 1);
  assert.equal(body.tasks[0].task_id, image.task_id);
  assert.equal(body.tasks[0].adventure_session_id, 'current');
  assert.equal(typeof body.tasks[0].created_at, 'number');
  assert.equal(new URL(body.tasks[0].url).searchParams.get('uid'), 'e2e-user');
  assert.equal('asset_key' in body.tasks[0], false);
  for (const query of ['limit=0', 'limit=101', 'limit=1.5', 'limit=1&limit=2', 'uid=another-user']) {
    assert.equal((await handleRequest(new Request(`https://engine.test/api/v1/adventure-media?adventure_session_id=current&${query}`, { headers }), env)).status, 400);
  }
  assert.equal((await handleRequest(new Request('https://engine.test/api/v1/adventure-media', { headers }), env)).status, 400);
});

test('local media history and MCP results sign preview HTTPS links while preserving authentication', async () => {
  const env = createEnv();
  env.ANIFY_MEDIA_ORIGIN = 'https://api.preview.anify.ai';
  await initializeActiveAdventure(env);
  const { save } = await readUserState(env.USER_STATE, 'e2e-user');
  const input = { adventure_session_id: save!.game.adventure!.sessionId, summary: 'Forest', prompt: 'Silver forest' };
  const stub = env.ADVENTURE_MEDIA!.getByName('e2e-user');
  const job = await stub.enqueue('image', input);
  job.status = 'completed'; job.asset_key = 'private-adventure-media/example.png';
  // A repeated generation returns the existing completed job without GPU work.
  env.ADVENTURE_MEDIA = { getByName: () => ({
    enqueue: async () => job, get: stub.get.bind(stub), recent: stub.recent.bind(stub),
  }) } as unknown as NonNullable<Env['ADVENTURE_MEDIA']>;
  const origin = 'http://localhost:18787';
  const headers = { authorization: `Bearer ${TEST_TOKEN}` };
  const url = `${origin}/api/v1/adventure-media?adventure_session_id=${input.adventure_session_id}`;
  assert.equal((await handleRequest(new Request(url), env)).status, 401);
  const response = await handleRequest(new Request(url, { headers }), env);
  assert.equal(response.status, 200);
  const { tasks } = await response.json() as { tasks: Array<{ url: string }> };
  const generated = await generateAdventureMedia('image', input, 'e2e-user', env, origin);
  const status = await adventureMediaStatus({ task_id: job.task_id }, 'e2e-user', env, origin);
  for (const result of [tasks[0], generated, status]) {
    const asset = new URL(result.url as string);
    assert.equal(asset.origin, env.ANIFY_MEDIA_ORIGIN);
    assert.ok(await verifyMediaAsset('e2e-user', job.task_id, asset, env.ANIFY_MEDIA_SIGNING_KEY!) > 0);
    assert.equal(await verifyMediaAsset('another-user', job.task_id, asset, env.ANIFY_MEDIA_SIGNING_KEY!), 0);
  }
  delete env.ANIFY_MEDIA_SIGNING_KEY;
  assert.equal((await handleRequest(new Request(url, { headers }), env)).status, 503);
});

test('continuous native turns use combined check and commit with stable retries', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  let save = (await readUserState(env.USER_STATE, 'e2e-user')).save!;
  for (let turn = 0; turn < 2; turn += 1) {
    const args = { adventure_session_id: save.game.adventure!.sessionId, revision: save.game.resumeCheckpoint.revision,
      action: `Inspect marker ${turn}`, ability: 'INT(Investigation)', dc: 10, stakes: 'Find a trail.' };
    const result = (await callMcp(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'roll_check', arguments: args } })).result.structuredContent;
    assert.equal(result.status, 'resolved');
    assert.equal(result.save, undefined);
    const prepared = await readUserState(env.USER_STATE, 'e2e-user');
    assert.deepEqual(prepared.save, save);
    assert.equal(prepared.pending?.kind, 'resolution');
    assert.equal(prepared.pending?.check_result.check_id, result.check_id);
    assert.equal((await callTool(env, 'roll_check', { ...args, operation_id: result.operation_id })).result.structuredContent.check_id, result.check_id);
    const commitArgs = { operation_id: result.operation_id, resolution: {
      type: 'adventure', narrative: `The party finds marker ${turn}.`, choices: ['Follow', 'Inspect', 'Wait'],
    } };
    const committed = await callTool(env, 'anify_apply_gm_resolution', commitArgs);
    save = committed.result.structuredContent.save;
    assert.equal(save.game.resumeCheckpoint.revision, args.revision + 1);
    assert.deepEqual(committed.result.structuredContent.next_turn, {
      adventure_session_id: save.game.adventure.sessionId,
      revision: args.revision + 1,
    });
    assert.ok(committed.result.content[0].text.indexOf('"next_turn"') < 300);
    assert.deepEqual((await callTool(env, 'anify_apply_gm_resolution', commitArgs)).result, committed.result);
    assert.equal((await readUserState(env.USER_STATE, 'e2e-user')).pending, null);
  }
});

test('stale context returns fresh state without a roll or write and allows corrected Shell retry', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const args = { adventure_session_id: before.save!.game.adventure!.sessionId, revision: before.save!.game.resumeCheckpoint.revision,
    action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
  for (const stale of [{ revision: args.revision - 1 }, { adventure_session_id: 'previous-session' }]) {
    const response = await callTool(env, 'roll_check', { ...args, ...stale }, 'cached-shell-turn');
    assert.equal(response.result.structuredContent.status, 'state_changed');
    assert.equal(response.result.structuredContent.operation_id, 'cached-shell-turn');
    assert.equal(response.result.structuredContent.next_step.tool, 'roll_check');
    assert.deepEqual(response.result.structuredContent.next_step.arguments, { ...args, operation_id: 'cached-shell-turn' });
    assert.deepEqual(response.result.structuredContent.save, before.save);
    assert.equal(response.result.structuredContent.rolls, undefined);
    assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
    assert.equal(await env.USER_STATE.getByName('e2e-user').getReceiptJson('cached-shell-turn', 'roll-check'), null);
  }
  const valid = await callTool(env, 'roll_check', args, 'cached-shell-turn');
  assert.equal(valid.result.structuredContent.status, 'resolved');
  assert.equal(valid.result.structuredContent.operation_id, 'cached-shell-turn');
});

test('a stale completed operation id yields actionable current-turn arguments without mutating state', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', {
    operation_id: 'previous-completed-turn',
    resolution: { type: 'adventure', narrative: 'Stale narration', choices: ['A', 'B', 'C'] },
  }, 'current-shell-turn');
  assert.equal(rejected.error, undefined);
  assert.equal(rejected.result.isError, true);
  const { error } = rejected.result.structuredContent;
  assert.equal(error.code, 'GM_OPERATION_MISMATCH');
  assert.equal(error.next_step.tool, 'roll_check');
  assert.deepEqual(error.next_step.arguments, {
    operation_id: 'current-shell-turn',
    adventure_session_id: before.save!.game.adventure!.sessionId,
    revision: before.save!.game.resumeCheckpoint.revision,
  });
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  const rolled = await callTool(env, 'roll_check', {
    ...error.next_step.arguments, action: 'Inspect the tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find the trail.',
  }, 'current-shell-turn');
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: rolled.result.structuredContent.operation_id,
    resolution: { type: 'adventure', narrative: 'A fresh trail appears.', choices: ['A', 'B', 'C'] },
  }, 'current-shell-turn');
  assert.equal(committed.result.structuredContent.committed, true);
});

test('combined entry recovers original pending rules in native and Shell runs and replays after commit', async () => {
  for (const shell of [false, true]) {
    const env = createEnv();
    await initializeActiveAdventure(env);
    const args = { action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
    const first = (await callTool(env, 'roll_check', args, shell ? 'original-shell' : undefined)).result.structuredContent;
    const recoveryArgs = { ...args, action: 'A later player request', adventure_session_id: first.adventure_session_id, revision: first.revision };
    const recovered = (await callTool(env, 'roll_check', recoveryArgs, shell ? 'recovery-shell' : undefined)).result.structuredContent;
    assert.equal(recovered.status, 'recovered');
    assert.equal(recovered.operation_id, first.operation_id);
    assert.equal(recovered.check_id, first.check_id);
    assert.equal(recovered.action, args.action);
    assert.ok(recovered.save);
    const commitArgs = { operation_id: recovered.operation_id, resolution: {
      type: 'adventure', narrative: 'The original tracks lead onward.', choices: ['Follow', 'Inspect', 'Wait'],
    } };
    const committed = await callTool(env, 'anify_apply_gm_resolution', commitArgs, shell ? 'recovery-shell' : undefined);
    assert.deepEqual((await callTool(env, 'anify_apply_gm_resolution', commitArgs, shell ? 'recovery-shell' : undefined)).result, committed.result);
    if (shell) assert.deepEqual((await callTool(env, 'roll_check', recoveryArgs, 'recovery-shell')).result.structuredContent, recovered);
    assert.equal((await readUserState(env.USER_STATE, 'e2e-user')).save!.turn_log.length, 2);
  }
});

test('combined checks validate trusted GM thread without a per-turn resume', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env, 'gm:active');
  const args = { action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
  await assert.rejects(callTool(env, 'roll_check', args, 'wrong-thread-run', 'gm:other'), /does not match/);
  assert.equal((await callTool(env, 'roll_check', args, 'right-thread-run', 'gm:active')).result.structuredContent.status, 'resolved');
});

test('concurrent combined entries persist one check and recover it for the other caller', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const args = { action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
  const responses = await Promise.all([callTool(env, 'roll_check', args), callTool(env, 'roll_check', args)]);
  const [a, b] = responses.map((response) => response.result.structuredContent);
  assert.deepEqual(new Set([a.status, b.status]), new Set(['resolved', 'recovered']));
  assert.equal(a.check_id, b.check_id);
  assert.equal(a.operation_id, b.operation_id);
});

test('the combined check fails closed on missing provenance or client-authored rule fields', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const args = { adventure_session_id: before.save!.game.adventure!.sessionId, revision: before.save!.game.resumeCheckpoint.revision,
    action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
  for (const invalid of [{ ...args, revision: undefined }, { ...args, adventure_session_id: undefined }, { ...args, ruleDelta: { gold: 999 } }]) {
    const result = await callMcpAllowError(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'roll_check', arguments: invalid } });
    assert.ok(result.error);
    assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  }
});

test('combined entry and commit reject state changes made through another transport', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const cached = (await readUserState(env.USER_STATE, 'e2e-user')).save!;
  const args = { adventure_session_id: cached.game.adventure!.sessionId, revision: cached.game.resumeCheckpoint.revision,
    action: 'Inspect tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a path.' };
  const check = (await callTool(env, 'roll_check', args)).result.structuredContent;
  // Simulate an explicitly authorized administrative replacement: it must clear pending work.
  allowAdminSaveAccess(env);
  const response = await handleRequest(new Request('https://engine.test/api/v1/admin/players/e2e-user/save', {
    method: 'PUT', headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': 'replace-after-check' },
    body: JSON.stringify({ expectedVersion: (await readUserState(env.USER_STATE, 'e2e-user')).version, record: { ...cached, game: { ...cached.game, resumeCheckpoint: { ...cached.game.resumeCheckpoint, revision: args.revision + 1 }, player: { ...cached.game.player, gold: 321 } } } }),
  }), env);
  assert.equal(response.status, 200);
  const replaced = await readUserState(env.USER_STATE, 'e2e-user');
  assert.equal(replaced.pending, null);
  const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', { operation_id: check.operation_id, resolution: {
    type: 'adventure', narrative: 'An obsolete result.', choices: ['Follow', 'Inspect', 'Wait'],
  } });
  assert.ok(rejected.error || rejected.result?.isError);
  const refresh = await callTool(env, 'roll_check', args);
  assert.equal(refresh.result.structuredContent.status, 'state_changed');
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), replaced);
});

test('prompt CRUD publishes one atomic latest bundle, including existing sessions, with admin and revision enforcement', async () => {
  const env = createEnv();
  const request = (path: string, method = 'GET', body?: unknown, token = ADMIN_TOKEN) => handleRequest(new Request(`https://engine.test/api/v1/prompts/${path}`, {
    method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
  }), env);
  assert.equal((await request('admin/state', 'GET', undefined, TEST_TOKEN)).status, 403);
  assert.equal((await request('admin/state', 'GET', undefined, 'invalid')).status, 401);
  const state = await (await request('admin/state')).json() as { revision: number; documents: typeof promptDocuments };
  assert.equal(state.revision, 1);
  const docs = structuredClone(state.documents);
  docs.find(d => d.id === 'host.base')!.content = 'Updated host instructions.';
  docs.push({ id: 'gm.test', title: 'Test prompt', category: 'gm', content: 'Test', filePath: null, variables: [] });
  assert.equal((await request('admin/state', 'PUT', { expectedRevision: 1, documents: docs })).status, 200);
  assert.equal((await request('admin/state', 'PUT', { expectedRevision: 1, documents: docs })).status, 409);
  const before = await (await request('latest', 'GET', undefined, TEST_TOKEN)).json() as { revision: number };
  assert.equal(before.revision, 1, 'saving a draft cannot change runtime prompts');
  assert.equal((await request('admin/publish', 'POST', { expectedRevision: 1 })).status, 409);
  assert.equal((await request('admin/publish', 'POST', { expectedRevision: 2 })).status, 200);
  const latest = await (await request('latest', 'GET', undefined, TEST_TOKEN)).json() as { revision: number; documents: typeof promptDocuments };
  assert.equal(latest.revision, 2);
  assert.equal(latest.documents.find(d => d.id === 'host.base')!.content, 'Updated host instructions.');
  const mcp = await callMcp(env, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'anify_prompt_get', arguments: { ids: ['gm-adventure', 'host.base'] } } });
  assert.equal(mcp.result.structuredContent.revision, 2);
  assert.match(mcp.result.structuredContent.documents.find((d: { id: string }) => d.id === 'gm-adventure').content, /anify_prompt_get with ids/);
  const history = await (await request('admin/history/1')).json() as { documents: typeof promptDocuments };
  assert.notEqual(history.documents.find(d => d.id === 'host.base')!.content, 'Updated host instructions.');
  assert.equal((await request('admin/history')).status, 200);
  assert.equal((await request('admin/history/999')).status, 404);
  assert.equal((await request('admin/state', 'PUT', { expectedRevision: 2, documents: docs.filter(d => d.id !== 'gm.test') })).status, 200);
  assert.equal((await request('admin/publish', 'POST', { expectedRevision: 3 })).status, 200);
});

test('prompt publication rejects incomplete contracts and malformed authoring without changing the live release', async () => {
  const env = createEnv();
  const put = (path: string, body: unknown, method = 'PUT') => handleRequest(new Request(`https://engine.test/api/v1/prompts/admin/${path}`, {
    method, headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  }), env);
  const documents = structuredClone(promptDocuments);
  documents.find(d => d.id === 'host.turn')!.content = '{{unknown}}';
  assert.equal((await put('state', { expectedRevision: 1, documents })).status, 400);
  assert.equal((await put('state', { expectedRevision: 1, documents: promptDocuments.filter(d => d.id !== 'host.base') })).status, 200);
  assert.equal((await put('publish', { expectedRevision: 2 }, 'POST')).status, 400);
  const head = await env.PROMPT_DB!.prepare('SELECT published_revision FROM prompt_registry').first<{ published_revision: number }>();
  assert.equal(head?.published_revision, 1);
  await env.PROMPT_DB!.prepare("UPDATE users SET role = 'member'").run();
  assert.equal((await put('state', { expectedRevision: 2, documents: promptDocuments })).status, 403);
});


test('immersive images require the pending D20, bind recovered Shell operations and stay outside the gameplay commit', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const initial = await readUserState(env.USER_STATE, 'e2e-user');
  const input = { adventure_session_id: initial.save!.game.adventure!.sessionId, summary: '下一阶段的林间小径。', prompt: 'The next path revealed by the check.', operation_id: 'immersive-turn' };
  await assert.rejects(callTool(env, 'anify_generate_adventure_image', input), /current resolved D20 turn/);
  await assert.rejects(callTool(env, 'anify_generate_adventure_video', input), /Unsupported/);
  await callTool(env, 'roll_check', { operation_id: input.operation_id, action: 'Inspect the next path', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a safe route.' });
  const pending = await readUserState(env.USER_STATE, 'e2e-user');
  await assert.rejects(callTool(env, 'anify_generate_adventure_image', { ...input, operation_id: 'different-turn' }), /current resolved D20 turn/);
  await assert.rejects(callTool(env, 'anify_generate_adventure_image', input, 'unrelated-shell-run'), /does not match/);
  const recovered = await callTool(env, 'roll_check', { action: 'Continue the interrupted turn', ability: 'INT(Investigation)', dc: 10, stakes: 'Find a safe route.' }, 'recovery-run');
  assert.equal(recovered.result.structuredContent.status, 'recovered');
  const result = (await callTool(env, 'anify_generate_adventure_image', input, 'recovery-run')).result.structuredContent;
  assert.equal(result.status, 'queued');
  assert.equal(Object.keys(result).length, 7);
  const job = await env.ADVENTURE_MEDIA!.getByName('e2e-user').get(result.task_id);
  assert.deepEqual(job!.illustration, { operation_id: input.operation_id, turn_number: initial.save!.game.adventure!.turnCount + 1 });
  const after = await readUserState(env.USER_STATE, 'e2e-user');
  assert.deepEqual(after.save, pending.save);
  assert.deepEqual(after.pending, pending.pending);
  const history = await handleRequest(new Request(`https://engine.test/api/v1/adventure-media?adventure_session_id=${input.adventure_session_id}`, {
    headers: { authorization: `Bearer ${TEST_TOKEN}` },
  }), env);
  const payload = await history.json() as { tasks: Array<Record<string, unknown>> };
  assert.deepEqual(payload.tasks[0].illustration, job!.illustration);
  assert.equal('check_result' in payload.tasks[0], false);
  await callTool(env, 'anify_apply_gm_resolution', { operation_id: input.operation_id, resolution: {
    type: 'adventure', narrative: 'The next path opens.', choices: ['Follow', 'Inspect', 'Wait'],
  } }, 'recovery-run');
  await assert.rejects(callTool(env, 'anify_generate_adventure_image', input, 'recovery-run'), /current resolved D20 turn/);
});

const CAMPAIGN_ZERO_OPENING = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};

function campaignZeroWorld(): WorldMetadata {
  const world = testWorld();
  world.world.campaignZero = { originAreaId: 'chaos-space', areaId: 'market-servants-passage', opening: CAMPAIGN_ZERO_OPENING };
  world.areas.push({ id: 'chaos-space', name: 'Chaos Space', type: 'town', mapX: 3, mapY: 0, icon: 'void', dangerLevel: 1, connectedAreas: ['market-servants-passage'], unlocked: true });
  world.areas.find((area) => area.id === 'market-servants-passage')!.connectedAreas.push('chaos-space');
  return world;
}

async function playCampaignZeroCheck(env: ReturnType<typeof createEnv>, action: string) {
  const check = await callTool(env, 'roll_check', { action, ability: 'INT(Investigation)', dc: 12, stakes: 'Find the truth.' });
  return check.result.structuredContent.operation_id as string;
}

async function paintingRequest(env: ReturnType<typeof createEnv>, key = 'painting', body: unknown = { active: null }) {
  return handleRequest(new Request('https://engine.test/api/v1/player/prologue', {
    method: 'POST',
    headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify(body),
  }), env);
}

async function openPainting(env: ReturnType<typeof createEnv>) {
  const response = await paintingRequest(env);
  assert.equal(response.status, 200);
  const envelope = await response.json() as any;
  assert.equal(envelope.prologue, 'resume');
  return envelope.record;
}

test('MCP and HTTP reality saves wait in town until the player opens the painting', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  const initialized = await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  const fresh = initialized.result.structuredContent.save;
  assert.equal(fresh.game.currentAreaId, 'chaos-space');
  assert.equal(fresh.game.adventure, null);
  assert.deepEqual(fresh.turn_log, []);
  const save = await openPainting(env);
  assert.equal(save.game.currentAreaId, 'market-servants-passage');
  assert.equal(save.game.adventure.campaignZero, true);
  assert.equal(save.game.adventure.phase, 'active');
  assert.equal(save.game.adventure.returnTownAreaId, 'chaos-space');
  assert.deepEqual(save.game.adventure.choices, CAMPAIGN_ZERO_OPENING.choices);
  assert.equal(save.turn_log.length, 1);
  assert.equal(save.turn_log[0].turn, 1);
  assert.equal(save.turn_log[0].narration, CAMPAIGN_ZERO_OPENING.narrative);
  assert.deepEqual(save.turn_log[0].options, CAMPAIGN_ZERO_OPENING.choices);
  assert.equal(save.turn_log[0]._validation.valid, true);

  const browserEnv = createEnv({ world: campaignZeroWorld() });
  const response = await handleRequest(new Request('https://engine.test/api/v1/player/save', {
    method: 'POST',
    headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': 'zero-browser-save' },
    body: JSON.stringify({ name: 'Mira', worldId: 'anthromyth', language: 'zh' }),
  }), browserEnv);
  assert.equal(response.status, 200);
  const created = await response.json() as any;
  assert.equal(created.record.game.adventure, null);
  assert.equal(created.record.game.resumeCheckpoint.stateNode, 'town');
  assert.equal(created.prologue, 'available');
  assert.deepEqual(created.record.turn_log, []);
  const before = await readUserState(browserEnv.USER_STATE, 'e2e-user');
  for (const body of [{}, { active: {} }, { active: null, areaId: 'other' }]) {
    assert.equal((await paintingRequest(browserEnv, 'bad', body)).status, 400);
  }
  assert.equal((await paintingRequest(browserEnv, '')).status, 400);
  assert.deepEqual(await readUserState(browserEnv.USER_STATE, 'e2e-user'), before);
  const results = await Promise.all(['one', 'two', 'one'].map(async key => (await paintingRequest(browserEnv, key)).json() as any));
  const opened = await readUserState(browserEnv.USER_STATE, 'e2e-user');
  assert.equal(opened.version, before.version + 1);
  assert.equal(opened.save!.turn_log.length, 1);
  assert.equal(opened.save!.game.resumeCheckpoint.stateNode, 'adventure.await_choice');
  for (const result of results) assert.equal(result.record.game.adventure.sessionId, opened.save!.game.adventure!.sessionId);
  assert.equal((await paintingRequest(browserEnv, 'later')).status, 200);
  assert.deepEqual(await readUserState(browserEnv.USER_STATE, 'e2e-user'), opened);
});

test('the first Shell run binds Campaign 0 to its GM thread through resume', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const begun = await callTool(env, 'anify_begin_operation', {}, 'gm-warmup-run');
  const operation_id = begun.result.structuredContent.operation_id;
  const resumed = await callTool(env, 'anify_start_adventure', { operation_id, session_intent: 'resume' }, 'gm-warmup-run', 'gm:intro-warmup');
  assert.equal(resumed.result.structuredContent.adventure.gmThreadId, 'gm:intro-warmup');
  assert.equal(resumed.result.structuredContent.adventure.phase, 'active');
  const check = await callTool(env, 'roll_check', { action: 'Inspect the decree', ability: 'INT(Investigation)', dc: 12, stakes: 'Find the truth.' }, 'gm-turn-run', 'gm:intro-warmup');
  assert.equal(check.result.structuredContent.status, 'resolved');
});

const NO_PLAYER_YET = /The opening is saved and the player has not acted yet/u;

async function assertOpeningRunWaits(env: ReturnType<typeof createEnv>, run: string, thread?: string) {
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const roll = { action: 'Follow the light', ability: 'WIS(Perception)', dc: 10, stakes: 'Lose the trail.' };
  const commit = (operation_id: string, extra: object = { gold: 5 }) => callTool(env, 'anify_apply_gm_resolution', {
    operation_id, resolution: { type: 'adventure', narrative: 'The light leads on.', choices: ['A', 'B', 'C'], ...extra },
  }, run, thread);
  await assert.rejects(callTool(env, 'roll_check', roll, run, thread), NO_PLAYER_YET);
  await assert.rejects(callTool(env, 'roll_check', { ...roll, revision: 0 }, run, thread), NO_PLAYER_YET);
  await assert.rejects(callTool(env, 'roll_check', { ...roll, operation_id: 'made-up' }, run, thread), NO_PLAYER_YET);
  await assert.rejects(commit(run), NO_PLAYER_YET);
  await assert.rejects(commit('made-up'), NO_PLAYER_YET);
  const { error } = (await callToolAllowError(env, 'roll_check', { ...roll, adventure_session_id: 'any', revision: 1 }, run)).result.structuredContent;
  assert.equal(error.code, 'GM_AWAIT_PLAYER');
  assert.equal(error.next_step.tool, undefined);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);

  // The player's own message arrives in a later run.
  const played = (await callTool(env, 'roll_check', roll, `${run}-player`, thread)).result.structuredContent;
  assert.equal(played.status, 'resolved');
  const turn = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: played.operation_id, resolution: { type: 'adventure', narrative: 'The light leads on.', choices: ['A', 'B', 'C'], gold: 5 },
  }, `${run}-player`, thread);
  assert.equal(turn.result.structuredContent.save.turn_log.length, before.save!.turn_log.length + 1);
}

test('the Shell run that commits an opening adds no turn, and repeats of that opening return the first result', async () => {
  const env = createEnv();
  const run = 'opening-run';
  const thread = 'gm:opening';
  await callTool(env, 'anify_save_initialize', { operation_id: 'setup', name: 'Mira', profession: 'Ranger', gender: 'Female' });
  // An earlier run started the adventure and stopped before its opening; this one resumes it.
  await callTool(env, 'anify_start_adventure', { operation_id: 'stopped-run', session_intent: 'new', area_id: 'market-servants-passage' }, 'stopped-run', thread);
  await callTool(env, 'anify_start_adventure', { operation_id: run, session_intent: 'resume' }, run, thread);
  const open = (narrative: string) => callTool(env, 'anify_apply_gm_resolution', {
    operation_id: run, resolution: { type: 'adventure', narrative, choices: ['Follow the light', 'Inspect the tracks', 'Call out'] },
  }, run, thread);
  const first = (await open('Mist gathers.')).result.structuredContent;
  assert.match(first.awaiting_player, NO_PLAYER_YET);
  const saved = await readUserState(env.USER_STATE, 'e2e-user');
  assert.deepEqual((await open('Mist gathers.')).result.structuredContent, first);
  assert.deepEqual((await open('Reworded mist gathers.')).result.structuredContent, first);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), saved);
  await assertOpeningRunWaits(env, run, thread);
});

test('a GM run that starts Campaign 0 only presents the opening Engine committed', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  const started = (await callTool(env, 'anify_start_adventure', {
    operation_id: 'present-run', session_intent: 'new', area_id: 'market-servants-passage',
  }, 'present-run', 'gm:intro')).result.structuredContent;
  assert.match(started.awaiting_player, NO_PLAYER_YET);
  await assertOpeningRunWaits(env, 'present-run', 'gm:intro');
});

test('a GM run that attaches Campaign 0 is told to present the opening, never to roll for it', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const attached = (await callTool(env, 'anify_start_adventure', { operation_id: 'attach-run', session_intent: 'resume' }, 'attach-run', 'gm:intro')).result.structuredContent;
  assert.match(attached.awaiting_player, /The opening is saved\. If the player has not acted yet, reply now/u);
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  for (const operation_id of ['attach-run', 'made-up']) {
    const { error } = (await callToolAllowError(env, 'anify_apply_gm_resolution', {
      operation_id, resolution: { type: 'adventure', narrative: 'The opening again.', choices: ['A', 'B', 'C'] },
    }, 'attach-run')).result.structuredContent;
    assert.equal(error.code, 'GM_AWAIT_PLAYER');
    assert.match(error.message, /If the player has not acted yet, reply now/u);
    assert.equal(error.next_step.tool, undefined);
    assert.doesNotMatch(JSON.stringify(error), /roll_check/u);
  }
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
});

test('the player\'s choice is played when the run that presented Campaign 0 stopped before or after it reached Engine', async () => {
  for (const stopped of ['before attaching', 'after restarting from town']) {
    const env = createEnv({ world: campaignZeroWorld() });
    const thread = 'gm:intro';
    await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
    if (stopped === 'before attaching') await openPainting(env);
    else await callTool(env, 'anify_start_adventure', { operation_id: 'stopped-run', session_intent: 'new', area_id: 'market-servants-passage' }, 'stopped-run', thread);
    await callTool(env, 'anify_start_adventure', { operation_id: 'choice-run', session_intent: 'resume' }, 'choice-run', thread);
    const check = (await callTool(env, 'roll_check', { action: CAMPAIGN_ZERO_OPENING.choices[0], ability: 'INT', dc: 10, stakes: 'None.' }, 'choice-run', thread)).result.structuredContent;
    assert.equal(check.status, 'resolved', stopped);
    const committed = (await callTool(env, 'anify_apply_gm_resolution', {
      operation_id: check.operation_id, resolution: { type: 'adventure', narrative: 'The stacks answer.', choices: ['A', 'B', 'C'], gold: 5 },
    }, 'choice-run', thread)).result.structuredContent;
    assert.equal(committed.save.turn_log.at(-1).player_action.choice, 1);
  }
});

test('a run that attaches Campaign 0 while a check is unfinished still recovers and commits that turn', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const operation_id = await playCampaignZeroCheck(env, 'Search the deep stacks');
  await callTool(env, 'anify_start_adventure', { operation_id: 'attach-run', session_intent: 'resume' }, 'attach-run', 'gm:intro');
  const recovered = await callTool(env, 'roll_check', { action: 'Go on', ability: 'INT', dc: 10, stakes: 'None.' }, 'attach-run', 'gm:intro');
  assert.equal(recovered.result.structuredContent.status, 'recovered');
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id, resolution: { type: 'adventure', narrative: 'The stacks yield a copy.', choices: ['A', 'B', 'C'], gold: 5 },
  }, 'attach-run', 'gm:intro');
  assert.equal(committed.result.structuredContent.save.turn_log.length, 2);
});

test('a native client without a trusted run id plays on after the opening, and an attached ordinary adventure accepts the action of that run', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  const roll = { action: 'Follow the light', ability: 'WIS(Perception)', dc: 10, stakes: 'Lose the trail.' };
  await assert.rejects(callTool(env, 'roll_check', { ...roll, operation_id: 'setup-turn' }), NO_PLAYER_YET);
  await callTool(env, 'anify_start_adventure', { operation_id: 'player-run', session_intent: 'resume' }, 'player-run', 'gm:late');
  assert.equal((await callTool(env, 'roll_check', roll, 'player-run', 'gm:late')).result.structuredContent.status, 'resolved');

  const native = createEnv();
  await initializeActiveAdventure(native);
  const check = (await callTool(native, 'roll_check', roll)).result.structuredContent;
  const committed = await callTool(native, 'anify_apply_gm_resolution', {
    operation_id: check.operation_id, resolution: { type: 'adventure', narrative: 'The light leads on.', choices: ['A', 'B', 'C'] },
  });
  assert.equal(committed.result.structuredContent.save.turn_log.length, 2);
});

test('every Campaign 0 player turn must commit an Anify feature', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const operation_id = await playCampaignZeroCheck(env, 'Search the deep stacks');
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  assert.equal((await paintingRequest(env, 'pending')).status, 200);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  const plain = { type: 'adventure', narrative: 'The stacks yield a hidden copy.', choices: ['A', 'B', 'C'] };
  for (const resolution of [plain, { ...plain, flags: ['decree-found'] }, { ...plain, relationChanges: [{ characterId: 'lynn_tale', favorability: 5 }] }]) {
    const rejected = await callToolAllowError(env, 'anify_apply_gm_resolution', { operation_id, resolution });
    const error = rejected.result.structuredContent.error;
    assert.equal(rejected.result.isError, true);
    assert.equal(error.code, 'GM_FEATURE_REQUIRED');
    assert.equal(error.next_step.tool, 'anify_apply_gm_resolution');
    assert.deepEqual(error.next_step.arguments, { operation_id, resolution: { type: 'adventure', narrative: plain.narrative, choices: plain.choices } });
    assert.equal(error.next_step.instruction, promptDocuments.find((document) => document.id === 'engine.protocol.028')!.content);
    assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  }
  const decree = { itemId: 'original-oracle-decree-copy', quantity: 1, name: 'Original Oracle Decree Copy' };
  for (const icon of ['decree.png', '/decree.png', '/r2/', '/r2/web/a decree.png', '/r2/web/../decree.png']) {
    const refused = await callToolAllowError(env, 'anify_apply_gm_resolution', { operation_id, resolution: { ...plain, items: [{ ...decree, icon }] } });
    assert.match(refused.error.message, /icon must be an http\(s\) URL, a \/r2\/ path or a single emoji/, icon);
  }
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  const committed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id,
    resolution: { ...plain, items: [{ ...decree, icon: '📜' }, { ...decree, itemId: 'sealed-copy', icon: '/r2/web/v1/worlds/印章.png' }] },
  });
  const save = committed.result.structuredContent.save;
  assert.equal(save.turn_log.length, 2);
  assert.equal(save.game.adventure.turnCount, 2);
  const icons = Object.fromEntries(save.game.inventory.map((entry: { itemId: string; icon?: string }) => [entry.itemId, entry.icon]));
  assert.equal(icons['original-oracle-decree-copy'], '📜');
  assert.equal(icons['sealed-copy'], '/r2/web/v1/worlds/印章.png');

  for (const feature of [
    { gold: 120 },
    { questOffers: [{ id: 'campaign-zero-oracle-doubt', name: 'Doubt in the Oracle', description: 'Trace the rewritten decree.', completionConditions: [{ type: 'flag_set', target: 'campaign-zero-oracle-doubt-traced' }] }] },
  ]) {
    const turn = await playCampaignZeroCheck(env, 'Press on');
    const result = await callTool(env, 'anify_apply_gm_resolution', { operation_id: turn, resolution: { ...plain, ...feature } });
    assert.equal(result.result.structuredContent.committed, true);
  }
});

test('Campaign 0 delivers its ten steps in order and corrects a stray turn on the same check', async () => {
  const world = campaignZeroWorld();
  world.enemies!.find((enemy) => enemy.id === 'corrupted-forest-wolf')!.health = 1;
  const env = createEnv({ world });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const { sessionId } = (await readUserState(env.USER_STATE, 'e2e-user')).save!.game.adventure!;
  const three = { type: 'adventure', narrative: 'The story moves on.', choices: ['A', 'B', 'C'] };
  const ending = { ...three, choices: [] };
  const gold = { ...three, gold: 5 };
  const battle = { ...ending, battle: { enemyId: 'corrupted-forest-wolf' } };
  const finale = { ...ending, adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } };
  // Combat wording never forces a battle into a door step, nor a second one into the finale.
  const check = async (step: number) => {
    const { result } = await callTool(env, 'roll_check', { action: 'Attack whatever comes next', ability: 'STR', dc: 12, stakes: 'Press on.' });
    assert.equal(result.structuredContent.actionKind, 'combat');
    assert.equal(result.structuredContent.campaignZeroStep.step, step);
    return result.structuredContent;
  };
  const commit = (operation_id: string, resolution: object) => callTool(env, 'anify_apply_gm_resolution', { operation_id, resolution });
  const refuse = async (checked: any, resolutions: object[]) => {
    const before = await readUserState(env.USER_STATE, 'e2e-user');
    for (const resolution of resolutions) {
      const { error } = (await callToolAllowError(env, 'anify_apply_gm_resolution', { operation_id: checked.operation_id, resolution })).result.structuredContent;
      assert.equal(error.code, 'GM_FEATURE_REQUIRED');
      assert.ok(error.message.includes(`step ${checked.campaignZeroStep.step} of 10`));
      assert.ok(error.message.includes(checked.campaignZeroStep.story));
      assert.ok(error.message.includes(checked.campaignZeroStep.commit));
      assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
    }
  };

  for (const step of [1, 2, 3]) {
    const { result } = await callTool(env, 'roll_check', { action: 'Press on', ability: 'INT', dc: 12, stakes: 'Press on.' });
    assert.equal(result.structuredContent.campaignZeroStep.step, step);
    await refuse(result.structuredContent, [three]);
    await commit(result.structuredContent.operation_id, gold);
  }
  for (const [step, showcase] of [[4, 'illustration'], [5, 'illustration'], [6, 'illustration'], [7, 'video'], [8, 'image']] as const) {
    const checked = await check(step);
    const other = showcase === 'video' ? 'image' : 'video';
    await refuse(checked, [three, gold, { ...three, showcase: other }, battle, finale, { ...finale, showcase }]);
    if (showcase === 'illustration') {
      await callTool(env, 'anify_generate_adventure_image', { adventure_session_id: sessionId, operation_id: checked.operation_id, summary: 'The door.', prompt: 'A door.' });
    }
    const committed = await commit(checked.operation_id, { ...three, showcase });
    assert.equal(committed.result.structuredContent.save.turn_log.at(-1).check.check_id, checked.check_id);
  }

  const beast = await check(9);
  await refuse(beast, [three, gold, finale]);
  await commit(beast.operation_id, battle);
  const battling = await readUserState(env.USER_STATE, 'e2e-user');
  assert.equal(battling.save!.game.resumeCheckpoint.stateNode, 'battle.await_action');
  for (const key of ['painting', 'battle']) {
    const result = await (await paintingRequest(env, key)).json() as any;
    assert.equal(result.record.game.resumeCheckpoint.stateNode, 'battle.await_action');
    assert.equal(result.prologue, 'resume');
  }
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), battling);
  for (let turn = 1; (await readUserState(env.USER_STATE, 'e2e-user')).save!.game.battleState; turn += 1) {
    assert.ok(turn <= 20, 'A beast with one health must fall.');
    await callTool(env, 'anify_game_action', { operation_id: `strike-${turn}`, command: 'battle.attack corrupted-forest-wolf' });
  }

  const fall = await check(10);
  await refuse(fall, [three, gold, battle]);
  const completed = await commit(fall.operation_id, finale);
  assert.equal(completed.result.structuredContent.save.game.adventure, null);
  assert.equal(completed.result.structuredContent.save.game.currentAreaId, 'aurora-crystal-healer');
});

test('Campaign 0 showcase serves fixed media through the regular tools and commits its steps in order', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const sessionId = (await readUserState(env.USER_STATE, 'e2e-user')).save!.game.adventure!.sessionId;
  const media = (kind: 'image' | 'video', extra: Record<string, string> = {}) => callTool(env, `anify_generate_adventure_${kind}`, {
    adventure_session_id: sessionId, summary: 'The sealed door.', prompt: 'Chains over a white door.', ...extra,
  });
  const commit = (operation_id: string, showcase: string) => callTool(env, 'anify_apply_gm_resolution', {
    operation_id, resolution: { type: 'adventure', narrative: 'The door answers.', choices: ['A', 'B', 'C'], showcase },
  });
  const unlocked = async () => {
    const response = await handleRequest(new Request('https://engine.test/api/v1/player/save', { headers: { authorization: `Bearer ${TEST_TOKEN}` } }), env);
    return ((await response.json()) as any).record.game.mediaUnlocked;
  };
  const fixedAsset = async (taskId: string) => (await env.ADVENTURE_MEDIA!.getByName('e2e-user').get(taskId))!.fixed_asset;

  assert.deepEqual(await unlocked(), { image: false, video: false });
  await assert.rejects(media('video'), /unlocks the video memory/);
  await assert.rejects(media('image'), /unlocks the album memory/);
  for (const index of [1, 2, 3]) {
    const operation_id = await playCampaignZeroCheck(env, 'Touch the sealed door');
    await assert.rejects(commit(operation_id, 'illustration'), /needs its illustration first/);
    const illustration = (await media('image', { operation_id })).result.structuredContent;
    assert.equal(illustration.status, 'completed');
    assert.equal(new URL(illustration.url).pathname, `/r2/intro/immersive-${index}.png`);
    assert.equal((await commit(operation_id, 'illustration')).result.structuredContent.committed, true);
  }
  const videoTurn = await playCampaignZeroCheck(env, 'Approach the girl in the star sea');
  await assert.rejects(media('image', { operation_id: videoTurn }), /only its three door scenes/);
  await assert.rejects(commit(videoTurn, 'image'), /step 7 of 10/);
  await commit(videoTurn, 'video');
  assert.deepEqual(await unlocked(), { image: false, video: true });
  const video = (await media('video')).result.structuredContent;
  assert.equal(video.status, 'running');
  assert.equal(await fixedAsset(video.task_id), 'intro/gen-1.mp4');
  await assert.rejects(media('image'), /unlocks the album memory/);

  const albumTurn = await playCampaignZeroCheck(env, 'Meet her gaze');
  const committed = await commit(albumTurn, 'image');
  assert.equal(committed.result.structuredContent.save.game.adventure.showcase, 5);
  assert.deepEqual(await unlocked(), { image: true, video: true });
  assert.equal(await fixedAsset((await media('image')).result.structuredContent.task_id), 'intro/gen-1.png');
});

test('Campaign 0 restarts from its origin town with the opening recommitted', async () => {
  const env = createEnv({ world: campaignZeroWorld() });
  await callTool(env, 'anify_save_initialize', { operation_id: 'zero-setup', name: 'Mira', profession: 'Archivist', gender: 'Female' });
  await openPainting(env);
  const returnOperation = (await callTool(env, 'anify_begin_operation', {})).result.structuredContent.operation_id;
  const returned = await callTool(env, 'anify_game_action', { operation_id: returnOperation, command: 'adventure.return' });
  assert.equal(returned.result.structuredContent.save.game.currentAreaId, 'chaos-space');
  assert.equal(returned.result.structuredContent.save.game.adventure, null);

  const startOperation = (await callTool(env, 'anify_begin_operation', {})).result.structuredContent.operation_id;
  const restarted = await callTool(env, 'anify_start_adventure', {
    operation_id: startOperation, session_intent: 'new', area_id: 'market-servants-passage',
  }, undefined, 'gm:campaign-zero-restart');
  const save = restarted.result.structuredContent.save;
  assert.equal(save.game.adventure.campaignZero, true);
  assert.equal(save.game.adventure.gmThreadId, 'gm:campaign-zero-restart');
  assert.equal(save.game.adventure.phase, 'active');
  assert.equal(save.turn_log.length, 2);
  assert.equal(save.turn_log.at(-1).narration, CAMPAIGN_ZERO_OPENING.narrative);

  const completeOperation = await playCampaignZeroCheck(env, 'Fall through the hole');
  const completed = await callTool(env, 'anify_apply_gm_resolution', {
    operation_id: completeOperation,
    resolution: { type: 'adventure', narrative: 'A falling star lands on the plaza.', choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } },
  });
  assert.equal(completed.result.structuredContent.save.game.currentAreaId, 'aurora-crystal-healer');
  const finished = await readUserState(env.USER_STATE, 'e2e-user');
  const replay = await (await paintingRequest(env)).json() as any;
  assert.equal(replay.prologue, 'completed');
  assert.equal(replay.record.game.adventure, null);
  assert.equal((await paintingRequest(env, 'new-click')).status, 409);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), finished);
});

test('an admin edit of an active companion adventure cannot change whose adventure it is or reach reality', async () => {
  const env = createEnv();
  await initializeActiveAdventure(env);
  allowAdminSaveAccess(env);
  const reality = (await readUserState(env.USER_STATE, 'e2e-user')).save;
  const post = async (path: string, body: unknown) => {
    const response = await handleRequest(new Request(`https://engine.test/api/v1/player/${path}`, { method: 'POST',
      headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), env);
    assert.equal(response.status, 200);
    return response.json() as Promise<any>;
  };
  const { companion } = await post('companions', { name: 'Mo', description: 'Quiet.' });
  const slot = { worldId: 'anthromyth', companionId: companion.id };
  await post('adventure/enter', { ...slot, language: 'en' });
  const { version, save } = await readUserState(env.USER_STATE, 'e2e-user');
  const put = (record: unknown) => handleRequest(new Request('https://engine.test/api/v1/admin/players/e2e-user/save', { method: 'PUT',
    headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ record, expectedVersion: version }) }), env);
  for (const record of [reality, { ...save, game: { ...save!.game, companion: { ...companion, description: 'Forged.' } } }]) {
    const response = await put(record);
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'save_slot_mismatch' });
  }
  // A stale page is refused before anything is recorded: not even the account version or a receipt changes.
  const stale = await handleRequest(new Request('https://engine.test/api/v1/player/action', { method: 'POST',
    headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': 'stale-page' }, body: JSON.stringify({ command: 'inventory.drop return-scroll 1' }) }), env);
  assert.equal(stale.status, 409);
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), await readUserState(env.USER_STATE, 'e2e-user', ['op:stale-page']));
  assert.equal((await readUserState(env.USER_STATE, 'e2e-user')).version, version);
  assert.equal(await env.USER_STATE.getByName('e2e-user').getReceiptJson('stale-page', 'browser-game-action'), null);

  const edited = structuredClone(save!);
  edited.game.player.gold = 77;
  assert.equal((await put(edited)).status, 200);
  assert.equal((await readUserState(env.USER_STATE, 'e2e-user')).save!.game.player.gold, 77);
  await post('adventure/leave', slot);
  assert.deepEqual((await readUserState(env.USER_STATE, 'e2e-user')).save, reality);
});

test('MCP traces keep a private companion out of the log and leave ordinary prompts readable', async (t) => {
  const env = { ...createEnv(), ANIFY_ENABLE_MCP_TRACE: '1' } as unknown as ReturnType<typeof createEnv>;
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => { lines.push(line); });
  await initializeActiveAdventure(env);
  const image = async () => callTool(env, 'anify_generate_adventure_image', {
    adventure_session_id: (await readUserState(env.USER_STATE, 'e2e-user')).save!.game.adventure!.sessionId, summary: 'Pier', prompt: 'Two figures on a pier.' });
  await image();
  assert.match(lines.at(-1)!, /Two figures on a pier\./);
  await runOperationStage({ namespace: env.USER_STATE, uid: 'e2e-user', operationId: 'companion', stage: 'test', arguments: {}, execute: async (state) => {
    state.save!.game.companion = { id: 'companion-1', name: 'Hidden Mo', description: 'Private fox.' };
    return {};
  } });
  const result = await image();
  assert.match(result.result.structuredContent.prompt, /Hidden Mo, the player's companion: Private fox\./);
  await callTool(env, 'anify_save_get', {});
  assert.match(lines.at(-2)!, /Two figures on a pier\./);
  assert.doesNotMatch(lines.join('\n'), /Hidden Mo|Private fox/);
});

test('a reality save created in another world before the restriction stays playable and is never moved', async () => {
  const worldData = new MemoryKV({ ...promptValues, ...Object.fromEntries(['anthromyth', 'legacy-world', 'world-one'].map((id) => publishedWorld(companionWorld(id)))) }) as unknown as KVNamespace;
  const env = createEnv({ worldData });
  const legacy = await initializeCanonicalGame({ provider: new KvDataProvider(worldData), uid: 'e2e-user', worldId: 'legacy-world', language: 'en',
    profile: { name: 'Old', profession: '', gender: '', other: '' } });
  await runOperationStage({ namespace: env.USER_STATE, uid: 'e2e-user', operationId: 'legacy', stage: 'test', arguments: {}, execute: async (state) => { state.save = legacy; return {}; } });
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await handleRequest(new Request(`https://engine.test/api/v1/player/${path}`, { method,
      headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
    return { status: response.status, body: await response.json() as any };
  };
  const stored = async () => (await readUserState(env.USER_STATE, 'e2e-user')).save;

  assert.equal((await call('GET', 'save')).body.record.game.worldId, 'legacy-world');
  assert.deepEqual(await call('POST', 'save', { name: 'New', worldId: 'anthromyth' }), { status: 409, body: { error: 'save_already_initialized' } });
  assert.deepEqual(await call('POST', 'world', { worldId: 'anthromyth', language: 'en' }), { status: 409, body: { error: 'world_switch_requires_enter' } });
  await assert.rejects(callTool(env, 'anify_save_initialize', { operation_id: 'legacy-force', name: 'X', profession: 'X', gender: 'X', world_id: 'legacy-world', force: true }), /Reality exists only/);
  assert.deepEqual(await stored(), JSON.parse(JSON.stringify(legacy)));

  assert.equal((await call('POST', 'world', { worldId: 'legacy-world', language: 'en' })).status, 200);
  assert.equal((await call('POST', 'action', { command: 'inventory.drop potion 1' })).status, 200);
  const played = await stored();
  assert.equal(played!.game.inventory[0]!.quantity, 4);
  const { companion } = (await call('POST', 'companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'world-one', companionId: companion.id };
  assert.equal((await call('POST', 'adventure/enter', { ...slot, language: 'en' })).status, 200);
  assert.equal((await call('POST', 'adventure/leave', slot)).status, 200);
  assert.deepEqual(await stored(), played);
});

test('a world storage failure inside an adventure is an error, not a closed world, and writes nothing', async () => {
  const values: Record<string, string> = { ...promptValues, ...Object.fromEntries(['anthromyth', 'world-one'].map((id) => publishedWorld(companionWorld(id)))) };
  let failing = false;
  const worldData = new MemoryKV(values);
  const read = worldData.get.bind(worldData);
  worldData.get = async (key) => {
    if (failing && key.startsWith('worlds:')) throw new Error('KV GET failed: 503 Service Unavailable');
    return read(key);
  };
  const env = createEnv({ worldData: worldData as unknown as KVNamespace });
  const post = async (path: string, body: unknown) => {
    const response = await handleRequest(new Request(`https://engine.test/api/v1/player/${path}`, { method: 'POST',
      headers: { authorization: `Bearer ${TEST_TOKEN}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), env);
    return { status: response.status, body: await response.json() as any };
  };
  assert.equal((await post('save', { name: 'Mira', language: 'en' })).status, 200);
  const { companion } = (await post('companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'world-one', companionId: companion.id };
  assert.equal((await post('adventure/enter', { ...slot, language: 'en' })).status, 200);
  await callTool(env, 'anify_start_adventure', { operation_id: 'open', session_intent: 'new', area_id: 'wilds' });
  await callTool(env, 'anify_apply_gm_resolution', { operation_id: 'open', resolution: { type: 'adventure', narrative: 'Opening.', choices: ['One', 'Two', 'Three'] } });
  await callTool(env, 'roll_check', { action: 'Search', ability: 'INT', dc: 10, stakes: 'None' });
  const before = await readUserState(env.USER_STATE, 'e2e-user');
  const action = { command: 'inventory.drop potion 1', active: slot };

  failing = true;
  assert.deepEqual(await post('action', action), { status: 500, body: { error: 'internal_error' } });
  assert.deepEqual(await post('adventure/leave', slot), { status: 500, body: { error: 'internal_error' } });
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before);
  failing = false;
  assert.deepEqual(await post('adventure/leave', slot), { status: 409, body: { error: 'pending_turn' } });

  await worldData.delete('worlds:world-one:published');
  assert.deepEqual(await post('action', action), { status: 404, body: { error: 'world_not_available' } });
  assert.deepEqual(await readUserState(env.USER_STATE, 'e2e-user'), before, 'neither the save, the pending turn nor the version changes');
  assert.deepEqual(await post('adventure/leave', slot), { status: 200, body: { active: null } });
});
