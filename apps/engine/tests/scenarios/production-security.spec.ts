import test from 'node:test';
import assert from 'node:assert/strict';

import workerHandler from '../../worker/index.ts';
import { resolveAuthPayloadFromToken } from '../../worker/auth.ts';
import { requestWorker } from './worker-handler-test-utils.ts';

test('production rejects hard-coded e2e internal token for world seeding', async () => {
  const response = await requestWorker(workerHandler, '/internal/e2e/worlds/e2e-world', {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer e2e-internal-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ world: { id: 'e2e-world' } }),
  }, {
    WORLD_DATA: {
      get: async () => null,
      put: async () => undefined,
    },
    FIREBASE_PROJECT_ID: 'anify-oiy-ai',
    CORS_ORIGIN: 'https://anify-web-production.xsun.workers.dev',
    ENVIRONMENT: 'production',
    ANIFY_ENABLE_E2E_AUTH: '1',
  });

  assert.equal(response.status, 404);
});

test('production refuses local e2e firebase auth bypass even when env token is present', async () => {
  await assert.rejects(
    () => resolveAuthPayloadFromToken('local-e2e-token', {
      FIREBASE_PROJECT_ID: 'anify-oiy-ai',
      ENVIRONMENT: 'production',
      ANIFY_ENABLE_E2E_AUTH: '1',
      ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token',
      ANIFY_E2E_AUTH_UID: 'e2e-user',
    }),
    /E2E auth is disabled in production/u,
  );
});

test('production hides OpenAPI JSON and Swagger UI by default', async () => {
  const env = {
    WORLD_DATA: {} as KVNamespace,
    FIREBASE_PROJECT_ID: 'anify-oiy-ai',
    CORS_ORIGIN: 'https://anify-web-production.xsun.workers.dev',
    ENVIRONMENT: 'production',
  };

  const docResponse = await requestWorker(workerHandler, '/doc', {}, env);
  const uiResponse = await requestWorker(workerHandler, '/ui', {}, env);

  assert.equal(docResponse.status, 404);
  assert.equal(uiResponse.status, 404);
});
