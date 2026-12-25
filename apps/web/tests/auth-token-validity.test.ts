import assert from 'node:assert/strict';
import test from 'node:test';

import { hasMinimumTokenValidity } from '../src/lib/auth/token-validity.ts';

const nowMs = Date.UTC(2026, 6, 19, 10, 0, 0);

test('Firebase token validity reflects the requested remaining lifetime', () => {
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 11 * 60 * 1000), 10 * 60 * 1000, nowMs), true);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 9 * 60 * 1000), 10 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity('not-a-jwt', 10 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 610_000), 15 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 900_000), 15 * 60 * 1000, nowMs), true);
});

function fakeToken(expiresAtMs: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAtMs / 1000 }), 'utf8').toString('base64url');
  return `header.${payload}.signature`;
}
