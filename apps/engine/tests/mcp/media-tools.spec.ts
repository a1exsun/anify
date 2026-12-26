import assert from 'node:assert/strict';
import test from 'node:test';

import { adventureMediaStatus, generateAdventureMedia } from '../../worker/adventure-media.ts';
import { CHECK, commit, createEnv, openAdventure, player, send, state, tool, UID } from '../helpers/engine-env.ts';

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
  assert.equal((await player(env, 'POST', 'action', { command: 'inventory.drop return-scroll 1', active: null })).status, 200, 'a changed save keeps its picture');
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
