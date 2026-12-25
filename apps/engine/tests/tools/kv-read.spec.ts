import assert from 'node:assert/strict';
import test from 'node:test';

import { getKvText } from '../../worker/kv-read.ts';

class FlakyKvNamespace {
  private failures: number;
  private readonly value: string | null;

  constructor(value: string | null, failures = 0) {
    this.value = value;
    this.failures = failures;
  }

  async get(): Promise<string | null> {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('KV GET failed: 400 Bad Request');
    }
    return this.value;
  }
}

test('getKvText retries the same KV read without serving cached state', async () => {
  const kv = new FlakyKvNamespace('["anthromyth"]', 2);
  assert.equal(
    await getKvText(kv as unknown as KVNamespace, 'worlds:index'),
    '["anthromyth"]',
  );
});

test('getKvText surfaces a persistent KV failure', async () => {
  const kv = new FlakyKvNamespace(null, 3);
  await assert.rejects(
    getKvText(kv as unknown as KVNamespace, 'worlds:index'),
    /KV GET failed/,
  );
});
