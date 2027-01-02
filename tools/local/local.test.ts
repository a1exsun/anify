import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium, expect, webkit, type Browser, type Page } from '@playwright/test';
import { withDescendants } from '../../apps/codex-shell/tests/helpers/serverProcess.ts';
import { sampleWorld } from '../../packages/module-contract/tests/sample.ts';
import { homeWorld } from './context.ts';
import { describeExchange } from './gateway.ts';

const PORT = Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110);
const web = `http://localhost:${PORT}`;
const api = `http://localhost:${PORT + 2}`;
const { empty } = homeWorld();
let output = '';
let local: ChildProcess;
let browser: Browser;

function start(...args: string[]) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), '--port', String(PORT), ...args], {
    // Always the stand-in page, because the browser of this test cannot draw a web package that was built here.
    env: { ...process.env, ANIFY_LOCAL_SCENE: fileURLToPath(new URL('scene', import.meta.url)) },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
  return child;
}
async function printed(pattern: RegExp): Promise<string> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const found = pattern.exec(output);
    if (found) return found[1] ?? found[0];
    if (local.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Missing ${pattern} in:\n${output}`);
}
/** Ends it as Ctrl+C does and leaves no process behind. */
async function stop() {
  if (local.exitCode !== null) return;
  const processes = withDescendants(local.pid!);
  local.kill('SIGINT');
  await once(local, 'exit');
  assert.ok(processes.length >= 4, 'itself, the Workers, the chat server and the page');
  await expect.poll(() => processes.filter((pid) => { try { return process.kill(pid, 0); } catch { return false; } })).toEqual([]);
}

before(async () => {
  local = start('--reset');
  browser = await chromium.launch({ args: ['--mute-audio'] });
  await printed(/Ctrl\+C/);
  assert.match(output, /启动 Workers 和登录\n[^]*启动网页\n[^]*启动 Studio\n/, 'a start that takes long shows its step');
});
after(async () => {
  await browser?.close();
  await stop();
});

async function openLogin(path = '/login'): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  await page.goto(web + path);
  await page.getByRole('button', { name: '中文', exact: true }).click();
  return page;
}
async function submit(page: Page, fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value);
  await page.locator('form button[type=submit]').click();
}

async function signIn(): Promise<string> {
  const response = await fetch(`${api}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'player@anify.test', password: 'anify-local', returnSecureToken: true }),
  });
  return (await response.json() as { idToken: string }).idToken;
}
const playerSave = async () => (await fetch(`${api}/engine/api/v1/player/save`, { headers: { Authorization: `Bearer ${await signIn()}` } })).text();

test('the test account signs in, creates a save and sees the home page, also after a restart, and enters the apartment', { skip: empty }, async () => {
  const page = await openLogin();
  await submit(page, { 邮箱: 'player@anify.test', 密码: 'anify-local' });
  await page.waitForURL('**/landing');
  await page.getByRole('button', { name: /中文/ }).click();
  await page.getByRole('button', { name: '确认', exact: true }).click();
  await page.getByRole('textbox').fill('旅人');
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('#dock-explore')).toBeVisible();

  const saved = await playerSave();
  assert.match(saved, /旅人/);
  // An open page loads itself anew as soon as Vite is back, which would cut off the navigation of this test.
  await page.goto('about:blank');
  await stop();
  assert.ok(readdirSync(new URL(`../../.local/${PORT}/workers/do`, import.meta.url)).length > 0, 'the save is a file in the folder of the data');
  output = '';
  local = start();
  await printed(/Ctrl\+C/);
  assert.equal(await playerSave(), saved);
  await page.goto(web);
  await expect(page.locator('#dock-explore')).toBeVisible();

  const outside: string[] = [];
  page.on('request', (request) => { if (/^(http|ws)/u.test(request.url()) && new URL(request.url()).hostname !== 'localhost') outside.push(request.url()); });
  await page.goto(`${web}/subscription-plans`);
  await expect(page.getByText('暂无可用套餐。')).toBeVisible();
  assert.deepEqual(outside, []);

  // The page only asks whether the browser has WebGPU, and the stand-in page draws nothing with it.
  await page.addInitScript(() => { if (!navigator.gpu) Object.defineProperty(navigator, 'gpu', { value: {} }); });
  await page.goto(`${web}/explore`);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable', { timeout: 30_000 });
  await expect(page.frameLocator('[data-testid="explore-ue"] iframe').getByText('替代画面')).toBeVisible();
  await page.close();
});

test('a character answers with a fixed reply, through the chat service, Codex and the tools of Engine', { skip: empty }, async () => {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${await signIn()}` };
  const started = await fetch(`${web}/api/codex/v1/runs`, {
    method: 'POST', headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ input: '你好', gm: false, characters: ['lynn'], debug: true }),
  });
  const { runId } = await started.json() as { runId: string };
  const run = async () => (await fetch(`${web}/api/codex/v1/runs/${runId}`, { headers })).json();
  await expect.poll(run, { timeout: 20_000 }).toMatchObject({ status: 'completed', finalResponse: expect.stringContaining('调试回复：') });
  const { events } = await (await fetch(`${web}/__local/events`)).json() as { events: Array<{ kind: string; name: string; detail: string }> };
  assert.ok(events.some(({ kind, detail }) => kind === 'run' && detail === '你好'));
  assert.ok(events.some(({ kind, name }) => kind === 'tool' && name === 'anify_memory_search'));
});

test('registering, confirming the address and resetting the password use the real pages', async () => {
  const email = 'new@anify.test';
  const page = await openLogin('/register');
  await submit(page, { 邮箱: email, 密码: 'first-password' });
  const verify = await printed(/验证邮箱：(\S+)/);

  await page.goto(`${web}/login`);
  await submit(page, { 邮箱: email, 密码: 'first-password' });
  await expect(page.locator('form [aria-live]')).toContainText('验证');
  assert.equal((await fetch(verify)).status, 200);

  await page.getByRole('link', { name: /忘记密码/ }).click();
  await submit(page, { 邮箱: email });
  await page.goto(await printed(/重设密码：(\S+)/));
  await submit(page, { 新密码: 'second-password', 确认密码: 'second-password' });
  await page.waitForURL(`${web}/login`);
  await submit(page, { 邮箱: email, 密码: 'second-password' });
  await page.waitForURL('**/landing');
  await page.close();
});

test('two letters at the same moment are both printed, once each', async () => {
  const post = async (path: string, body: object) => (await fetch(`${api}/identitytoolkit.googleapis.com/v1/accounts:${path}?key=local`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })).json() as Promise<{ idToken: string }>;
  const emails = ['one@anify.test', 'two@anify.test'];
  const users = await Promise.all(emails.map((email) => post('signUp', { email, password: 'some-password', returnSecureToken: true })));
  await Promise.all(users.map(({ idToken }) => post('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken })));
  const letters = () => emails.map((email) => output.split(`给 ${email} 验证邮箱`).length - 1);
  await expect.poll(() => letters().reduce((sum, count) => sum + count)).toBe(2);
  assert.deepEqual(letters(), [1, 1]);
});

test('the gateway signs only tokens of the emulator, and Engine still refuses a damaged one', async () => {
  const idToken = await signIn();
  const status = async (token: string) => (await fetch(`${api}/engine/api/v1/player/save`, { headers: { Authorization: `Bearer ${token}` } })).status;
  assert.equal(await status(idToken), 200);
  assert.equal(await status('damaged'), 401);

  // The page of a developer sees both the tool call and the refusal, without any token.
  const call = (name: string) => fetch(`${api}/engine/mcp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }),
  }).then((answer) => answer.text());
  await call('anify_save_get');
  await call('no_such_tool');
  const summary = await fetch(`${api}/engine/api/account/usage/summary`, { headers: { Authorization: `Bearer ${idToken}` } });
  assert.equal((await summary.json() as { entitlement: { topupRemainingTokens: number } }).entitlement.topupRemainingTokens, 5000);
  const text = await (await fetch(`${web}/__local/events?after=0`)).text();
  const { events, next } = JSON.parse(text) as { next: number; events: Array<{ kind: string; name: string; ok: boolean }> };
  assert.deepEqual(events.slice(-3).map(({ kind, name, ok }) => [kind, name, ok]), [
    ['error', 'GET /engine/api/v1/player/save', false], ['tool', 'anify_save_get', true], ['tool', 'no_such_tool', false],
  ]);
  assert.ok(!text.includes(idToken));
  assert.deepEqual((await (await fetch(`${web}/__local/events?after=${next}`)).json() as { events: unknown[] }).events, []);
});

test('a program reaches the page of a room with the printed address and token', async () => {
  const mcp = await printed(/创作模组\s+(\S+\/mcp)，/);
  const authorization = await printed(/Authorization: (Bearer \S+)/);
  const call = async (name: string, args: object) => {
    const answer = await fetch(mcp, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: authorization },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    return (await answer.json() as { result: { content: { text: string }[] } }).result.content[0]!.text;
  };
  const { draft, link } = JSON.parse(await call('open', { kind: 'room', place: { type: 'apartment', building: 'first', unit: 101 } })) as { draft: string; link: string };
  // On the site of the games. Studio does not know the key.
  assert.match(link, new RegExp(`^http://127\\.0\\.0\\.1:${PORT + 4}/room/[\\w-]{43}$`));
  assert.equal((await fetch(`http://localhost:${PORT + 1}${new URL(link).pathname}`)).status, 404);
  assert.match(await call('run', { draft, code: 'return 1' }), /Nobody has the room open/);

  // The engines of Android and of the iPhone. The tests of Studio look at the page more closely.
  for (const engine of [chromium, webkit]) {
    const phone = await engine.launch({ args: engine === chromium ? ['--mute-audio'] : [] });
    const page = await phone.newPage({ locale: 'zh-CN' });
    await page.goto(link);
    await expect(page.getByRole('status')).toHaveText('已连接，等 AI 动手');
    const run = await call('run', { draft, code: `scene.name = '${engine.name()}'; look(); return scene.name` });
    assert.equal(JSON.parse(run).value, engine.name(), run);
    await phone.close();
  }
});

test('a missing picture is an event, and the music that is not in the repository is none', () => {
  assert.deepEqual(describeExchange('GET', 'engine', '/r2/web/v1/music/home.mp3', 404, '', ''), []);
  assert.equal(describeExchange('GET', 'engine', '/r2/web/v1/worlds/potion.png', 404, '', 'Not found')[0]!.kind, 'error');
});

test('a failed run in the stream of the chat service becomes an event with its reason', () => {
  assert.deepEqual(describeExchange('GET', 'shell', '/v1/runs/1/events', 200, '', 'id: 1\nevent: run.failed\ndata: {"status":"failed","error":"RUN_PROVIDER_UNAVAILABLE"}\n\n'),
    [{ kind: 'error', name: 'run.failed', ok: false, detail: 'RUN_PROVIDER_UNAVAILABLE' }]);
});

test('a port in use is named', async () => {
  const other = createServer().listen(PORT + 21, 'localhost');
  await once(other, 'listening');
  const child = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), '--port', String(PORT + 20)]);
  let error = '';
  child.stderr.on('data', (chunk) => { error += chunk; });
  const [code] = await once(child, 'close');
  other.close();
  assert.equal(code, 1);
  assert.match(error, new RegExp(`${PORT + 21}（Studio）`));
});

test('without the example world the page says that there is none, until the first one is made in Studio and merged', async () => {
  await stop();
  output = '';
  local = start('--empty', '--reset');
  await printed(/Ctrl\+C/);
  const page = await openLogin();
  await submit(page, { 邮箱: 'player@anify.test', 密码: 'anify-local' });
  await expect(page.getByTestId('no-world')).toContainText('还没有世界');
  assert.deepEqual(await (await fetch(`${api}/engine/api/v1/rooms`, { headers: { Authorization: `Bearer ${await signIn()}` } })).json(), { rooms: [] });

  const studio = async (method: string, path: string, body: object) => {
    const answer = await fetch(`${api}/studio/api/worlds${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await signIn()}` }, body: JSON.stringify(body),
    });
    assert.ok(answer.ok, await answer.clone().text());
    return answer.json() as Promise<{ world: { id: string }; pullRequest: string }>;
  };
  const { world } = await studio('POST', '', { name: '第一个世界' });
  // The first world gets the ID of the home world.
  const source = { ...sampleWorld(), worldId: world.id };
  for (const { metadata } of Object.values(source.locales)) metadata.world.id = world.id;
  await studio('PUT', `/${world.id}/source`, { baseRevision: 1, source });
  const { pullRequest } = await studio('POST', `/${world.id}/submit`, { expectedRevision: 2, licence: 'CC-BY-4.0' });
  assert.equal((await fetch(`${web}/__local/merge/${pullRequest.split('/').at(-1)}`)).status, 200);
  await expect.poll(async () => (await (await fetch(`${api}/engine/api/v1/worlds`)).json()).length).toBe(1);
  await page.reload();
  await page.getByRole('button', { name: /中文/ }).click();
  await expect(page.getByRole('button', { name: '确认', exact: true })).toBeEnabled();
  await page.close();
});
