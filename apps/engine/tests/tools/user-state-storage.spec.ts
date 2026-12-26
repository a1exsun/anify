import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readUserState, runOperationStage, type UserStateNamespace, type UserStateStageContext } from '../../worker/operation-store.ts';
import { userStateNamespace, userStateObject } from '../helpers/user-state-fixture.ts';

type Stage = Parameters<typeof runOperationStage>[0];
const runner = (namespace: UserStateNamespace) => (operationId: string, execute: Stage['execute'], extra: Partial<Stage> = {}) =>
  runOperationStage({ namespace, uid: 'user', operationId, stage: 'test', arguments: {}, execute, ...extra });

test('a retried stage returns its first result and writes nothing, and other arguments are refused', async () => {
  const namespace = userStateNamespace();
  const run = runner(namespace);
  const first = await run('receipt', async () => ({ attempt: 1 }));
  const stored = await readUserState(namespace, 'user');
  assert.deepEqual(await run('receipt', async () => ({ attempt: 2 })), first);
  await assert.rejects(run('receipt', async () => ({ attempt: 3 }), { arguments: { changed: true } }), /different arguments/);
  assert.deepEqual(await readUserState(namespace, 'user'), stored);
});

test('the save, the pending turn and character memories are kept apart', async () => {
  const namespace = userStateNamespace();
  const run = runner(namespace);
  const save = savedGame('unchanged');
  const pending = { kind: 'resolution', operation_id: 'prepare', check_result: { adventure_session_id: 'session-unchanged' } } as never;
  await run('create', async (state) => { state.save = save; return {}; });
  await run('prepare', async (state) => { state.pending = pending; return {}; });
  await run('memory', async (state) => { state.setCharacterMemories('Lynn', [{ memory: 'An important promise.' }]); return {}; });
  let state = await readUserState(namespace, 'user');
  assert.deepEqual([state.save, state.pending], [save, pending]);
  await run('clear', async (context) => { context.pending = null; return {}; });
  state = await readUserState(namespace, 'user');
  assert.deepEqual([state.save, state.pending], [save, null]);
  assert.equal(JSON.parse(await namespace.getByName('user').getCharacterMemories('Lynn'))[0].memory, 'An important promise.');
});

test('a refresh that does not commit leaves no receipt, and a stale write changes nothing', async () => {
  const namespace = userStateNamespace();
  const stub = namespace.getByName('user');
  await runner(namespace)('refresh', async () => ({ status: 'state_changed' }), { shouldCommit: () => false });
  assert.equal(await stub.getReceiptJson('refresh', 'test'), null);
  const before = await stub.getSnapshotJson();
  assert.deepEqual(JSON.parse(await stub.commitStageJson(JSON.stringify({ expected_version: 5, operation_id: 'stale', stage: 'test',
    input_json: '{}', result_json: '{}', save_json: null, memory_updates: [] }))), { status: 'conflict' });
  assert.equal(await stub.getSnapshotJson(), before);
  assert.equal(await stub.getReceiptJson('stale', 'test'), null);
});

const SLOT = { worldId: 'world-one', companionId: 'companion-1' };
// The storage layer treats canonical data as opaque JSON; only the thread and session it binds on a switch matter here.
const savedGame = (marker: string) => ({ marker, game: { adventure: { sessionId: `session-${marker}`, gmThreadId: `gm:${marker}` } } }) as unknown as NonNullable<UserStateStageContext['save']>;

async function switchSave(namespace: UserStateNamespace, operationId: string, target: Parameters<UserStateStageContext['switchTo']>[0]) {
  await runOperationStage({ namespace, uid: 'user', operationId, stage: 'switch', scope: 'switch', arguments: {}, execute: async (state) => {
    state.switchTo(target);
    return { ok: true };
  } });
}

test('a write in flight while the player switches saves is refused instead of retried into the other save', async () => {
  const namespace = userStateNamespace();
  await runOperationStage({ namespace, uid: 'user', operationId: 'create', stage: 'init', arguments: {}, execute: async (state) => { state.save = savedGame('reality'); return {}; } });
  const enter = { slot: SLOT, worldRevision: 3, save: savedGame('one') };
  const racing = (operationId: string, interfere: () => Promise<void>) => {
    let attempts = 0;
    return runOperationStage({ namespace, uid: 'user', operationId, stage: 'write', arguments: {}, execute: async (state) => {
      attempts += 1;
      if (attempts === 1) await interfere();
      state.save = savedGame('overwritten');
      state.setCharacterMemories('lynn_tale', [{ memory: 'overwritten' }]);
      return { attempts };
    } });
  };

  await assert.rejects(racing('into-adventure', () => switchSave(namespace, 'enter', enter)), { code: 'slot_changed' });
  let state = await readUserState(namespace, 'user');
  assert.deepEqual([state.active, state.worldRevision, state.save], [SLOT, 3, savedGame('one')]);
  await assert.rejects(racing('into-reality', () => switchSave(namespace, 'leave', null)), { code: 'slot_changed' });
  state = await readUserState(namespace, 'user');
  assert.deepEqual([state.active, state.worldRevision, state.save], [null, null, savedGame('reality')]);

  // Away and back within one attempt: the save is the same one, so the ordinary version retry applies.
  await switchSave(namespace, 'enter-2', { slot: SLOT, worldRevision: 4 });
  const result = await racing('round-trip', async () => {
    await switchSave(namespace, 'leave-2', null);
    await switchSave(namespace, 'enter-3', { slot: SLOT, worldRevision: 4 });
  });
  assert.equal(result.attempts, 2);
  await switchSave(namespace, 'leave-3', null);
  assert.deepEqual((await readUserState(namespace, 'user')).save, savedGame('reality'));
  await assert.rejects(readUserState(namespace, 'user', ['thread:gm:one']), { code: 'slot_changed' });
  await assert.rejects(readUserState(namespace, 'user', ['session:session-one']), { code: 'slot_changed' });
});

test('slot keys cannot collide through separators inside world or companion IDs', async () => {
  const namespace = userStateNamespace();
  const slots = [{ worldId: 'a', companionId: 'b","c' }, { worldId: 'a","b', companionId: 'c' }, { worldId: 'a|b', companionId: 'c' }, { worldId: 'a', companionId: 'b|c' }];
  for (const [index, slot] of slots.entries()) await switchSave(namespace, `fill-${index}`, { slot, worldRevision: 1, save: savedGame(String(index)) });
  for (const [index, slot] of slots.entries()) {
    await switchSave(namespace, `read-${index}`, { slot, worldRevision: 1 });
    assert.deepEqual((await readUserState(namespace, 'user')).save, savedGame(String(index)));
  }
});

test('a database written before companion adventures opens unchanged as the reality save', () => {
  const db = new DatabaseSync(':memory:');
  const save = savedGame('legacy');
  db.exec(`
    CREATE TABLE user_state (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), version INTEGER NOT NULL, save_json TEXT, pending_json TEXT);
    CREATE TABLE operation_receipts (operation_id TEXT NOT NULL, stage TEXT NOT NULL, input_json TEXT NOT NULL, result_json TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (operation_id, stage));
    CREATE TABLE character_memories (character TEXT PRIMARY KEY, records_json TEXT NOT NULL);
    INSERT INTO operation_receipts VALUES ('old-op', 'game-action', '{}', '{"old":true}', 1);
    INSERT INTO character_memories VALUES ('Lynn', '[{"memory":"old"}]');
  `);
  db.prepare('INSERT INTO user_state VALUES (1, 41, ?, NULL)').run(JSON.stringify(save));
  const { object } = userStateObject(db);
  assert.deepEqual(JSON.parse(object.getSnapshotJson()), { version: 41, active: null, worldRevision: null, save, pending: null });
  assert.equal(object.getCharacterMemories('Lynn'), '[{"memory":"old"}]');
  assert.equal(object.isBoundElsewhere('["op:old-op"]'), false);
  object.commitStageJson(JSON.stringify({ expected_version: 41, operation_id: 'enter', stage: 'switch', input_json: '{}', result_json: '{}',
    memory_updates: [], media_bookmark: { taskId: 'task', sourceSessionId: 'session-legacy', kind: 'image', saved: true },
    switch_to: { slot: SLOT, world_revision: 1, save_json: JSON.stringify(savedGame('one')) } }));
  assert.deepEqual(JSON.parse(object.getMediaBookmarksJson()), { active: SLOT, bookmarks: [] }, 'the bookmark stays with the save it was made in');
  assert.equal(object.getCharacterMemories('Lynn'), '[]');
  assert.equal(object.isBoundElsewhere('["op:old-op"]'), true, 'an old receipt cannot replay into an adventure');
  assert.equal((db.prepare('SELECT save_json FROM user_state').get() as { save_json: string }).save_json, JSON.stringify(save));
  object.clearUserData();
  for (const table of ['companions', 'adventure_slots', 'slot_memories', 'slot_bindings', 'media_bookmarks', 'operation_receipts', 'character_memories']) {
    assert.equal((db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count, 0, table);
  }
  assert.equal(JSON.parse(object.getSnapshotJson()).active, null);
});
