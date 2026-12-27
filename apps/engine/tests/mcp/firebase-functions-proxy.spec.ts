import assert from 'node:assert/strict';
import test from 'node:test';

import { buildFirebaseFunctionsUrl, isFirebaseFunctionsApiPath, proxyFirebaseFunctionsRequest } from '../../worker/firebase-api.ts';

test('an account request reaches the shared online API with its query, sign-in and body', async () => {
  const calls: Request[] = [];
  const response = await proxyFirebaseFunctionsRequest(new Request('http://localhost:18787/api/account/usage/events?limit=5&offset=10', {
    method: 'POST', headers: { Authorization: 'Bearer firebase-id-token', 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'codex-run' }),
  }), 'project', async (request) => {
    calls.push(request as Request);
    return Response.json({ ok: true }, { status: 202 });
  });
  assert.equal(response.status, 202);
  assert.deepEqual(calls.map(({ url }) => url), ['https://us-central1-project.cloudfunctions.net/api/account/usage/events?limit=5&offset=10']);
  assert.equal(calls[0]!.headers.get('authorization'), 'Bearer firebase-id-token');
  assert.deepEqual(await calls[0]!.json(), { event: 'codex-run' });
});

test('paths outside the public account boundary are not forwarded', () => {
  for (const path of ['/api/account/profile', '/api/account/auth/login', '/api/feedback']) {
    assert.equal(isFirebaseFunctionsApiPath(path), false, path);
    assert.throws(() => buildFirebaseFunctionsUrl(`http://localhost:18787${path}`, 'project'), /Unsupported Firebase API path/u);
  }
});
