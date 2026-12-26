import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clearAdventureSessionCache,
  clearPersistedWorldState,
} from '../src/lib/reset-world-storage.ts';
import { memoryStorage } from './memoryStorage.ts';

test('clearPersistedWorldState removes only world persistence keys', () => {
  const storage = memoryStorage();
  storage.setItem('anify-active-character', 'hero');
  storage.setItem('anify.adventure-run:start:anthromyth:forest', 'stale');
  storage.setItem('unrelated', 'keep');

  clearPersistedWorldState(storage);

  assert.equal(storage.getItem('anify-active-character'), null);
  assert.equal(storage.getItem('anify.adventure-run:start:anthromyth:forest'), 'stale');
  assert.equal(storage.getItem('unrelated'), 'keep');
});

test('clearAdventureSessionCache removes only Codex adventure run guard keys', () => {
  const storage = memoryStorage();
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
