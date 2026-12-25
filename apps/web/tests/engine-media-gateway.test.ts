import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// The real Worker entry runs in this process; only the runtime module and the bindings are stand-ins.
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:workers'
    ? { url: `data:text/javascript,${encodeURIComponent('export const env = {}; export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')}`, shortCircuit: true }
    : next(specifier, context)),
});
// Its types belong to the Workers runtime, which the tests do not load.
const { default: worker } = await import(new URL('../worker/anify-worker.ts', import.meta.url).href);

const BYTES = Uint8Array.from({ length: 256 }, (_, index) => index);
const unused = { fetch: () => { throw new Error('Another binding has to answer.'); } };

async function ask(path: string, init: RequestInit, answer: (request: Request) => Response) {
  const seen: Request[] = [];
  const request = new Request(`https://web.test${path}`, init);
  let upstream: Response | undefined;
  const env = { ANIFY_ENGINE: { fetch: async (received: Request) => { seen.push(received); return upstream = answer(received); } }, ASSETS: unused, CODEX_SHELL: unused, OAUTH_KV: {} };
  const response = await worker.fetch(request, env, {}) as Response;
  // Handing over both objects untouched keeps the method, the range, every header and the bytes.
  assert.deepEqual([seen.length, seen[0] === request, response === upstream], [1, true, true], path);
  return response;
}

test('the Web Worker passes each fixed Campaign 0 file, its HEAD and a single video range through unchanged', async () => {
  for (const name of ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4']) {
    const type = name.endsWith('.mp4') ? 'video/mp4' : 'image/png';
    const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000' };
    const full = await ask(`/r2/intro/${name}`, {}, () => new Response(BYTES, { headers }));
    assert.deepEqual([full.status, full.headers.get('content-type')], [200, type]);
    assert.deepEqual(new Uint8Array(await full.arrayBuffer()), BYTES);
    const head = await ask(`/r2/intro/${name}`, { method: 'HEAD' }, (request) => {
      assert.equal(request.method, 'HEAD');
      return new Response(null, { headers });
    });
    assert.deepEqual([head.status, head.headers.get('content-type'), (await head.arrayBuffer()).byteLength], [200, type, 0]);
  }
  const part = await ask('/r2/intro/gen-1.mp4', { headers: { range: 'bytes=10-19' } }, (request) => {
    assert.equal(request.headers.get('range'), 'bytes=10-19');
    return new Response(BYTES.slice(10, 20), { status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': 'bytes 10-19/256', 'content-length': '10' } });
  });
  assert.deepEqual(['content-type', 'accept-ranges', 'content-range', 'content-length'].map((name) => part.headers.get(name)), ['video/mp4', 'bytes', 'bytes 10-19/256', '10']);
  assert.equal(part.status, 206);
  assert.deepEqual(new Uint8Array(await part.arrayBuffer()), BYTES.slice(10, 20));
});

test('the Web Worker keeps refusals from Engine instead of answering with the app page', async () => {
  for (const [path, status] of [
    ['/r2/private-adventure-media/task.png', 404], ['/r2/intro/missing.png', 404], ['/r2/intro/gen-1.mp4', 416], ['/r2/intro/gen-1.mp4', 500],
    ['/api/v1/adventure-media/task/asset?uid=a&expires=1&signature=0', 404],
  ] as const) {
    const refused = await ask(path, {}, () => new Response('refused', { status }));
    assert.deepEqual([refused.status, await refused.text()], [status, 'refused'], path);
  }
});

test('the Web Worker hands an event stream over while it is still open, for Engine and for Codex Shell', async () => {
  for (const [binding, path, received] of [
    ['ANIFY_ENGINE', '/api/v1/events?after=1', '/api/v1/events?after=1'],
    ['CODEX_SHELL', '/api/codex/v1/runs?after=1', '/v1/runs?after=1'],
  ] as const) {
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const seen: Request[] = [];
    const upstream = { fetch: async (request: Request) => {
      seen.push(request);
      return new Response(new ReadableStream({ start(controller) { body = controller; } }), { status: 201, headers: { 'content-type': 'text/event-stream' } });
    } };
    const response = await worker.fetch(new Request(`https://web.test${path}`, {
      method: 'POST', body: 'input', headers: { authorization: 'Bearer token', 'idempotency-key': 'key', 'last-event-id': '7' },
    }), { ANIFY_ENGINE: unused, CODEX_SHELL: unused, ASSETS: unused, OAUTH_KV: {}, [binding]: upstream }, {}) as Response;

    const { pathname, search } = new URL(seen[0].url);
    assert.deepEqual([pathname + search, seen[0].method, await seen[0].text()], [received, 'POST', 'input']);
    assert.deepEqual(['authorization', 'idempotency-key', 'last-event-id'].map((name) => seen[0].headers.get(name)), ['Bearer token', 'key', '7']);
    assert.deepEqual([response.status, response.headers.get('cache-control')], [201, 'no-cache, no-transform']);
    const reader = response.body!.getReader();
    body.enqueue(BYTES);
    assert.deepEqual((await reader.read()).value, BYTES, 'the first part arrives before the stream ends');
  }
});

test('the registration page of the app is not the registration endpoint of OAuth clients', async () => {
  const env = { ANIFY_ENGINE: unused, CODEX_SHELL: unused, ASSETS: { fetch: async () => new Response('app') }, OAUTH_KV: {} };
  assert.equal(await (await worker.fetch(new Request('https://web.test/register'), env, {}) as Response).text(), 'app');
  assert.notEqual(await (await worker.fetch(new Request('https://web.test/oauth/register'), env, {}) as Response).text(), 'app');
});
