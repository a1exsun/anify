import test from 'node:test';
import assert from 'node:assert/strict';

import { bearerToken, resolveAuthPayloadFromToken } from '../../worker/auth.ts';

test('authentication accepts only a bearer header token', () => {
  assert.equal(bearerToken('Bearer firebase-token'), 'firebase-token');
  assert.equal(bearerToken('bearer firebase-token'), 'firebase-token');
  assert.equal(bearerToken('firebase-token'), null);
  assert.equal(bearerToken(null), null);
});

const enabled = {
  FIREBASE_PROJECT_ID: 'anify-oiy-ai', ANIFY_ENABLE_E2E_AUTH: '1',
  ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token', ANIFY_E2E_AUTH_UID: 'e2e-user', ANIFY_E2E_AUTH_EMAIL: 'e2e@anify.local',
} as unknown as Env;

test('the local E2E token opens its account only where E2E auth is enabled and configured, and never in production', async () => {
  assert.deepEqual(await resolveAuthPayloadFromToken('local-e2e-token', enabled), { uid: 'e2e-user', email: 'e2e@anify.local', emailVerified: true });
  for (const [change, error] of [
    [{ ANIFY_ENABLE_E2E_AUTH: undefined }, /E2E auth is disabled/],
    [{ ENVIRONMENT: 'production' }, /E2E auth is disabled in production/],
    [{ ENVIRONMENT: 'preview', ANIFY_E2E_AUTH_TOKEN: undefined }, { code: 'ERR_JWS_INVALID' }],
  ] as const) {
    await assert.rejects(resolveAuthPayloadFromToken('local-e2e-token', { ...enabled, ...change } as unknown as Env), error);
  }
});

test('enabled E2E auth leaves every other token to the Firebase verification', async () => {
  const player = { uid: 'firebase-user', email: 'firebase@anify.local', emailVerified: true };
  const auth = await resolveAuthPayloadFromToken('firebase-token', enabled, async (token, projectId) => {
    assert.deepEqual([token, projectId], ['firebase-token', 'anify-oiy-ai']);
    return player;
  });
  assert.deepEqual(auth, player);
  await assert.rejects(resolveAuthPayloadFromToken('firebase-token', enabled, async () => ({ ...player, emailVerified: false })), { message: 'EMAIL_NOT_VERIFIED' });
});
