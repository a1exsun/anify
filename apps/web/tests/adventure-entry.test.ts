import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { AdventureEntryError, createMutationGate, type MutationStatus } from '../src/adventure-entry/mutation-gate.ts';
import { errorCode } from '../src/adventure-entry/refusals.ts';
import { parseCompanion, parseCompanions, parseWorlds } from '../src/adventure-entry/responses.ts';
import { en } from '../src/i18n/resources/en.ts';
import { zh } from '../src/i18n/resources/zh.ts';
import { ApiRequestError } from '../src/lib/api-error.ts';
import { getActiveAdventure, getRemoteSaveSignal, setRemoteSaveRecord, type RemoteSaveRecordV2 } from '../src/lib/remote-save-v2.ts';
import { useMapStore } from '../src/stores/mapStore.ts';

function gateWithKeys() {
  let next = 0;
  const statuses: MutationStatus[] = [];
  return { run: createMutationGate(() => `key-${++next}`, (status) => statuses.push(status)), statuses };
}

const done = () => undefined;

test('a repeated click joins the running mutation and a different one is refused', async () => {
  const { run, statuses } = gateWithKeys();
  let release!: () => void;
  const keys: string[] = [];
  const post = (key: string) => {
    keys.push(key);
    return new Promise<void>((resolve) => { release = resolve; });
  };
  const first = run('u:enter:a', post, done);
  const second = run('u:enter:a', post, done);
  await assert.rejects(run('u:leave', post, done), (error: unknown) => (
    error instanceof AdventureEntryError && error.code === 'busy'
  ));
  release();
  await Promise.all([first, second]);
  assert.deepEqual(keys, ['key-1']);
  assert.deepEqual(statuses.map(({ busy }) => busy), [true, false]);
});

test('a retry reuses its key until the outcome is known and synchronized', async () => {
  const { run } = gateWithKeys();
  const keys: string[] = [];
  const attempt = (failure?: unknown, settle: () => void = done) => run('u:enter:a', async (key) => {
    keys.push(key);
    if (failure) throw failure;
  }, settle);

  await assert.rejects(attempt(new TypeError('Failed to fetch')));
  await assert.rejects(attempt(new ApiRequestError('busy', 503, null)));
  // Engine committed the entry, but reading the save back failed.
  await assert.rejects(attempt(undefined, () => { throw new ApiRequestError('expired', 401, null); }));
  await attempt();
  await attempt();
  assert.deepEqual(keys, ['key-1', 'key-1', 'key-1', 'key-1', 'key-2']);
});

test('a refused mutation or a replayed receipt that no longer matches gets a new key', async () => {
  const { run } = gateWithKeys();
  const keys: string[] = [];
  const post = async (key: string) => { keys.push(key); };
  await assert.rejects(run('u:enter:a', async (key) => {
    keys.push(key);
    throw new ApiRequestError('forbidden', 403, null);
  }, done));
  await assert.rejects(run('u:enter:a', post, () => { throw new AdventureEntryError('outOfSync'); }));
  await run('u:enter:a', post, done);
  assert.deepEqual(keys, ['key-1', 'key-2', 'key-3']);
});

test('only a read begun after a lost attempt, for its scope, turns the next one into a new request', async () => {
  const { run } = gateWithKeys();
  const keys: string[] = [];
  const lose = (signature = 'a:save') => assert.rejects(run(signature, async (key) => {
    keys.push(key);
    throw new TypeError('Failed to fetch');
  }, done));

  const beforeFirst = run.beginRead('a:');
  await lose();
  beforeFirst();
  run.beginRead('b:')();
  run.beginRead('a:'); // a read that failed or never answered
  await lose();
  assert.deepEqual(keys, ['key-1', 'key-1']);

  // The read began after the first failure but before the retry, so it cannot know about the retry.
  const beforeRetry = run.beginRead('a:');
  await lose();
  beforeRetry();
  await lose();
  assert.deepEqual(keys.slice(2), ['key-1', 'key-1']);

  await lose('b:save');
  run.beginRead('a:')();
  await lose();
  await lose('b:save');
  assert.deepEqual(keys.slice(4), ['key-2', 'key-3', 'key-2']);
});

test('a read that overlaps a running mutation neither releases its key nor lets it run twice', async () => {
  const { run } = gateWithKeys();
  const keys: string[] = [];
  let fail!: (error: unknown) => void;
  const post = (key: string) => {
    keys.push(key);
    return new Promise<void>((_, reject) => { fail = reject; });
  };
  const first = run('a:save', post, done);
  const overlapping = run.beginRead('a:');
  overlapping();
  const second = run('a:save', post, done);
  fail(new TypeError('Failed to fetch'));
  await assert.rejects(first);
  await assert.rejects(second);
  overlapping();
  await run('a:save', async (key) => { keys.push(key); }, done);
  assert.deepEqual(keys, ['key-1', 'key-1']);
});

test('a success in another save or account never releases a lost attempt, and one in the same save only with a read', async () => {
  const { run } = gateWithKeys();
  const keys: string[] = [];
  const lose = (signature: string) => assert.rejects(run(signature, async (key) => {
    keys.push(key);
    throw new TypeError('Failed to fetch');
  }, done));
  const succeed = (signature: string, settle: () => void = done) => run(signature, async (key) => { keys.push(key); }, settle);

  const early = run.beginRead('u1:a:');
  await lose('u1:a:save');
  await succeed('u1:b:save', () => run.beginRead('u1:b:')());
  await succeed('u2:a:save', () => run.beginRead('u2:a:')());
  early(); // began before the loss, answered after the other saves
  run.beginRead('u1:a:'); // failed after the player came back
  await lose('u1:a:save');
  assert.deepEqual(keys, ['key-1', 'key-2', 'key-3', 'key-1']);

  // Within one save, a success alone says nothing about another lost request; the list it reads does.
  await lose('u1:a:remove');
  await succeed('u1:a:save');
  await lose('u1:a:remove');
  assert.deepEqual(keys.slice(4), ['key-4', 'key-1', 'key-4']);
  await succeed('u1:a:save', () => run.beginRead('u1:a:')());
  await lose('u1:a:remove');
  assert.deepEqual(keys.slice(7), ['key-5', 'key-6']);
});

test('Engine refusals name a reason the player can act on', () => {
  const refusal = (status: number, error: string) => errorCode(new ApiRequestError(error, status, { error }));
  assert.equal(refusal(404, 'companion_not_found'), 'unavailable');
  assert.equal(refusal(404, 'world_not_available'), 'unavailable');
  assert.equal(refusal(409, 'world_revision_conflict'), 'worldChanged');
  assert.equal(refusal(409, 'pending_turn'), 'turnRunning');
  assert.equal(refusal(409, 'active_slot_mismatch'), 'outOfSync');
  assert.equal(refusal(503, 'save_read_failed'), undefined);
  assert.equal(errorCode(new TypeError('Failed to fetch')), undefined);
});

test('responses are validated and only available worlds are offered', () => {
  const world = { id: 'w', name: 'W', description: '', type: 'sandbox', available: true };
  assert.deepEqual(parseWorlds([]), []);
  assert.deepEqual(parseWorlds([world, { ...world, id: 'x', available: false }]).map(({ id }) => id), ['w']);
  assert.throws(() => parseWorlds({ data: [world] }));
  const companion = { id: 'c', name: 'C', description: 'D' };
  const active = { worldId: 'w', companionId: 'c' };
  assert.deepEqual(parseCompanions({ companions: [companion], active }), { companions: [companion], active });
  assert.equal(parseCompanions({ companions: [], active: null }).active, null);
  assert.throws(() => parseCompanions({ companions: [], active: undefined }));
  assert.throws(() => parseCompanions({ companions: [{ id: 'c' }], active: null }));
  assert.deepEqual(parseCompanion({ companion }), companion);
  assert.throws(() => parseCompanion(companion));
});

function record(uid: string, worldId: string, companionId?: string): RemoteSaveRecordV2 {
  return {
    uid,
    game: { worldId, companion: companionId ? { id: companionId, name: 'C', description: 'D' } : null },
  } as RemoteSaveRecordV2;
}

test('map position and opening keys never cross an account, world or companion', () => {
  const session = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    get length() { return session.size; },
    key: (index: number) => [...session.keys()][index] ?? null,
    removeItem: (key: string) => session.delete(key),
  } });
  const dirty = () => {
    useMapStore.setState({ currentLocationId: 'forest' });
    session.set('anify.adventure-run:start:w:forest', 'stale');
  };
  const isClean = () => useMapStore.getState().currentLocationId === null && session.size === 0;

  try {
    setRemoteSaveRecord(record('a', 'home'));
    dirty();
    setRemoteSaveRecord(record('a', 'home'));
    assert.equal(isClean(), false, 'refreshing the same reality keeps its state');
    assert.equal(getActiveAdventure(), null);
    const steps: Array<[string, RemoteSaveRecordV2 | null]> = [
      ['enter the same world with a companion', record('a', 'home', 'one')],
      ['switch companion', record('a', 'home', 'two')],
      ['switch world', record('a', 'other', 'two')],
      ['return to reality', record('a', 'home')],
      ['switch account', record('b', 'home')],
      ['sign out', null],
    ];
    for (const [label, next] of steps) {
      dirty();
      const signal = getRemoteSaveSignal();
      setRemoteSaveRecord(next);
      assert.equal(isClean(), true, label);
      assert.equal(signal.aborted, true, label);
      assert.equal(getRemoteSaveSignal().aborted, false, label);
      const companion = next?.game.companion;
      assert.deepEqual(getActiveAdventure(), companion ? { worldId: next.game.worldId, companionId: companion.id } : null);
    }
  } finally {
    setRemoteSaveRecord(null);
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});

test('the browser never switches worlds through the old save endpoints or the URL', () => {
  const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
  const adventure = read('routes/_game/_trpg/adventure.tsx');
  assert.match(adventure, /const effectiveWorldId = save\?\.worldId;/u);
  for (const path of ['routes/_game/_trpg/adventure.tsx', 'hooks/useGameEngine.ts', 'adventure-entry/useAdventureEntry.ts']) {
    assert.doesNotMatch(read(path), /player\/world|player\/save'/u, path);
  }
});

test('the selector has matching English and Chinese copy', () => {
  assert.deepEqual(Object.keys(zh.adventureEntry), Object.keys(en.adventureEntry));
  assert.deepEqual(Object.keys(zh.adventureEntry.error), Object.keys(en.adventureEntry.error));
});
