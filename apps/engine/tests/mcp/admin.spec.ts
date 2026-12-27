import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ADMIN_TOKEN, allowAdmin, CHECK, createEnv, openAdventure, player, refuseCommit, replaceSave, saveEditor,
  send, state, TOKEN, tool, UID,
} from '../helpers/engine-env.ts';
import { promptDocuments } from '../helpers/prompt-fixture.ts';
import { publishedPromptsResponse } from '../../worker/prompt-runtime.ts';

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
  // Only the exact answer of the access check opens a save, not every answer without a refusal.
  for (const status of [200, 500]) {
    allowAdmin(env, async () => new Response(null, { status }));
    assert.deepEqual([await read(), (await replaceSave(env, save)).status], [503, 503]);
  }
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
  for (const field of ['currentAreaId', 'pendingQuestOffers']) {
    assert.deepEqual(await put(`without-${field}`, { ...record, game: { ...record.game, [field]: undefined } }), { status: 400, body: { error: 'invalid_save_record' } });
  }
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
  assert.equal((await player(env, 'POST', 'action', { command: 'inventory.drop return-scroll 1', active: null }, 'stale-page')).status, 409);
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
  // What Shell gets through its binding.
  const latest = async (etag?: string) => {
    const response = await publishedPromptsResponse(new Request('https://engine.internal/', { headers: etag ? { 'if-none-match': etag } : {} }), env);
    return { status: response.status, etag: response.headers.get('etag')!, body: response.status === 200 ? await response.json() as any : null };
  };
  const save = async (expectedRevision: number, documents: unknown) => (await request('admin/state', 'PUT', { expectedRevision, documents })).status;
  const publish = async (expectedRevision: number) => (await request('admin/publish', 'POST', { expectedRevision })).status;
  const host = (documents: typeof promptDocuments) => documents.find(({ id }) => id === 'host.base')!;
  assert.equal((await request('admin/state', 'GET', undefined, TOKEN)).status, 403);
  assert.equal((await request('admin/state', 'GET', undefined, 'invalid')).status, 401);
  for (const token of [TOKEN, ADMIN_TOKEN]) assert.equal((await send(env, '/api/v1/prompts/latest', { token })).status, 404);
  const { body: draft } = await request('admin/state');
  assert.equal(draft.revision, 1);
  host(draft.documents).content = 'Updated host instructions.';
  draft.documents.push({ id: 'gm.test', title: 'Test prompt', category: 'gm', content: 'Test', filePath: null, variables: [] });
  assert.deepEqual([await save(1, draft.documents), await save(1, draft.documents)], [200, 409]);
  const first = await latest();
  assert.equal(first.body.revision, 1, 'saving a draft cannot change runtime prompts');
  assert.deepEqual([await publish(1), await publish(2)], [409, 200]);
  const second = await latest(first.etag);
  assert.deepEqual([second.body.revision, host(second.body.documents).content], [2, 'Updated host instructions.']);
  assert.equal((await latest(second.etag)).status, 304);
  const read = await tool(env, 'anify_prompt_get', { ids: ['gm-adventure', 'host.base'] });
  assert.deepEqual([read.revision, host(read.documents).content], [2, 'Updated host instructions.']);
  assert.notEqual(host((await request('admin/history/1')).body.documents).content, 'Updated host instructions.');
  assert.deepEqual([(await request('admin/history')).status, (await request('admin/history/999')).status], [200, 404]);

  // A malformed draft is not saved, and an incomplete one is not published.
  assert.equal(await save(2, promptDocuments.map((document) => (document.id === 'host.turn' ? { ...document, content: '{{unknown}}' } : document))), 400);
  assert.equal(await save(2, promptDocuments.filter(({ id }) => id !== 'host.base')), 200);
  assert.equal(await publish(3), 400);
  assert.equal((await latest()).body.revision, 2);
  assert.deepEqual([await save(3, promptDocuments), await publish(4)], [200, 200]);
  await env.PROMPT_DB!.prepare("UPDATE users SET role = 'member'").run();
  assert.equal(await save(5, promptDocuments), 403);
});
