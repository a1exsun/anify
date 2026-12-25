import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { hasMinimumTokenValidity } from '../src/lib/auth/token-validity.ts';

const nowMs = Date.UTC(2026, 6, 19, 10, 0, 0);

test('Firebase token validity reflects the requested remaining lifetime', () => {
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 11 * 60 * 1000), 10 * 60 * 1000, nowMs), true);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 9 * 60 * 1000), 10 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity('not-a-jwt', 10 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 610_000), 15 * 60 * 1000, nowMs), false);
  assert.equal(hasMinimumTokenValidity(fakeToken(nowMs + 900_000), 15 * 60 * 1000, nowMs), true);
});

test('codex-shell run creation requests a Firebase token with enough lifetime for execution', () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(path.resolve(testDir, '../src/lib/codex-shell/client.ts'), 'utf8');

  assert.match(source, /CODEX_RUN_MINIMUM_TOKEN_VALIDITY_MS = 15 \* 60 \* 1000/);
  assert.match(source, /authorizedFetch\([\s\S]*?"\/v1\/runs"[\s\S]*?CODEX_RUN_MINIMUM_TOKEN_VALIDITY_MS/);
});

function fakeToken(expiresAtMs: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: expiresAtMs / 1000 }), 'utf8').toString('base64url');
  return `header.${payload}.signature`;
}
