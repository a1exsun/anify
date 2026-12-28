import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { after, afterEach, beforeEach, test } from 'node:test';
import { createChatGPT } from './chatgpt.ts';
import { startFakeOpenAI } from './fake-openai.ts';
import { createGateway } from './gateway.ts';

const origin = `http://localhost:${Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110) + 41}`;
const WEB = 'http://localhost:5173';
const PAGE = { host: 'localhost:5173', origin: WEB, 'sec-fetch-site': 'same-origin' };
const folder = mkdtempSync(join(tmpdir(), 'anify-chatgpt-'));
const gateway = createGateway(async (header) => header, { email: '', password: '' });
const stopGateway = await gateway.listen(origin);
let openai: Awaited<ReturnType<typeof startFakeOpenAI>>;
let file = '';
let printed: string[] = [];

let answer: ReturnType<typeof createChatGPT>;
const start = () => { answer = createChatGPT({ file, web: WEB, auth: openai.origin, api: `${openai.origin}/v1`, print: (line) => printed.push(line) }); };
beforeEach(async () => {
  openai = await startFakeOpenAI();
  file = join(folder, `${crypto.randomUUID()}.json`);
  printed = [];
  start();
});
afterEach(() => openai.close());
after(() => { stopGateway(); rmSync(folder, { recursive: true }); });

const call = (path: string, body?: object, headers: Record<string, string> = PAGE) =>
  answer(new Request(`${WEB}/__local/chatgpt${path}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }));
const account = async () => await (await call('/account')).json() as { email: string | null; problem?: string; accounts: { id: string; email: string }[] };
const visit = async (url: string) => (await fetch(url, { redirect: 'manual' })).headers.get('location')!;
/** What the browser does, up to the page that it ends on. */
async function login(body: { account?: string } = {}) {
  const { url } = await (await call('/login', body)).json() as { url: string };
  return visit(await visit(url));
}
const stored = () => JSON.parse(readFileSync(file, 'utf8'));
const user = (text: string) => ({ role: 'user', content: [{ type: 'input_text', text }] });
const ask = (text = 'hello', more: object = {}) => call('/v1/responses', { model: 'fixed-reply', stream: true, input: [{ role: 'system', content: 'Build rooms.' }, user(text)], ...more });
const refusal = async (response: Response) => [response.status, (await response.json() as { error: { code: string } }).error.code];

test('the first sign-in registers Anify, keeps the tokens in one private file and shows none of them to the page', async () => {
  assert.deepEqual(await account(), { email: null, accounts: [] });
  assert.deepEqual(await refusal(await ask()), [401, 'chatgpt_signed_out']);
  assert.equal(await login(), `${WEB}/settings?section=connection#chatgpt`);

  const [query] = openai.seen.authorize;
  assert.deepEqual([query!.client_id, query!.agent_name_hint, query!.scope], ['dynamic_agent_client', 'Anify', 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct']);
  assert.match(query!.redirect_uri!, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  const state = await account();
  assert.equal(state.email, 'first@example.com');
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const { tokens } = stored().accounts[0];
  const models = await (await call('/v1/models')).json();
  assert.deepEqual(models, { data: [{ id: 'fixed-reply', display_name: 'Fixed Reply' }] });
  const reply = await (await ask()).text();
  assert.match(reply, /response\.completed/);
  const shown = JSON.stringify([state, models, reply, printed]);
  assert.ok(!shown.includes(tokens.access) && !shown.includes(tokens.refresh));
});

test('a restart keeps the sign-in, and requests that come together share one refresh', async () => {
  openai.next.lifetime = 30;
  await login();
  const { refresh } = stored().accounts[0].tokens;
  openai.next.lifetime = 3600;
  start();
  assert.deepEqual(await Promise.all([ask(), ask(), ask()].map(async (response) => (await response).status)), [200, 200, 200]);
  const refreshes = openai.seen.token.filter(({ grant_type }) => grant_type === 'refresh_token');
  assert.deepEqual(refreshes.map((form) => [form.refresh_token, 'scope' in form]), [[refresh, false]]);
  assert.notEqual(stored().accounts[0].tokens.refresh, refresh);
});

test('without the permission for the plan nothing is connected, and the next sign-in asks for it again', async () => {
  openai.next.allows = 'nothing';
  await login();
  assert.deepEqual(await account(), { email: null, problem: 'declined', accounts: [] });
  assert.equal(openai.seen.token.length, 0);
  openai.next.allows = 'no plan';
  await login();
  const { problem, email, accounts } = await account();
  assert.deepEqual([problem, email, accounts.length], ['declined', null, 1]);
  assert.deepEqual(await refusal(await ask()), [401, 'chatgpt_signed_out']);
  openai.next.allows = 'everything';
  await login({ account: accounts[0]!.id });
  const { client_id, prompt, agent_name_hint, ext_agent_host_id } = openai.seen.authorize.at(-1)!;
  assert.deepEqual([client_id, prompt, agent_name_hint, ext_agent_host_id], [accounts[0]!.id, 'consent', undefined, openai.seen.authorize[0]!.ext_agent_host_id]);
  assert.equal((await ask()).status, 200);
});

test('signing out withdraws the session, and every account keeps its own registration', async () => {
  await login();
  const { refresh } = stored().accounts[0].tokens;
  assert.deepEqual(await refusal(await call('/login', {})), [409, 'chatgpt_signed_in']);
  await call('/logout', {});
  assert.deepEqual(openai.seen.revoked, [refresh]);
  openai.next.person = { sub: 'user-2', email: 'second@example.com' };
  await login();
  const { accounts } = await account();
  assert.deepEqual(accounts.map(({ email }) => email), ['first@example.com', 'second@example.com']);

  openai.next.revokes = false;
  await call('/logout', {});
  assert.deepEqual([(await account()).problem, (await account()).email], ['not_revoked', null]);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /access-|refresh-/);
  // The second person signs in where the first one was asked for.
  await login({ account: accounts[0]!.id });
  assert.deepEqual([(await account()).problem, (await account()).email], ['other_account', null]);
});

test('a sign-in is refused with a wrong state, a wrong nonce or another client, and its address answers once', async () => {
  const { url } = await (await call('/login', {})).json() as { url: string };
  const back = new URL(await visit(url));
  const wrong = new URL(back);
  wrong.searchParams.set('state', 'other');
  assert.equal((await fetch(wrong)).status, 404);
  openai.next.nonce = 'other';
  await visit(back.href);
  assert.deepEqual([(await account()).problem, (await account()).email], ['failed', null]);
  await assert.rejects(fetch(back));

  // The registration was made, so it is used again.
  openai.next.nonce = undefined;
  await login();
  assert.equal(openai.seen.authorize[1]!.client_id, back.searchParams.get('client_id'));
  const { accounts: [first] } = await account();
  await call('/logout', {});
  const again = await (await call('/login', { account: first!.id })).json() as { url: string };
  const other = new URL(await visit(again.url));
  other.searchParams.set('client_id', 'oaiapp_other');
  await visit(other.href);
  assert.equal((await account()).problem, 'failed');
});

test('the request has the form that a plan takes, and a tool goes there and back', async () => {
  await login();
  const tools = [{ type: 'function', name: 'run', description: 'Builds a room.', parameters: { type: 'object' } }];
  const reply = await (await ask('build', { tools, store: true })).text();
  const [, id] = /"call_id":"([^"]+)"/.exec(reply)!;
  assert.match(reply, /"namespace":"anify"/);
  const next = await ask('build', { tools, input: [user('build'), { type: 'function_call', call_id: id, name: 'run', arguments: '{}' }, { type: 'function_call_output', call_id: id, output: 'ok' }] });
  assert.equal(next.status, 200, await next.text());
  // Codex asks for a summary of a long conversation without any tools.
  const summary = await ask('build', { tools: [], input: [user('build'), { type: 'function_call', call_id: id, name: 'mcp__anify__roll_check', arguments: '{}' }, { type: 'function_call_output', call_id: id, output: 'ok' }, user('Summarize.')] });
  assert.equal(summary.status, 200, await summary.text());
  const [first, second, third] = openai.seen.responses;
  assert.deepEqual([third.tools, third.input[1].namespace, third.input[1].name], [undefined, 'anify', 'mcp__anify__roll_check']);
  assert.deepEqual([first.store, first.input[0].role, first.tools], [false, 'developer', [{ type: 'namespace', name: 'anify', description: 'The tools of Anify.', tools }]]);
  assert.equal(second.input[1].namespace, 'anify');
});

test('a reason for no reply keeps its status and its code, and nothing is asked twice', async () => {
  await login();
  for (const [status, code] of [[429, 'subscription_sharing_usage_limit_exceeded'], [403, 'subscription_sharing_user_not_eligible'], [503, 'subscription_sharing_usage_unavailable']] as const) {
    openai.next.answer = () => Response.json({ error: { code, message: 'No.' } }, { status, headers: { 'x-request-id': 'req_1' } });
    assert.deepEqual(await refusal(await ask()), [status, code]);
    assert.equal(printed.at(-1), `[ChatGPT] ${status} ${code} req_1`);
  }
  openai.next.answer = () => Response.json({ detail: 'Not in this region.' }, { status: 403 });
  assert.deepEqual(await refusal(await ask()), [403, 'chatgpt_refused']);
  assert.equal(openai.seen.responses.length, 4);
  assert.equal((await account()).email, 'first@example.com');
});

test('a reply that ends without its last event breaks off', async () => {
  await login();
  const stream = (...events: object[]) => { openai.next.answer = () => new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')); };
  stream({ type: 'response.output_text.delta', delta: 'He wrote "type":"response.completed"' });
  await assert.rejects(async () => (await ask()).text());
  stream({ type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } });
  await assert.rejects(async () => (await ask()).text());
  stream({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'No.' } } });
  assert.match(await (await ask()).text(), /usage_limit_exceeded/);
});

test('once Anify is removed in ChatGPT the tokens are gone, but a failure of the network keeps them', async () => {
  openai.next.lifetime = 30;
  await login();
  openai.close();
  assert.deepEqual(await refusal(await ask()), [502, 'chatgpt_failed']);
  assert.ok(stored().accounts[0].tokens);

  openai = await startFakeOpenAI();
  file = `${file}.second`;
  start();
  await login();
  openai.disconnect();
  assert.deepEqual(await refusal(await ask()), [401, 'chatgpt_signed_out']);
  assert.deepEqual([(await account()).problem, (await account()).email, stored().accounts[0].tokens], ['expired', null, undefined]);
});

test('only the page of Web may spend the plan, not another website, another port or another name of this machine', async () => {
  await login();
  gateway.serveChatGPT(answer);
  // fetch would write a Host of its own.
  const through = (path: string, method: string, headers: Record<string, string>) => new Promise<Response>((resolve, reject) => {
    request(`${origin}/__local/chatgpt${path}`, { method, headers }, async (reply) => resolve(new Response(await text(reply), { status: reply.statusCode }))).once('error', reject).end(method === 'POST' ? '{}' : undefined);
  });
  const elsewhere: [string, string, Record<string, string>][] = [
    ['/v1/responses', 'POST', { ...PAGE, origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' }],
    ['/login', 'POST', { ...PAGE, origin: 'http://localhost:5174', 'sec-fetch-site': 'same-site' }],
    ['/logout', 'POST', { ...PAGE, origin: 'null' }],
    ['/v1/responses', 'POST', { host: PAGE.host }],
    ['/v1/responses', 'POST', { host: 'elsewhere.example:5173', origin: 'http://elsewhere.example:5173', 'sec-fetch-site': 'same-origin' }],
    ['/account', 'GET', { host: 'elsewhere.example:5173', 'sec-fetch-site': 'same-origin' }],
    ['/v1/models', 'GET', { host: PAGE.host, 'sec-fetch-site': 'cross-site' }],
    ['/account', 'GET', { host: new URL(origin).host }],
  ];
  for (const [path, method, headers] of elsewhere) assert.deepEqual(await refusal(await through(path, method, headers)), [403, 'origin_not_allowed'], JSON.stringify(headers));
  assert.equal(openai.seen.responses.length, 0);
  assert.equal((await through('/account', 'GET', { host: PAGE.host, 'sec-fetch-site': 'same-origin' })).status, 200);
});
