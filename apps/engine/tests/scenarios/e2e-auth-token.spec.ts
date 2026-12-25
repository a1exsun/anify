import test from 'node:test';
import assert from 'node:assert/strict';

import { bearerToken, resolveAuthPayloadFromToken } from '../../worker/auth.ts';

test('authentication accepts only a bearer header token', () => {
  assert.equal(bearerToken('Bearer firebase-token'), 'firebase-token');
  assert.equal(bearerToken('bearer firebase-token'), 'firebase-token');
  assert.equal(bearerToken('firebase-token'), null);
  assert.equal(bearerToken(null), null);
});

test('local E2E token is rejected unless explicitly enabled', async () => {
  await assert.rejects(
    () =>
      resolveAuthPayloadFromToken('local-e2e-token', {
        FIREBASE_PROJECT_ID: 'anify-oiy-ai',
        ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token',
        ANIFY_E2E_AUTH_UID: 'e2e-user',
      }),
    /Invalid token|E2E auth is disabled/,
  );
});

test('local E2E token resolves deterministic user when explicitly enabled', async () => {
  const auth = await resolveAuthPayloadFromToken('local-e2e-token', {
    FIREBASE_PROJECT_ID: 'anify-oiy-ai',
    ANIFY_ENABLE_E2E_AUTH: '1',
    ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token',
    ANIFY_E2E_AUTH_UID: 'e2e-user',
    ANIFY_E2E_AUTH_EMAIL: 'e2e@anify.local',
  });

  assert.deepEqual(auth, {
    uid: 'e2e-user',
    email: 'e2e@anify.local',
    emailVerified: true,
  });
});

test('preview without a configured E2E token rejects the local one', async () => {
  await assert.rejects(
    () => resolveAuthPayloadFromToken('local-e2e-token', {
      FIREBASE_PROJECT_ID: 'anify-oiy-ai',
      ENVIRONMENT: 'preview',
      ANIFY_ENABLE_E2E_AUTH: '1',
      ANIFY_E2E_AUTH_UID: 'e2e-user',
    }),
    { code: 'ERR_JWS_INVALID' },
  );
});

test('enabled E2E auth delegates non-E2E tokens to Firebase verification', async () => {
  const calls: Array<{ token: string; projectId: string }> = [];
  const auth = await resolveAuthPayloadFromToken(
    'firebase-token',
    {
      FIREBASE_PROJECT_ID: 'anify-oiy-ai',
      ANIFY_ENABLE_E2E_AUTH: '1',
      ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token',
      ANIFY_E2E_AUTH_UID: 'e2e-user',
      ANIFY_E2E_AUTH_EMAIL: 'e2e@anify.local',
    },
    async (token, projectId) => {
      calls.push({ token, projectId });
      return {
        uid: 'firebase-user',
        email: 'firebase@anify.local',
        emailVerified: true,
      };
    },
  );

  assert.deepEqual(auth, {
    uid: 'firebase-user',
    email: 'firebase@anify.local',
    emailVerified: true,
  });
  assert.deepEqual(calls, [{ token: 'firebase-token', projectId: 'anify-oiy-ai' }]);
});
