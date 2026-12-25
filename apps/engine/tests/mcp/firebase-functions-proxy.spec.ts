import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildFirebaseFunctionsUrl,
  isFirebaseFunctionsApiPath,
  proxyFirebaseFunctionsRequest,
} from '../../worker/firebase-api.ts';

test('Firebase Functions proxy maps account routes to the shared online API', () => {
  const url = buildFirebaseFunctionsUrl(
    'http://localhost:18787/api/account/usage/events?limit=5&offset=10',
  );

  assert.equal(
    url.toString(),
    'https://us-central1-anify-oiy-ai.cloudfunctions.net/api/account/usage/events?limit=5&offset=10',
  );
});

test('Firebase Functions proxy preserves account request auth and body', async () => {
  const calls: Request[] = [];
  const response = await proxyFirebaseFunctionsRequest(
    new Request('http://localhost:18787/api/account/usage/events', {
      body: JSON.stringify({ event: 'codex-run' }),
      headers: {
        Authorization: 'Bearer firebase-id-token',
        'Content-Type': 'application/json',
      },
      method: 'POST',
    }),
    async (request) => {
      calls.push(request instanceof Request ? request : new Request(request));
      return Response.json({ ok: true }, { status: 202 });
    },
  );

  assert.equal(response.status, 202);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0]?.url,
    'https://us-central1-anify-oiy-ai.cloudfunctions.net/api/account/usage/events',
  );
  assert.equal(calls[0]?.headers.get('authorization'), 'Bearer firebase-id-token');
  assert.deepEqual(await calls[0]?.json(), { event: 'codex-run' });
});

test('Firebase Functions proxy rejects paths outside its public boundary', () => {
  assert.equal(isFirebaseFunctionsApiPath('/api/account/profile'), false);
  assert.equal(isFirebaseFunctionsApiPath('/api/account/auth/login'), false);
  assert.equal(isFirebaseFunctionsApiPath('/api/feedback'), false);
  assert.equal(isFirebaseFunctionsApiPath('/api/feedback/list'), false);
  assert.equal(isFirebaseFunctionsApiPath('/api/feedback/unknown'), false);
  assert.throws(
    () => buildFirebaseFunctionsUrl('http://localhost:18787/api/account/profile'),
    /Unsupported Firebase API path/u,
  );
});
