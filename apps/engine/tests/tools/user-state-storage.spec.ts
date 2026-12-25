import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readUserState, runOperationStage, type UserStateNamespace, type UserStateStageContext } from '../../worker/operation-store.ts';
import { userStateNamespace, userStateObject } from '../helpers/user-state-fixture.ts';

function fixture() {
  const updates: string[] = [];
  const payloads: Record<string, unknown>[] = [];
  const { db, object } = userStateObject(undefined, (query) => { if (query.startsWith('UPDATE')) updates.push(query); });
  const namespace = { getByName: () => ({
    getSnapshotJson: async () => object.getSnapshotJson(),
    isBoundElsewhere: async (keys: string) => object.isBoundElsewhere(keys),
    getReceiptJson: async (id: string, stage: string) => object.getReceiptJson(id, stage),
    getCharacterMemories: async (character: string) => object.getCharacterMemories(character),
    commitStageJson: async (input: string) => { payloads.push(JSON.parse(input)); return object.commitStageJson(input); },
  }) } as unknown as UserStateNamespace;
  return { db, object, namespace, updates, payloads };
}

test('receipt-only stages leave save and pending columns out of RPC and SQL; retries write nothing', async () => {
  const { db, object, namespace, updates, payloads } = fixture();
  try {
    const input = { namespace, uid: 'user', operationId: 'receipt', stage: 'begin', arguments: {}, execute: async () => ({ operation_id: 'receipt' }) };
    const result = await runOperationStage(input);
    assert.deepEqual(await runOperationStage(input), result);
    assert.equal(updates.length, 1);
    assert.doesNotMatch(updates[0], /save_json|pending_json/);
    assert.equal(Object.hasOwn(payloads[0], 'save_json'), false);
    assert.equal(Object.hasOwn(payloads[0], 'pending_json'), false);
    assert.equal(JSON.parse(object.getSnapshotJson()).version, 1);
    await assert.rejects(runOperationStage({ ...input, arguments: { changed: true } }), /different arguments/);
    assert.equal(updates.length, 1);
  } finally { db.close(); }
});

test('pending preparation and clearing never rewrite the full save and memory stays independently durable', async () => {
  const { db, object, namespace, updates, payloads } = fixture();
  try {
    // The storage layer treats canonical data as opaque JSON; no gameplay fixture is needed here.
    db.prepare('UPDATE user_state SET save_json = ? WHERE singleton = 1').run('{"fixture":"unchanged"}');
    await runOperationStage({ namespace, uid: 'user', operationId: 'prepare', stage: 'check', arguments: {}, execute: async (state) => {
      state.pending = { kind: 'resolution', operation_id: 'prepare', action: 'inspect', check_result: { total: 15 },
        resolution: { revision: 1 }, turn_context: { action: 'inspect', action_kind: 'investigate', outcome: 'success', check: { total: 15 } } };
      return { ok: true };
    } });
    await runOperationStage({ namespace, uid: 'user', operationId: 'memory', stage: 'remember', arguments: {}, execute: async (state) => {
      state.setCharacterMemories('Lynn', [{ memory: 'An important promise.' }]);
      return { ok: true };
    } });
    await runOperationStage({ namespace, uid: 'user', operationId: 'clear', stage: 'pending-clear', arguments: {}, execute: async (state) => {
      state.pending = null;
      return { ok: true };
    } });
    assert.match(updates[0], /pending_json/);
    assert.doesNotMatch(updates.join('\n'), /save_json/);
    assert.doesNotMatch(updates[1], /pending_json/);
    assert.equal(payloads[2].pending_json, null, 'explicit null clears the pending state');
    assert.deepEqual(JSON.parse(object.getSnapshotJson()).save, { fixture: 'unchanged' });
    assert.equal(JSON.parse(object.getSnapshotJson()).pending, null);
    assert.equal(JSON.parse(object.getCharacterMemories('Lynn'))[0].memory, 'An important promise.');
  } finally { db.close(); }
});

test('read-only refresh does not reserve a receipt and a failed stale transaction changes nothing', async () => {
  const { db, object, namespace, updates } = fixture();
  try {
    await runOperationStage({ namespace, uid: 'user', operationId: 'refresh', stage: 'check', arguments: {},
      shouldCommit: () => false, execute: async () => ({ status: 'state_changed' }) });
    assert.equal(object.getReceiptJson('refresh', 'check'), null);
    assert.equal(updates.length, 0);
    const before = object.getSnapshotJson();
    assert.deepEqual(JSON.parse(object.commitStageJson(JSON.stringify({ expected_version: 5, operation_id: 'stale', stage: 'test',
      input_json: '{}', result_json: '{}', save_json: null, memory_updates: [] }))), { status: 'conflict' });
    assert.equal(object.getSnapshotJson(), before);
    assert.equal(object.getReceiptJson('stale', 'test'), null);
  } finally { db.close(); }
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
