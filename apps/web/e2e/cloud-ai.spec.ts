import { createHash } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { memory, worker, workerEnv } from '../tests/oauthWorker.ts';
import { useFirebaseUser } from './fixtures/page.ts';

const verifier = 'v'.repeat(43);
const TOOLS = { jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'open' }] } };
const realFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = realFetch; });

for (const callback of ['https://claude.ai/api/mcp/auth_callback', 'https://chatgpt.com/connector/oauth/aB3_x-9']) {
  test(`an AI on ${new URL(callback).hostname} finds the sign-in by itself, is refused once, then allowed, and reads the list of the room tools`, async ({ page, baseURL }) => {
    // The page is the real one, and so are the Web Worker and its OAuth library. Firebase and Studio are stand-ins.
    globalThis.fetch = async (url) => (String(url).includes('identitytoolkit')
      ? Response.json({ users: [{ localId: 'player', email: 'player@example.test', emailVerified: true }] })
      : Response.json({ id_token: 'firebase', refresh_token: 'refresh', expires_in: '3600' }));
    const asked: unknown[] = [];
    const studio = { fetch: async (request: Request) => { asked.push([new URL(request.url).pathname, request.headers.get('authorization'), await request.json()]); return Response.json(TOOLS); } };
    const env = { OAUTH_KV: memory(), ANIFY_STUDIO: studio };
    Object.assign(workerEnv, { OAUTH_KV: env.OAUTH_KV, OAUTH_REGISTRATION_LIMIT: { limit: async () => ({ success: true }) } });
    const ask = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env, { waitUntil() {} }) as Promise<Response>;
    await page.route('**/oauth/authorize/*', async (route) => {
      const request = route.request();
      const answer = await ask(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() });
      await route.fulfill({ status: answer.status, contentType: 'application/json', body: await answer.text() });
    });
    await page.route(`${callback}?*`, (route) => route.fulfill({ contentType: 'text/html', body: 'Back at the AI' }));
    await useFirebaseUser(page, { email: 'player@example.test', emailVerified: true });

    // All that the AI knows is the address the player gave it.
    const address = `${baseURL}/studio/mcp`;
    const list = (token?: string) => ask(address, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    const refused = await list();
    expect(refused.status).toBe(401);
    const described = /resource_metadata="([^"]+)"/.exec(refused.headers.get('www-authenticate')!)![1];
    const { resource, authorization_servers: [issuer], scopes_supported: scopes } = await (await ask(described)).json();
    expect(resource).toBe(address);
    const server = await (await ask(`${issuer}/.well-known/oauth-authorization-server`)).json();
    expect(server).toMatchObject({ issuer, code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: expect.arrayContaining(['none']), grant_types_supported: expect.arrayContaining(['refresh_token']) });
    const { client_id } = await (await ask(server.registration_endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Cloud AI', redirect_uris: [callback], token_endpoint_auth_method: 'none' }),
    })).json();
    const request = `${server.authorization_endpoint}?${new URLSearchParams({
      response_type: 'code', client_id, redirect_uri: callback, scope: scopes.join(' '), state: 's&1', resource,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    })}`;

    for (const [name, value] of [['code_challenge', ''], ['resource', 'https://evil.example/mcp']]) {
      const wrong = new URL(request);
      wrong.searchParams.set(name, value);
      await page.goto(wrong.href);
      await expect(page.getByText('This Anify authorization request is invalid.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Allow', exact: true })).toHaveCount(0);
    }

    await page.goto(request);
    await expect(page.getByText('Cloud AI')).toBeVisible();
    await expect(page.getByText('The access goes to this website:')).toBeVisible();
    await expect(page.getByText(new URL(callback).hostname, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page).toHaveURL(`${callback}?error=access_denied&state=s%261`);

    await page.goto(request);
    await page.getByRole('button', { name: 'Allow', exact: true }).click();
    await expect(page.getByText('Back at the AI')).toBeVisible();
    const answer = new URL(page.url());
    expect([answer.origin + answer.pathname, answer.searchParams.get('state')]).toEqual([callback, 's&1']);
    const token = async (fields: Record<string, string>) => (await ask(server.token_endpoint, { method: 'POST', body: new URLSearchParams({ client_id, resource, ...fields }) })).json();
    const first = await token({ grant_type: 'authorization_code', code: answer.searchParams.get('code')!, redirect_uri: callback, code_verifier: verifier });
    expect(await (await list(first.access_token)).json()).toEqual(TOOLS);
    const second = await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token });
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(await (await list(second.access_token)).json()).toEqual(TOOLS);
    const call = ['/mcp', 'Bearer firebase', { jsonrpc: '2.0', id: 1, method: 'tools/list' }];
    expect(asked).toEqual([call, call]);
  });
}
