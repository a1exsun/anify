import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// The real Worker entry runs in this process; only the runtime module and the bindings are stand-ins.
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:workers'
    ? { url: `data:text/javascript,${encodeURIComponent('export const env = { FIREBASE_API_KEY: "key" }; export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')}`, shortCircuit: true }
    : next(specifier, context)),
});
const { default: worker } = await import(new URL('../worker/anify-worker.ts', import.meta.url).href);

type Answer = (request: Request) => Response;
const named = (name: string): Answer => ({ url }) => Response.json({ name, path: new URL(url).pathname });
const ask = (path: string, init: RequestInit = {}, answers: Record<string, Answer> = {}) => worker.fetch(
  new Request(`https://web.test${path}`, init),
  Object.fromEntries([...['ANIFY_ENGINE', 'ANIFY_STUDIO', 'CODEX_SHELL', 'ASSETS'].map((name) => [name, { fetch: async (request: Request) => (answers[name] ?? named(name))(request) }]), ['OAUTH_KV', {}]]),
  {},
) as Promise<Response>;

test('a script that is not in this release is missing instead of being the app page', async () => {
  const page: Answer = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  const script: Answer = () => new Response('code', { headers: { 'content-type': 'text/javascript' } });
  const missing = await ask('/assets/old-1.js', {}, { ASSETS: page });
  assert.deepEqual([missing.status, missing.headers.get('cache-control'), await missing.text()], [404, 'no-store', '']);
  assert.equal(await (await ask('/assets/new-1.js', {}, { ASSETS: script })).text(), 'code');
  assert.equal((await ask('/landing', {}, { ASSETS: page })).status, 200);
});

test('each path reaches its own service, and a similar path reaches the app', async () => {
  for (const [path, name, received] of [
    ['/api/v1/x', 'ANIFY_ENGINE', '/api/v1/x'], ['/r2/a.png', 'ANIFY_ENGINE', '/r2/a.png'], ['/health', 'ANIFY_ENGINE', '/health'],
    ['/api/codexfoo', 'ANIFY_ENGINE', '/api/codexfoo'], ['/api/codex/../v1/x', 'ANIFY_ENGINE', '/api/v1/x'],
    ['/api/codex/v1/runs', 'CODEX_SHELL', '/v1/runs'], ['/api/codex', 'CODEX_SHELL', '/'],
    ['/api/studio/drafts', 'ANIFY_STUDIO', '/api/drafts'], ['/api/studio/drafts/a/submit', 'ANIFY_STUDIO', '/api/drafts/a/submit'],
    // The rest of Studio stays on its own address.
    ['/api/studio/admin/test-players', 'ANIFY_ENGINE', '/api/studio/admin/test-players'], ['/api/studio/drafts/../worlds', 'ANIFY_ENGINE', '/api/studio/worlds'], ['/api/studio/drafts%2F..%2Fworlds', 'ANIFY_ENGINE', '/api/studio/drafts%2F..%2Fworlds'],
    ['/apix', 'ASSETS', '/apix'], ['/r2x', 'ASSETS', '/r2x'], ['/authorize', 'ASSETS', '/authorize'],
  ]) assert.deepEqual(await (await ask(path)).json(), { name, path: received }, path);
});

test('a draft reaches Studio with the method, the token and the body of the player', async () => {
  const seen: unknown[] = [];
  const answer = await ask('/api/studio/drafts/a/submit?x=1', { method: 'POST', body: '{"author":"a"}', headers: { authorization: 'Bearer t' } }, {
    ANIFY_STUDIO: (request) => { seen.push(request); return Response.json({ error: 'issues' }, { status: 422 }); },
  });
  const [request] = seen as Request[];
  assert.deepEqual([request.method, request.url, request.headers.get('authorization'), await request.text()], ['POST', 'https://web.test/api/drafts/a/submit?x=1', 'Bearer t', '{"author":"a"}']);
  assert.deepEqual([answer.status, await answer.json()], [422, { error: 'issues' }]);
});

test('another origin can read every answer of Codex Shell, also a refusal', async () => {
  const preflight = await ask('/api/codex/v1/runs', { method: 'OPTIONS' }, { CODEX_SHELL: () => { throw new Error('A preflight must not reach Codex Shell.'); } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers')!, /authorization, content-type, idempotency-key/);
  for (const type of ['text/html', 'text/event-stream']) {
    const refused = await ask('/api/codex/v1/runs', {}, { CODEX_SHELL: () => new Response('x', { status: 503, headers: { 'content-type': type, 'retry-after': '5' } }) });
    assert.deepEqual([refused.status, refused.headers.get('access-control-allow-origin'), refused.headers.get('retry-after')], [503, '*', '5']);
  }
  const own = await ask('/api/codex/x', {}, { CODEX_SHELL: () => new Response('x', { headers: { 'access-control-allow-origin': 'https://a.test' } }) });
  assert.equal(own.headers.get('access-control-allow-origin'), 'https://a.test');
});
