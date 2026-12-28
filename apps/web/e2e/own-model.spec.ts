import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { fakeModel } from '../../../tools/local/models';
import type { ModelQuestion } from '../src/lib/codex-shell/question';
import { e2eUser } from './fixtures/auth';
import { installGameApiMock } from './fixtures/gameApiMock';
import { runsOf, storeLanguage, storeSettings } from './fixtures/page';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { Shell } from './fixtures/shell';
import { expectNoHorizontalOverflow, expectNoLocatorOverlap, expectOnTop } from './mobile-layout-assertions';

const KEY = 'synthetic-key-0001';
const MODEL = 'model-of-the-player';
const REPLY = 'Fixed reply: the connection works.';
const shots = process.env.ANIFY_OWN_MODEL_SCREENSHOTS;
const TOOLS: ModelQuestion['tools'] = [{ function: { name: 'mcp__anify__look', parameters: { type: 'object', properties: {} } } }];
const ask = (...rest: ModelQuestion['messages']): ModelQuestion => ({ messages: [{ role: 'system', content: 'Play.' }, { role: 'user', content: 'Go on' }, ...rest], tools: TOOLS });

test.use({ viewport: { width: 390, height: 844 } });

/** The service of the player on a real connection. Each request waits after some words until the test lets it go or cuts it. */
async function serve(context: BrowserContext, { hold = false, speaker = '', playing = true, using = 'custom' as 'custom' | 'chatgpt' } = {}) {
  const service = { hold, requests: [] as { body: any; authorization?: string; left: boolean; go: () => void; cut: () => void }[], url: '' };
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const headers = new Headers(Object.entries(request.headers).map(([name, value]) => [name, String(value)]));
    const text = Buffer.concat(chunks).toString();
    const post = request.method === 'POST';
    const answer = await fakeModel(new Request(`http://service.test${request.url}`, { method: request.method, headers, body: post ? text : undefined }));
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    if (!post) return void response.end();
    const { promise, resolve } = Promise.withResolvers<void>();
    const entry = { body: JSON.parse(text), authorization: request.headers.authorization, left: false, go: resolve, cut: () => { response.destroy(); resolve(); } };
    response.on('close', () => { entry.left = !response.writableFinished; resolve(); });
    service.requests.push(entry);
    let sent = 0;
    for await (const chunk of answer.body as unknown as AsyncIterable<Uint8Array>) {
      if (response.destroyed) return;
      response.write(Buffer.from(chunk).toString().replace('"Fix"', `"${speaker}Fix"`));
      if (++sent === 6 && service.hold) await promise;
    }
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.once('close', () => { server.close(); server.closeAllConnections(); });
  service.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  await context.addInitScript(({ uid, own, playing, using }) => {
    if (window === window.top && !localStorage.getItem('anify-create-connection')) localStorage.setItem('anify-create-connection', JSON.stringify({ uid, using, keys: {}, [using]: own, playing }));
  }, { uid: e2eUser.uid, playing, using, own: { format: 'chat', baseUrl: service.url, key: KEY, model: MODEL } });
  return service;
}

/** The player chooses, and the run asks one question. */
async function start(page: Page, shell: Shell) {
  shell.question = (answers) => answers.length === 0 ? ask() : undefined;
  await shell.install(page);
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-0').click();
}
const last = (page: Page) => page.getByTestId('adventure-message').last();
const reading = (page: Page) => page.getByTestId('adventure-response');

/** Everything that the page sent to anybody but the service. */
function sentOf(page: Page, service: { url: string }) {
  const sent: string[] = [];
  page.on('request', (request) => { if (!request.url().startsWith(service.url)) sent.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ''}`); });
  return sent;
}

for (const [language, label] of [['zh', '聊天和冒险也用这个连接'], ['en', 'Also use it for chats and adventures']] as const) {
  test(`the player decides in ${language} whether the connection also plays`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language }) });
    await storeLanguage(page, language);
    const open = () => page.getByRole('button', { name: language === 'en' ? 'Creation AI' : '创作 AI' }).click();
    const toggle = page.getByRole('button', { name: label });
    await page.goto('/settings');
    await open();
    await expect(page.getByText(language === 'en' ? 'No connection yet.' : '还没有连接。')).toBeVisible();
    await expect(toggle).toHaveCount(0);

    await page.evaluate((uid) => localStorage.setItem('anify-create-connection', JSON.stringify({ uid, using: 'openai', keys: { openai: { key: 'synthetic', model: 'gpt-fixed' } } })), e2eUser.uid);
    await page.reload();
    await open();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await page.reload();
    await open();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    for (const [width, height] of [[390, 844], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      await toggle.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(page);
      if (shots) await page.screenshot({ path: `${shots}/toggle-${language}-${width}.png` });
    }
    await page.getByRole('button', { name: language === 'en' ? 'Delete' : '删除', exact: true }).click();
    await expect(toggle).toHaveCount(0);
  });
}

test('the reply appears while the service writes it, and Anify gets the whole answer and nothing about the service', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const sent = sentOf(page, service);
  const shell = new Shell();
  await start(page, shell);
  await expect(reading(page)).toContainText('Fixed');
  await expect(reading(page)).not.toContainText('works');
  expect(shell.answers).toEqual([]);
  service.requests[0].go();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(last(page)).toHaveText(REPLY);
  expect(shell.posts[0]).toMatchObject({ ownModel: true });
  expect(shell.answers).toEqual([{ callId: 'call-1', status: 204, answer: { text: REPLY, calls: [], finish: 'stop' } }]);
  expect(service.requests.map(({ authorization }) => authorization)).toEqual([`Bearer ${KEY}`]);
  expect(sent.length).toBeGreaterThan(5);
  for (const secret of [KEY, MODEL, new URL(service.url).host]) expect(sent.filter((text) => text.includes(secret))).toEqual([]);
});

test('an answer that was paid for is sent again after an error, and one that comes too late is no failure', async ({ page, context }) => {
  const service = await serve(context);
  const shell = new Shell();
  await start(page, shell);
  await expect(last(page)).toHaveText(REPLY);
  let failures = 2;
  await page.route(/\/model\/call-1$/u, (route) => failures-- > 0 ? route.fulfill({ status: 503, json: { error: 'busy' } }) : route.fallback());
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => shell.answers.length).toBe(2);
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  expect(service.requests).toHaveLength(2);

  // Another device answers while this one still asks.
  service.hold = true;
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => service.requests.length).toBe(3);
  shell.active!.answers.push({ text: '', calls: [], finish: 'stop' });
  service.requests[2].go();
  await expect.poll(() => shell.answers.at(-1)?.status).toBe(409);
  shell.active!.finish();
  await expect(last(page)).toHaveText('The path opens.');
});

test('a later question of the run goes to the service with the call and its result, and a summary is not shown', async ({ page, context }) => {
  const service = await serve(context);
  const shell = new Shell();
  shell.question = (answers) => [
    { messages: [{ role: 'user', content: 'Summarize 总结' }], tools: [] },
    ask({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', function: { name: 'mcp__anify__look', arguments: '{"at":"door"}' } }] }, { role: 'tool', tool_call_id: 'c1', content: 'A door.' }),
  ][answers.length] as ModelQuestion | undefined;
  await shell.install(page);
  await page.goto('/adventure');
  const shown: string[] = [];
  await page.exposeFunction('noteText', (text: string) => shown.push(text));
  await page.evaluate(() => new MutationObserver(() => (window as unknown as { noteText: (text: string) => void }).noteText(document.body.innerText)).observe(document.body, { subtree: true, childList: true, characterData: true }));
  await page.getByTestId('adventure-choice-0').click();
  await expect(last(page)).toHaveText(REPLY);
  expect(shell.answers.map(({ status }) => status)).toEqual([204, 204]);
  expect(shown.join()).not.toContain('固定回复');
  expect(service.requests[1].body.messages.slice(2)).toMatchObject([
    { role: 'assistant', tool_calls: [{ id: 'c1', function: { name: 'mcp__anify__look', arguments: '{"at":"door"}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'A door.' },
  ]);
  expect(service.requests[1].body.tools).toMatchObject(TOOLS);
});

test('the player reads why the service gave no answer, and Anify hears only that there is none', async ({ page, context }) => {
  const service = await serve(context);
  await context.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('anify-create-connection')!);
    stored.custom.model = 'fail-402';
    localStorage.setItem('anify-create-connection', JSON.stringify(stored));
  });
  const sent = sentOf(page, service);
  const shell = new Shell();
  await start(page, shell);
  await expect(last(page)).toContainText('There is not enough credit or quota.');
  await expect(last(page)).not.toContainText('fixed');
  expect(shell.answers).toEqual([{ callId: 'call-1', status: 204, answer: { failed: true } }]);
  for (const secret of [KEY, 'fail-402', 'fixed reply 402', 'fixed_402', new URL(service.url).host]) expect(sent.filter((text) => text.includes(secret))).toEqual([]);
});

test('a question that comes again while the service still answers is read again, but not paid for again', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const shell = new Shell();
  await start(page, shell);
  await expect(reading(page)).toContainText('Fixed');
  expect(shell.reads).toBe(1);
  shell.repeatQuestion();
  await expect.poll(() => shell.reads).toBe(2);
  service.requests[0].go();
  await expect(last(page)).toHaveText(REPLY);
  expect(service.requests).toHaveLength(1);
});

test('a device without the switch leaves the question of a run from elsewhere alone', async ({ page, context }) => {
  const service = await serve(context, { playing: false });
  const shell = new Shell();
  shell.question = (answers) => answers.length === 0 ? ask() : undefined;
  const run = shell.start(shell.save.adventure!.gmThreadId!, 'Search the clearing');
  await shell.install(page);
  const asked = page.waitForResponse(async (response) => response.url().endsWith('/events') && (await response.text()).includes('model.asked'));
  await page.goto('/adventure');
  await asked;
  await page.waitForTimeout(500);
  expect(shell.reads).toBe(0);
  run.answers.push({ text: '', calls: [], finish: 'stop' });
  run.finish();
  await expect(last(page)).toHaveText('The path opens.');
  expect(service.requests).toEqual([]);
});

test('of two pages only one asks, and the other one asks when it closes', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const shell = new Shell();
  await start(page, shell);
  await expect.poll(() => service.requests.length).toBe(1);
  const second = await context.newPage();
  await shell.install(second);
  await second.goto('/adventure');
  await expect(second.getByRole('button', { name: 'Stop the reply', exact: true })).toBeVisible();
  // Time for a second request that must not come.
  await second.waitForTimeout(1500);
  expect(service.requests).toHaveLength(1);
  await page.close();
  await expect.poll(() => service.requests.length).toBe(2);
  expect(service.requests[0].left).toBe(true);
  service.requests[1].go();
  await expect(last(second)).toHaveText(REPLY);
  expect(shell.answers.map(({ status }) => status)).toEqual([204]);
});

test('after a reload the page asks again from the start', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const shell = new Shell();
  await start(page, shell);
  await expect(reading(page)).toContainText('Fixed');
  await page.reload();
  await expect.poll(() => service.requests.length).toBe(2);
  service.requests[1].go();
  await expect(last(page)).toHaveText(REPLY);
  expect(shell.answers.map(({ answer }) => answer)).toEqual([{ text: REPLY, calls: [], finish: 'stop' }]);
});

test('what the phone cuts in the background is asked again when the player is back', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const shell = new Shell();
  await start(page, shell);
  await expect(reading(page)).toContainText('Fixed');
  const show = (hidden: boolean) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await show(true);
  service.requests[0].cut();
  await page.waitForTimeout(500);
  expect(service.requests).toHaveLength(1);
  await show(false);
  await expect.poll(() => service.requests.length).toBe(2);
  service.requests[1].go();
  await expect(last(page)).toHaveText(REPLY);
  expect(shell.answers).toHaveLength(1);
});

test('a stop ends the request to the service at once', async ({ page, context }) => {
  const service = await serve(context, { hold: true });
  const shell = new Shell();
  await start(page, shell);
  await expect(reading(page)).toContainText('Fixed');
  await page.getByRole('button', { name: 'Stop the reply', exact: true }).click();
  await expect.poll(() => service.requests[0].left).toBe(true);
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  expect(shell.answers).toEqual([]);
});

for (const [name, open] of [
  ['at home', async (page: Page) => { await page.goto('/?mode=chat'); }],
  ['with a companion of the adventure', async (page: Page) => {
    await page.goto('/adventure');
    await page.locator('span.sr-only').filter({ hasText: /^Lynn$/u }).locator('..').click();
  }],
  ['with the whole party', async (page: Page) => {
    await page.goto('/adventure');
    await page.getByText('Team Chat', { exact: true }).locator('..').click();
  }],
  ['with an ally in battle', async (page: Page) => {
    await page.goto('/battle');
    await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width / 2 - height * 0.123, height * 0.44);
  }],
] as const) test(`the own AI also answers ${name}, and a ChatGPT plan says so beside the input`, async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // Words without a speaker have no place in the chat of the party.
  await serve(context, { speaker: 'Lynn: ', using: 'chatgpt' });
  const shell = new Shell(name === 'at home' ? createBaseSave({ currentAreaId: 'town' }) : name.endsWith('battle') ? createBattleSave() : createBaseSave(), () => undefined);
  shell.question = (answers) => answers.length === 0 ? ask() : undefined;
  await shell.install(page);
  await open(page);
  const usage = page.getByRole('link', { name: 'Manage usage' });
  await expect(page.getByText('Using ChatGPT plan')).toBeInViewport({ ratio: 1 });
  await expect(usage).toHaveAttribute('href', 'https://chatgpt.com/settings/usage');
  await expectOnTop(usage, 'the link to the usage');
  await expectNoLocatorOverlap(usage, page.getByRole('textbox'), 'the link to the usage and the input');
  await expectNoHorizontalOverflow(page);
  await page.getByRole('textbox').fill('Hello');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('the connection works.').last()).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/chatgpt-${name.replaceAll(' ', '-')}.png`, animations: 'disabled' });
  expect(shell.posts).toMatchObject([{ ownModel: true }]);
  await expect.poll(() => shell.answers.length).toBe(1);
});

test('debug mode asks nobody, and without the switch the AI of Anify answers', async ({ page, context }) => {
  const service = await serve(context);
  await storeSettings(page, { debugMode: true });
  const shell = new Shell();
  await shell.install(page);
  const runs = runsOf(page);
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ debug: true });
  expect(runs[0]).not.toHaveProperty('ownModel');
  await page.evaluate(() => {
    for (const [key, change] of [['anify-settings', { state: { debugMode: false }, version: 0 }], ['anify-create-connection', { playing: false }]] as const) localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), ...change }));
  });
  await page.reload();
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => runs.length).toBe(2);
  expect(runs[1]).not.toHaveProperty('debug');
  expect(runs[1]).not.toHaveProperty('ownModel');
  expect(service.requests).toEqual([]);
});
