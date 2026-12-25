import assert from 'node:assert/strict';
import test from 'node:test';
import { readUserState, runOperationStage, withUserStateStub, type UserStateNamespace } from '../../worker/operation-store.ts';

test('remote state targets are acquired before use and disposed after success or failure', async () => {
  for (const fail of [false, true]) {
    const events: string[] = [];
    const stub = {
      async getSnapshotJson() {
        events.push('read');
        return fail ? 'invalid json' : '{"version":1,"save":null,"pending":null}';
      },
      [Symbol.dispose]() { events.push('dispose'); },
    };
    const namespace = { getByName: async () => { events.push('acquire'); return stub; } } as unknown as UserStateNamespace;
    if (fail) await assert.rejects(readUserState(namespace, 'user'), SyntaxError);
    else assert.equal((await readUserState(namespace, 'user')).version, 1);
    assert.deepEqual(events, ['acquire', 'read', 'dispose']);
  }
});

test('native state stubs without an RPC disposer remain supported', async () => {
  const namespace = { getByName: () => ({ clearUserData: async () => undefined }) } as unknown as UserStateNamespace;
  await withUserStateStub(namespace, 'user', (stub) => stub.clearUserData());
});

test('transaction retries share one target and dispose it when retries are exhausted', async () => {
  let acquired = 0;
  let disposed = 0;
  let commits = 0;
  const namespace = {
    getByName: () => {
      acquired += 1;
      return {
        isBoundElsewhere: async () => false,
        getReceiptJson: async () => null,
        getSnapshotJson: async () => '{"version":1,"save":null,"pending":null}',
        commitStageJson: async () => { commits += 1; return '{"status":"conflict"}'; },
        [Symbol.dispose]: () => { disposed += 1; },
      };
    },
  } as unknown as UserStateNamespace;
  await assert.rejects(runOperationStage({ namespace, uid: 'user', operationId: 'op', stage: 'test', arguments: {}, execute: async () => ({ ok: true }) }), /changed concurrently/);
  assert.equal(commits, 4);
  assert.equal(acquired, 1);
  assert.equal(disposed, 1);
});
