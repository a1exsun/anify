import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { completeAnifyAuthorization, unauthenticatedMcpResponse } from '../server/anify-oauth.ts';

// The real Worker entry and the real OAuth library run in this process; the runtime module, the bindings and Firebase are stand-ins.
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:workers'
    ? { url: `data:text/javascript,${encodeURIComponent('export const env = { FIREBASE_API_KEY: "key" }; export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')}`, shortCircuit: true }
    : next(specifier, context)),
});
const { default: worker } = await import(new URL('../worker/anify-worker.ts', import.meta.url).href);
const runtime = 'cloudflare:workers';
const { env: workerEnv } = await import(runtime) as { env: Record<string, unknown> };

const CALLBACK = 'http://127.0.0.1:19433/callback';
const verifier = 'v'.repeat(43);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const user = (change = {}) => Response.json({ users: [{ localId: 'user-1', email: 'player@example.test', emailVerified: true, ...change }] });

/** A KV namespace that keeps its values in memory and only notes their expiry. */
function memory() {
  const values = new Map<string, string>();
  const lifetimes = new Map<string, number | undefined>();
  return {
    lifetimes,
    get: async (key: string, options?: { type?: string }) => {
      const value = values.get(key);
      return value === undefined ? null : options?.type === 'json' ? JSON.parse(value) : value;
    },
    put: async (key: string, value: string, options?: { expirationTtl?: number }) => { values.set(key, value); lifetimes.set(key, options?.expirationTtl); },
    delete: async (key: string) => void values.delete(key),
    list: async ({ prefix = '' } = {}) => ({ keys: [...values.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
}

test('an MCP client signs in, calls Engine as the player and gets a fresh Firebase session on refresh', async (t) => {
  let session = 0;
  let firebase = () => Response.json({ id_token: `id-${++session}`, refresh_token: `refresh-${session}`, expires_in: '1200' });
  const refreshedWith: (string | null)[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('https://identitytoolkit.googleapis.com/')) return user();
    assert.ok(url.startsWith('https://securetoken.googleapis.com/'), url);
    refreshedWith.push((init.body as URLSearchParams).get('refresh_token'));
    return firebase();
  });
  const asked: Record<string, string>[] = [];
  const engine = { fetch: async (request: Request) => { asked.push(Object.fromEntries(request.headers)); return new Response('data: {}', { status: 202, headers: { 'content-type': 'text/event-stream' } }); } };
  const env = { OAUTH_KV: memory(), ANIFY_ENGINE: engine };
  Object.assign(workerEnv, { OAUTH_KV: env.OAUTH_KV, OAUTH_REGISTRATION_LIMIT: { limit: async () => ({ success: true }) } });
  const ask = (path: string, init: RequestInit) => worker.fetch(new Request(`https://web.test${path}`, init), env, { waitUntil() {} }) as Promise<Response>;
  const json = (body: object, headers = {}) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  const token = (fields: Record<string, string>) => ask('/token', { method: 'POST', body: new URLSearchParams({ client_id: client.client_id, ...fields }) });
  const transport = { accept: 'application/json, text/event-stream', 'content-type': 'application/json', 'mcp-protocol-version': '2025-06-18' };
  const mcp = (accessToken: string, method = 'POST') => ask('/mcp', { method, headers: { ...transport, authorization: `Bearer ${accessToken}`, cookie: 'a=b' } });

  const metadata = await (await ask('/.well-known/oauth-authorization-server', {})).json() as Record<string, unknown>;
  assert.deepEqual(['authorization_endpoint', 'token_endpoint', 'registration_endpoint', 'scopes_supported', 'code_challenge_methods_supported'].map((name) => metadata[name]),
    ['https://web.test/authorize', 'https://web.test/token', 'https://web.test/oauth/register', ['anify:adventure'], ['S256']]);

  const client = await (await ask('/oauth/register', json({ client_name: 'test', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none' }))).json() as { client_id: string };
  const registration = `client:${client.client_id}`;
  const { lifetimes } = env.OAUTH_KV;
  const ninetyDays = 90 * 24 * 60 * 60;
  assert.equal(lifetimes.get(registration), ninetyDays, 'an unused registration expires');
  const describe = async (query: Record<string, string>) => {
    const answer = await ask(`/oauth/authorize/client?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: 'S256', ...query })}`, {});
    const { name, error } = await answer.json() as { name?: string; error?: string };
    return [answer.status, name ?? error];
  };
  assert.deepEqual(await describe({}), [200, 'test']);
  const wrongs: Record<string, string>[] = [{ client_id: 'other' }, { client_id: '' }, { redirect_uri: 'http://127.0.0.1:19433/other' }, { code_challenge_method: 'plain' }];
  for (const wrong of wrongs) {
    assert.deepEqual(await describe(wrong), [400, 'invalid_request'], JSON.stringify(wrong));
  }
  const authorize = (method: string) => ask(`/oauth/authorize/complete?${new URLSearchParams({
    response_type: 'code', client_id: client.client_id, redirect_uri: CALLBACK, scope: 'anify:adventure', state: 's', code_challenge: method === 'plain' ? verifier : challenge, code_challenge_method: method,
  })}`, json({ refreshToken: 'browser-refresh' }, { authorization: 'Bearer browser-id' }));
  assert.equal((await authorize('plain')).status, 400);
  const { redirectTo } = await (await authorize('S256')).json() as { redirectTo: string };
  const code = new URL(redirectTo).searchParams.get('code')!;
  type Tokens = { access_token: string; refresh_token: string; expires_in: number };
  const first = await (await token({ grant_type: 'authorization_code', code, redirect_uri: CALLBACK, code_verifier: verifier })).json() as Tokens;

  assert.equal(first.expires_in, 3300);

  const answer = await mcp(first.access_token);
  assert.deepEqual([answer.status, answer.headers.get('content-type')], [202, 'text/event-stream']);
  assert.deepEqual(asked, [{ ...transport, authorization: 'Bearer id-2' }]);
  assert.equal((await mcp(first.access_token, 'GET')).status, 405);
  refreshedWith.length = 0;
  lifetimes.delete(registration);
  const second = await (await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })).json() as Tokens;
  assert.equal(second.expires_in, 1200, 'the access token ends with the Firebase token');
  assert.equal(lifetimes.get(registration), ninetyDays, 'each use renews the registration');
  await mcp(second.access_token);
  assert.equal(asked.at(-1)!.authorization, 'Bearer id-3');

  firebase = () => new Response(null, { status: 429, headers: { 'retry-after': '15' } });
  const limited = await token({ grant_type: 'refresh_token', refresh_token: second.refresh_token });
  assert.deepEqual([limited.status, limited.headers.get('retry-after'), (await limited.json() as { error: string }).error], [429, '15', 'temporarily_unavailable']);
  for (const outage of [() => new Response(null, { status: 502 }), () => Response.json({})]) {
    firebase = outage;
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: second.refresh_token })).status, 503);
  }
  // Firebase replaces the token each time, and only the newest one is sure to work.
  assert.deepEqual(refreshedWith, ['refresh-2', 'refresh-3', 'refresh-3', 'refresh-3']);
});

test('the adventure tools and the room tools each have an address, a description and tokens of their own', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => (url.includes('identitytoolkit') ? user() : Response.json({ id_token: 'id', refresh_token: 'refresh', expires_in: '3600' })));
  const asked: string[] = [];
  const service = (name: string) => ({ fetch: async (request: Request) => { asked.push(`${name} ${request.method} ${new URL(request.url).pathname} ${request.headers.get('authorization')} ${await request.text()}`); return Response.json({}); } });
  const env = { OAUTH_KV: memory(), ANIFY_ENGINE: service('engine'), ANIFY_STUDIO: service('studio') };
  Object.assign(workerEnv, { OAUTH_KV: env.OAUTH_KV, OAUTH_REGISTRATION_LIMIT: { limit: async () => ({ success: true }) } });
  const ask = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`https://web.test${path}`, init), env, { waitUntil() {} }) as Promise<Response>;
  const { client_id } = await (await ask('/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none' }) })).json() as { client_id: string };

  for (const [path, other, received] of [['/mcp', '/studio/mcp', 'engine'], ['/studio/mcp', '/mcp', 'studio']] as const) {
    const refused = await ask(path, { method: 'POST' });
    const description = `/.well-known/oauth-protected-resource${path}`;
    assert.equal(refused.status, 401);
    assert.ok(refused.headers.get('www-authenticate')!.includes(`resource_metadata="https://web.test${description}"`));
    const { resource } = await (await ask(description)).json() as { resource: string };
    assert.equal(resource, `https://web.test${path}`);

    const completed = await ask(`/oauth/authorize/complete?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: 'S256', resource })}`,
      { method: 'POST', body: '{"refreshToken":"r"}', headers: { authorization: 'Bearer i' } });
    const code = new URL((await completed.json() as { redirectTo: string }).redirectTo).searchParams.get('code')!;
    const { access_token } = await (await ask('/token', { method: 'POST', body: new URLSearchParams({ client_id, grant_type: 'authorization_code', code, redirect_uri: CALLBACK, code_verifier: verifier }) })).json() as { access_token: string };
    const headers = { authorization: `Bearer ${access_token}` };
    assert.equal((await ask(path, { method: 'POST', body: 'call', headers })).status, 200);
    assert.deepEqual(asked.splice(0), [`${received} POST /mcp Bearer id call`]);
    assert.equal((await ask(path, { headers })).status, 405);
    assert.equal((await ask(other, { method: 'POST', body: 'call', headers })).status, 401);
    assert.deepEqual(asked, []);
  }
});

test('too many registrations from one network are refused with a reason and are not stored', async () => {
  const keys: string[] = [];
  const OAUTH_KV = memory();
  let success = true;
  Object.assign(workerEnv, { OAUTH_REGISTRATION_LIMIT: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success }; } } });
  const signUp = (ip: string) => worker.fetch(new Request('https://web.test/oauth/register', {
    method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify({ redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none' }),
  }), { OAUTH_KV }, {}) as Promise<Response>;
  for (const ip of ['192.0.2.1', '192.0.2.2', '2001:db8:1:2:3:4:5:6', '2001:db8:1:2::9', '2001:db8:1:3::9']) assert.equal((await signUp(ip)).status, 201);
  assert.deepEqual(keys.map((key) => keys.indexOf(key)), [0, 1, 2, 2, 4]);
  success = false;
  const refused = await signUp('192.0.2.1');
  assert.deepEqual([refused.status, await refused.json()], [429, { error: 'temporarily_unavailable', error_description: 'Too many registrations from this network. Try again in a minute.' }]);
  assert.equal(OAUTH_KV.lifetimes.size, 5);
});

test('an authorization is refused for another player, an unverified email, another scope and a callback elsewhere', async () => {
  const request = { redirectUri: CALLBACK, scope: ['anify:adventure'] };
  const run = async ({ users = [user(), user()], refresh = Response.json({ id_token: 'i', refresh_token: 'r', expires_in: 3600 }), oauth = {}, init = {} }: { users?: Response[]; refresh?: Response; oauth?: object; init?: RequestInit }) => {
    let granted: string[] | null = null;
    const answers = [...users];
    const response = await completeAnifyAuthorization(
      new Request('https://web.test/oauth/authorize/complete', { method: 'POST', body: '{"refreshToken":"r"}', headers: { authorization: 'Bearer i' }, ...init }),
      { parseAuthRequest: async () => ({ ...request, ...oauth }) as never, completeAuthorization: async ({ scope }) => { granted = scope; return { redirectTo: CALLBACK }; } },
      'key',
      async (url) => (String(url).includes('securetoken') ? refresh : answers.shift()!),
    );
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return [response.status, granted, response.headers.get('retry-after')];
  };
  assert.deepEqual(await run({}), [200, ['anify:adventure'], null]);
  assert.deepEqual(await run({ oauth: { scope: [] } }), [200, ['anify:adventure'], null]);
  for (const [name, change, status] of [
    ['other player', { users: [user(), user({ localId: 'user-2' })] }, 400],
    ['unverified email', { users: [user({ emailVerified: false }), user()] }, 403],
    ['unverified after refresh', { users: [user(), user({ emailVerified: false })] }, 400],
    ['refused token', { users: [new Response('{"users":[{"localId":"user-1","emailVerified":true}]}', { status: 400 }), user()] }, 400],
    ['no such user', { users: [user({ localId: undefined }), user({ localId: undefined })] }, 400],
    ['callback elsewhere', { oauth: { redirectUri: 'https://evil.example/callback' } }, 400],
    ['app scheme', { oauth: { redirectUri: 'app://localhost/callback' } }, 400],
    ['more scopes', { oauth: { scope: ['anify:adventure', 'admin'] } }, 400],
    ['no token', { init: { headers: {} } }, 401],
    ['no refresh token', { init: { body: '{}' } }, 400],
    ['GET', { init: { method: 'GET', body: null } }, 405],
  ] as const) assert.deepEqual(await run(change as Parameters<typeof run>[0]), [status, null, null], name);
  const busy = new Response(null, { status: 429, headers: { 'retry-after': '15' } });
  assert.deepEqual(await run({ refresh: busy }), [429, null, '15'], 'a busy Firebase is no refusal');
});

test('a browser client can read the MCP refusal, and nothing keeps it', () => {
  const { headers } = unauthenticatedMcpResponse(new Request('https://web.test/mcp'));
  assert.deepEqual([headers.get('access-control-allow-origin'), headers.get('cache-control')], ['*', 'no-store']);
});
