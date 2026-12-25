import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';
import { mediaResult } from '../../worker/media-assets.ts';
import type { MediaJob } from '../../worker/media-model.ts';
import { completeMedia, type Account } from '../helpers/engine-client.ts';
import { startLocalEngine } from '../helpers/local-engine.ts';

// The real Worker, Durable Objects and R2 in workerd, on temporary storage with outbound requests refused.
describe('media bookmarks on isolated storage', { concurrency: false }, () => {
  let engine: Awaited<ReturnType<typeof startLocalEngine>>;
  const API = '/api/v1/player';
  type Slot = { worldId: string; companionId: string };
  type Media = Awaited<ReturnType<typeof completeMedia>>;

  before(async () => {
    engine = await startLocalEngine();
    await engine.seedReality('A');
    await engine.seedReality('B');
  });
  after(async () => {
    assert.deepEqual(engine.refused, [], 'no request may leave the fixture');
    await engine.dispose();
  });

  const call = async (account: Account, method: string, path: string, body?: unknown, key: string = crypto.randomUUID()) => {
    const response = await engine.request(account, method, `${API}${path}`, body, { 'idempotency-key': key });
    return { status: response.status, body: await response.json() as any };
  };
  const ok = async (...args: Parameters<typeof call>) => {
    const result = await call(...args);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  const companion = async (account: Account): Promise<string> => (await ok(account, 'POST', '/companions', { name: 'Mo', description: 'A cartographer.' })).companion.id;
  const enter = (account: Account, slot: Slot) => ok(account, 'POST', '/adventure/enter', { ...slot, language: 'en' });
  const leave = (account: Account, slot: Slot) => ok(account, 'POST', '/adventure/leave', slot);
  const list = (account: Account) => ok(account, 'GET', '/media-bookmarks');
  const ids = async (account: Account) => (await list(account)).items.map(({ taskId }: { taskId: string }) => taskId);
  const body = ({ active, sourceSessionId, taskId }: Media, saved: boolean) => ({ active, sourceSessionId, taskId, saved });
  const set = (account: Account, media: Media, saved: boolean, key?: string) => call(account, 'POST', '/media-bookmarks', body(media, saved), key);
  const media = (account: Account, kind: 'image' | 'video' = 'image') => completeMedia(engine, account, kind);
  const SAVED = { status: 200, body: { saved: true } };
  const REMOVED = { status: 200, body: { saved: false } };
  const conflict = (error: string) => ({ status: 409, body: { error } });
  const pending = async (account: Account) => (await engine.tool(account, 'anify_pending_turn_get')).turn;

  test('each save of each account keeps its own bookmarks through switches and a restart', async () => {
    const [mo, kai] = [await companion('A'), await companion('A')];
    const slots = [{ worldId: 'world-one', companionId: mo }, { worldId: 'world-one', companionId: kai }, { worldId: 'world-two', companionId: mo }];
    const reality = { A: await media('A'), B: await media('B', 'video') };
    for (const account of ['A', 'B'] as const) {
      assert.deepEqual(await list(account), { active: null, items: [] });
      assert.deepEqual(await set(account, reality[account], true), SAVED);
    }
    const kept: Media[] = [];
    for (const slot of slots) {
      await enter('A', slot);
      assert.deepEqual(await list('A'), { active: slot, items: [] });
      const made = await media('A', slot.worldId === 'world-two' ? 'video' : 'image');
      assert.deepEqual(await set('A', made, true), SAVED);
      kept.push(made);
      await leave('A', slot);
    }
    await engine.reload();

    const [item, ...rest] = (await list('A')).items;
    assert.deepEqual(rest, []);
    assert.deepEqual({ ...item, url: null }, { taskId: reality.A.taskId, sourceSessionId: reality.A.sourceSessionId, createdAt: new Date(item.createdAt).toISOString(),
      kind: 'image', summary: 'A synthetic image.', url: null }, 'no prompt, status or owner field');
    assert.deepEqual((await list('B')).items.map(({ taskId, kind }: any) => [taskId, kind]), [[reality.B.taskId, 'video']]);
    for (const [index, slot] of slots.entries()) {
      await enter('A', slot);
      const { active, items } = await list('A');
      assert.deepEqual([active, items.map(({ taskId }: any) => taskId)], [slot, [kept[index]!.taskId]]);
      const file = await fetch(items[0].url);
      assert.deepEqual([file.status, file.headers.get('content-type')], [200, slot.worldId === 'world-two' ? 'video/mp4' : 'image/png']);
      assert.equal(new URL(items[0].url).pathname, slot.worldId === 'world-two' ? '/r2/intro/gen-1.mp4' : `/api/v1/adventure-media/${kept[index]!.taskId}/asset`);
      await leave('A', slot);
    }
    assert.deepEqual(await set('A', reality.A, false), REMOVED);
    assert.deepEqual(await set('B', reality.B, false), REMOVED);
  });

  test('an older session of the same save stays listed and removable but accepts nothing new', async () => {
    const slot = { worldId: 'world-one', companionId: await companion('A') };
    await enter('A', slot);
    const [first, unsaved] = [await media('A'), await media('A', 'video')];
    assert.deepEqual(await set('A', first, true), SAVED);
    const { game } = await engine.save('A');
    const turn = await engine.tool('A', 'roll_check', { adventure_session_id: first.sourceSessionId, revision: game.resumeCheckpoint.revision,
      action: 'Go home', ability: 'INT', dc: 10, stakes: 'None.' }, { thread: game.adventure.gmThreadId });
    await engine.tool('A', 'anify_apply_gm_resolution', { operation_id: turn.operation_id,
      resolution: { type: 'adventure', narrative: 'Home.', choices: [], adventureEnd: { reason: 'completed' } } }, { thread: game.adventure.gmThreadId });
    assert.equal((await engine.save('A')).game.adventure, null);
    assert.deepEqual(await set('A', unsaved, true), conflict('adventure_session_changed'));

    const second = await media('A');
    assert.notEqual(second.sourceSessionId, first.sourceSessionId);
    assert.deepEqual(await set('A', second, true), SAVED);
    assert.deepEqual(await ids('A'), [second.taskId, first.taskId]);
    assert.deepEqual(await set('A', unsaved, true), conflict('adventure_session_changed'));
    assert.deepEqual(await set('A', { ...unsaved, sourceSessionId: second.sourceSessionId }, true), { status: 404, body: { error: 'media_not_found' } });
    assert.deepEqual(await set('A', first, false), REMOVED);
    assert.deepEqual(await ids('A'), [second.taskId]);
    assert.equal((await engine.request('A', 'GET', `/api/v1/adventure-media/${first.taskId}`)).status, 200, 'the task itself remains');
    await leave('A', slot);
  });

  test('retries, double clicks and reused keys settle on one relation', async () => {
    const made = await media('B');
    const results = await Promise.all(['same', 'same', 'click-2', 'click-3'].map((key) => set('B', made, true, key)));
    for (const result of results) assert.deepEqual(result, SAVED);
    const [item, ...rest] = (await list('B')).items;
    assert.deepEqual(rest, []);
    assert.deepEqual(await set('B', made, true), SAVED);
    assert.equal((await list('B')).items[0].createdAt, item.createdAt);
    assert.deepEqual(await set('B', made, false, 'same'), conflict('idempotency_key_reused'));
    for (const key of ['off', 'off', 'off-again']) assert.deepEqual(await set('B', made, false, key), REMOVED);
    assert.deepEqual(await set('B', made, true, 'same'), SAVED, 'a late retry answers with its original result');
    assert.deepEqual(await ids('B'), [], 'and writes nothing');
  });

  test('foreign, malformed and unfinished requests change nothing, with a checked turn left untouched', async () => {
    const [mine, foreign] = [await media('B'), await media('A')];
    assert.deepEqual(await set('B', mine, true), SAVED);
    const { game } = await engine.save('B');
    await engine.tool('B', 'roll_check', { adventure_session_id: mine.sourceSessionId, revision: game.resumeCheckpoint.revision,
      action: 'Look', ability: 'INT', dc: 10, stakes: 'None.' }, { thread: game.adventure.gmThreadId });
    const before = [await engine.save('B'), await pending('B'), await ids('B')];
    const send = (change: Record<string, unknown>, key?: string) => call('B', 'POST', '/media-bookmarks', { ...body(mine, true), ...change }, key);
    const missing = { status: 404, body: { error: 'media_not_found' } };
    for (const saved of [true, false]) {
      assert.deepEqual(await set('B', foreign, saved), missing);
      assert.deepEqual(await set('B', { ...foreign, sourceSessionId: mine.sourceSessionId }, saved), missing);
      assert.deepEqual(await send({ saved, taskId: crypto.randomUUID() }), missing);
    }
    assert.deepEqual(await send({ active: { worldId: 'world-one', companionId: 'companion-x' } }), conflict('active_slot_mismatch'));
    for (const active of [undefined, 'reality', {}, { worldId: 'world-one' }]) assert.deepEqual(await send({ active }), { status: 400, body: { error: 'invalid_active' } });
    for (const change of [{ title: 'Mine' }, { url: 'https://x.invalid' }, { uid: engine.uids.A }, { saved: 'yes' }, { taskId: '../x' }, { sourceSessionId: '' }]) {
      assert.deepEqual(await send(change), { status: 400, body: { error: 'invalid_media_bookmark' } });
    }
    assert.deepEqual(await send({}, ''), { status: 400, body: { error: 'invalid_idempotency_key' } });
    for (const method of ['GET', 'POST']) assert.equal((await engine.request('B', method, `${API}/media-bookmarks`, undefined, { authorization: '' })).status, 401);

    const unfinished = await engine.tool('B', 'anify_generate_adventure_image', { adventure_session_id: mine.sourceSessionId, summary: 'Soon.', prompt: crypto.randomUUID() },
      { thread: game.adventure.gmThreadId });
    assert.deepEqual(await send({ taskId: unfinished.task_id }), conflict('media_not_ready'));

    assert.ok(before[1], 'a checked turn is pending');
    assert.deepEqual([await engine.save('B'), await pending('B'), await ids('B')], before);
    assert.deepEqual(await set('B', mine, false), REMOVED);
    assert.deepEqual([await engine.save('B'), await pending('B')], before.slice(0, 2));
  });

  test('links stay the same between reads, expire, and lost files stay listed until removed', async () => {
    const slot = { worldId: 'world-two', companionId: await companion('A') };
    const rendered = await media('A');
    assert.deepEqual(await set('A', rendered, true), SAVED);
    const read = async () => (await list('A')).items[0];
    const now = Date.now;
    Date.now = () => now() - 31 * 60 * 1000;
    const expired = await mediaResult({ task_id: rendered.taskId, status: 'completed', asset_key: 'x' } as MediaJob, engine.uids.A, engine.url.origin, engine.mediaSigningKey)
      .finally(() => { Date.now = now; });
    assert.equal((await fetch(expired.url!)).status, 404);
    const window = () => Math.floor(now() / (15 * 60 * 1000));
    let links: string[], before: number;
    do {
      before = window();
      links = [(await read()).url];
      await new Promise((resolve) => setTimeout(resolve, 1100));
      links.push((await read()).url);
    } while (before !== window());
    assert.equal(links[0], links[1]);
    assert.equal((await fetch(links[0]!)).status, 200);

    await engine.loseAssets('ANIFY_MEDIA_ASSETS', [`private-adventure-media/${rendered.taskId}.png`]);
    const lost = await read();
    assert.deepEqual([lost.taskId, lost.kind, lost.summary, lost.url], [rendered.taskId, 'image', 'A synthetic image.', null]);
    assert.deepEqual(await set('A', rendered, true), conflict('media_not_ready'));
    assert.deepEqual(await set('A', rendered, false), REMOVED);
    assert.deepEqual(await ids('A'), []);

    await enter('A', slot);
    const fixed = await media('A', 'image');
    assert.deepEqual(await set('A', fixed, true), SAVED);
    assert.equal((await read()).url, `${engine.url.origin}/r2/intro/gen-1.png`);
    await engine.loseAssets('GS_ASSETS', ['intro/gen-1.png']);
    assert.equal((await read()).url, null);
    assert.deepEqual(await set('A', fixed, false), REMOVED);
    await leave('A', slot);
  });

  test('requests racing a switch either land in their own save or nowhere', async () => {
    const slot = { worldId: 'world-one', companionId: await companion('A') };
    await enter('A', slot);
    const made = await media('A');
    for (let round = 0; round < 5; round += 1) {
      const [result, read] = await Promise.all([set('A', made, true), list('A'), leave('A', slot)]);
      assert.ok(result.status === 200 || ['active_slot_mismatch', 'slot_changed'].includes(result.body.error), JSON.stringify(result));
      if (read.active === null) assert.deepEqual(read.items, []);
      assert.deepEqual(await list('A'), { active: null, items: [] });
      assert.deepEqual(await set('A', made, true), conflict('active_slot_mismatch'));
      await enter('A', slot);
      assert.deepEqual(await ids('A'), result.status === 200 ? [made.taskId] : []);
      assert.deepEqual(await set('A', made, false), REMOVED);
    }
    await leave('A', slot);
  });

  test('a reset drops every relation and no late or replayed request restores one', async () => {
    await ok('C', 'POST', '/save', { name: 'Player C', language: 'en' });
    const slot = { worldId: 'world-one', companionId: await companion('C') };
    const old = await media('C');
    await set('C', old, true, 'first');
    await enter('C', slot);
    const inside = await media('C');
    await set('C', inside, true);
    await leave('C', slot);

    // An authorized GM replacement renews reality only, so only its bookmarks go.
    await engine.tool('C', 'anify_save_initialize', { operation_id: 'renew', name: 'Renewed', profession: 'X', gender: 'X', force: true });
    assert.deepEqual(await ids('C'), []);
    assert.deepEqual(await set('C', old, true), conflict('adventure_session_changed'));
    await enter('C', slot);
    assert.deepEqual(await ids('C'), [inside.taskId]);

    const racing = await Promise.all([set('C', inside, true, 'late'), set('C', inside, false), ok('C', 'DELETE', '/save'), set('C', inside, true)]);
    for (const { status } of racing.filter((result): result is Awaited<ReturnType<typeof set>> => 'status' in result && 'body' in result)) assert.ok([200, 409].includes(status));
    assert.deepEqual(await list('C'), { active: null, items: [] });
    await engine.reload();
    await ok('C', 'POST', '/save', { name: 'Again', language: 'en' });
    const fresh = await media('C');
    for (const [stale, key] of [[old, 'first'], [old], [inside, 'late'], [inside]] as Array<[Media, string?]>) {
      assert.equal((await set('C', stale, true, key)).status, 409);
      assert.equal((await set('C', { ...stale, active: null, sourceSessionId: fresh.sourceSessionId }, true)).status, 404);
    }
    assert.deepEqual(await list('C'), { active: null, items: [] });
    assert.deepEqual(await set('C', fresh, true), SAVED);
    assert.deepEqual(await ids('C'), [fresh.taskId]);
  });
});
