import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clearAdventureSessionCache,
  clearPersistedWorldState,
} from '../src/lib/reset-world-storage.ts';

type MockStorage = Storage & {
  data: Map<string, string>;
};

function createStorage(): MockStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string): string | null {
      return data.has(key) ? data.get(key) ?? null : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, String(value));
    },
    removeItem(key: string): void {
      data.delete(key);
    },
    clear(): void {
      data.clear();
    },
    key(index: number): string | null {
      return [...data.keys()][index] ?? null;
    },
    get length(): number {
      return data.size;
    },
  } as MockStorage;
}

test('clearPersistedWorldState removes only world persistence keys', () => {
  const storage = createStorage();
  storage.setItem('anify-active-character', 'hero');
  storage.setItem('anify.adventure-run:start:anthromyth:forest', 'stale');
  storage.setItem('unrelated', 'keep');

  clearPersistedWorldState(storage);

  assert.equal(storage.getItem('anify-active-character'), null);
  assert.equal(storage.getItem('anify.adventure-run:start:anthromyth:forest'), 'stale');
  assert.equal(storage.getItem('unrelated'), 'keep');
});

test('clearAdventureSessionCache removes only Codex adventure run guard keys', () => {
  const storage = createStorage();
  storage.setItem('anify.adventure-run:start:anthromyth:forest', 'pending-run');
  storage.setItem('anify.adventure-run-failure:start:anthromyth:cave', 'failed');
  storage.setItem('anify-active-character', 'hero');
  storage.setItem('unrelated', 'keep');

  clearAdventureSessionCache(storage);

  assert.equal(storage.getItem('anify.adventure-run:start:anthromyth:forest'), null);
  assert.equal(storage.getItem('anify.adventure-run-failure:start:anthromyth:cave'), null);
  assert.equal(storage.getItem('anify-active-character'), 'hero');
  assert.equal(storage.getItem('unrelated'), 'keep');
});
