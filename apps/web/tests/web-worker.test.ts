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
  Object.fromEntries([...['ANIFY_ENGINE', 'CODEX_SHELL', 'ASSETS'].map((name) => [name, { fetch: async (request: Request) => (answers[name] ?? named(name))(request) }]), ['OAUTH_KV', {}]]),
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
