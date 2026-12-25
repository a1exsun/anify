import assert from 'node:assert/strict';
import test from 'node:test';
import { listMediaBookmarks, setMediaBookmark } from '../../worker/media-bookmarks.ts';
import type { MediaJob } from '../../worker/media-model.ts';
import { runOperationStage, withUserStateStub, type UserStateStageContext } from '../../worker/operation-store.ts';
import { AdventureMediaBinding, UserStateBinding, userStateNamespace } from '../helpers/user-state-fixture.ts';

// Interleavings that need an exact moment; the real Worker runs in tests/mcp/media-bookmarks.spec.ts.
const SLOT = { worldId: 'world-one', companionId: 'companion-1' };
const TASK = '00000000-0000-4000-8000-000000000001';
const game = (sessionId: string) => ({ game: { adventure: { sessionId, gmThreadId: null } } }) as unknown as NonNullable<UserStateStageContext['save']>;
const job = { task_id: TASK, adventure_session_id: 'session-1', kind: 'image', status: 'completed', summary: 'A pier.', prompt: 'secret', asset_key: 'private/1.png' } as MediaJob;

async function fixture(jobs: MediaJob[] = [job]) {
  const state = userStateNamespace();
  let interfere: (() => Promise<unknown>) | undefined;
  let reads = 0;
  const media = async <T>(result: T): Promise<T> => {
    reads += 1;
    const run = interfere;
    interfere = undefined;
    await run?.();
    return result;
  };
  // Both namespaces go through the RPC entrypoints local development uses, so a missing forward fails here.
  const userState = new UserStateBinding({} as ExecutionContext, { USER_STATE: state } as never);
  const adventureMedia = new AdventureMediaBinding({} as ExecutionContext, { ADVENTURE_MEDIA: { getByName: () => ({
    get: (id: string) => media(jobs.find((entry) => entry.task_id === id) ?? null),
    getMany: (ids: string[]) => media(jobs.filter((entry) => ids.includes(entry.task_id))),
  }) } } as never);
  const env = {
    USER_STATE: userState, ADVENTURE_MEDIA: adventureMedia, ANIFY_MEDIA_SIGNING_KEY: 'k'.repeat(32),
    ANIFY_MEDIA_ASSETS: { head: async () => ({}) }, GS_ASSETS: { head: async () => ({}) },
  } as unknown as Env;
  const stage = (execute: (context: UserStateStageContext) => void) => runOperationStage({ namespace: state, uid: 'user',
    operationId: crypto.randomUUID(), stage: 'test', scope: 'switch', arguments: {}, execute: async (context) => { execute(context); return {}; } });
  const reset = () => withUserStateStub(state, 'user', (stub) => stub.clearUserData());
  const start = (sessionId: string) => stage((context) => { context.save = game(sessionId); });
  await start('session-1');
  return {
    stage, reset, start, reads: () => reads,
    during: (run: () => Promise<unknown>) => { interfere = run; },
    set: (saved: boolean, key: string = crypto.randomUUID()) => setMediaBookmark(env, 'user', key, { active: null, sourceSessionId: 'session-1', taskId: TASK, saved }),
    list: () => listMediaBookmarks(env, 'user', 'https://engine.test'),
  };
}
const enter = (context: UserStateStageContext) => context.switchTo({ slot: SLOT, worldRevision: 1, save: game('session-2') });

test('a save that waited on media is refused after a switch, a reset or a new adventure, and leaves no relation', async () => {
  for (const [interfere, code] of [
    [(f) => f.stage(enter), 'active_slot_mismatch'],
    [(f) => f.reset(), 'adventure_session_changed'],
    [async (f) => { await f.reset(); await f.start('session-9'); }, 'adventure_session_changed'],
    [(f) => f.start('session-9'), 'adventure_session_changed'],
  ] as Array<[(f: Awaited<ReturnType<typeof fixture>>) => Promise<unknown>, string]>) {
    const f = await fixture();
    f.during(() => interfere(f));
    await assert.rejects(f.set(true), { code });
    assert.deepEqual((await f.list()).items, []);
    await f.stage((context) => context.switchTo(null));
    assert.deepEqual((await f.list()).items, []);
  }
});

test('an unrelated commit during the wait only repeats the checks', async () => {
  const f = await fixture();
  f.during(() => f.stage(() => {}));
  assert.deepEqual(await f.set(true), { saved: true });
  assert.equal(f.reads(), 2);
  assert.equal((await f.list()).items.length, 1);
});

test('a list that waited on media answers for the save active when it returns', async () => {
  const f = await fixture();
  await f.set(true);
  f.during(() => f.stage(enter));
  assert.deepEqual(await f.list(), { active: SLOT, items: [] });
  await f.stage((context) => context.switchTo(null));
  f.during(() => f.set(false));
  assert.deepEqual(await f.list(), { active: null, items: [] });
  await f.set(true);
  f.during(() => f.reset());
  assert.deepEqual(await f.list(), { active: null, items: [] });
});

test('after a reset neither an old key nor a new request brings a relation back', async () => {
  const f = await fixture();
  await f.set(true, 'before-reset');
  await f.reset();
  await assert.rejects(f.set(true, 'before-reset'), { code: 'adventure_session_changed' });
  await f.start('session-9');
  await assert.rejects(f.set(true, 'before-reset'), { code: 'adventure_session_changed' });
  assert.deepEqual((await f.list()).items, []);
});

test('a relation whose task is gone, unfinished or from another session stays listed without a link and can be removed', async () => {
  for (const change of [null, { status: 'failed' as const }, { asset_key: null }, { adventure_session_id: 'session-2' }]) {
    const jobs = [job];
    const f = await fixture(jobs);
    await f.set(true);
    jobs.splice(0, 1, ...(change ? [{ ...job, ...change }] : []));
    const [item] = (await f.list()).items;
    assert.deepEqual([item!.taskId, item!.kind, item!.url], [TASK, 'image', null]);
    assert.equal(item!.summary, change && !change.adventure_session_id ? 'A pier.' : '');
    assert.deepEqual(await f.set(false), { saved: false });
    assert.deepEqual((await f.list()).items, []);
  }
});
