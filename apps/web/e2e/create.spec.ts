import { expect, test, type Locator, type Page } from '@playwright/test';

import type { CoreSaveData } from '@/types/engine';
import { fakeModel } from '../../../tools/local/models';
import { e2eUser } from './fixtures/auth';
import { installGameApiMock } from './fixtures/gameApiMock';
import { deletesOf, PICTURE, storeLanguage } from './fixtures/page';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectLocatorInViewport, expectNoHorizontalOverflow, expectNoLocatorOverlap } from './mobile-layout-assertions';

/** `VITE_GAME_ORIGIN` of playwright.config.ts. */
const gameOrigin = `http://localhost:${Number(process.env.ANIFY_E2E_PORT ?? 5175) + 2000}`;
const shots = process.env.ANIFY_CREATE_SCREENSHOTS;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** As long as a real one. */
const idOf = (word: string) => word.padEnd(32, '0');
const PINK = idOf('pink');
const draftOf = (word: string, name: string, state = 'draft', more: object = {}) => ({
  id: idOf(word), kind: 'room', name, state, changedAt: '2026-12-28T04:00:00Z', preview: name && `https://studio.test/room/${idOf(word)}/preview.jpg`, pullRequest: null, link: `${gameOrigin}/room/${idOf(word)}`, guide: 'GUIDE', place: { type: 'town' }, ...more,
});

const worldOf = (word: string, name: string, state = 'draft', more = {}) => draftOf(word, name, state, { kind: 'world', preview: null, place: null, link: `${gameOrigin}/world/${idOf(word)}`, ...more });
/** What the player begins. */
const NEW = 'n'.repeat(32);

/** Stands for the page of a draft: says that it is ready and answers each run and each choice of photos. With `hold` the second run waits until the test lets it go, and so do photos after KEEP_PHOTOS. */
const PAGE = `<!doctype html><body style="margin:0;background:#c9929f"><script>
  const tell = (message) => parent.postMessage(message, '*');
  window.held = [];
  addEventListener('message', ({ source, data }) => {
    if (source !== parent) return;
    if (data.type === 'anify.draft.photos') {
      const error = data.files.length > 10 ? 'too_many' : data.files.every((file) => file instanceof File) ? window.PHOTO_ERROR : 'unreadable';
      const added = () => tell({ type: 'anify.draft.added', id: data.id, ...(error ? { error } : { paths: data.files.map((_, at) => 'pictures/photo-' + (at + 1) + '.jpg') }), issues: ['pictures/photo-1.jpg: is not used in world.json'], trial: false });
      return window.KEEP_PHOTOS ? window.held.push(added) : added();
    }
    const answer = () => tell({ type: 'anify.draft.result', id: data.id, value: null, logs: [], ms: 1, issues: [], trial: true, pictures: ['/9j/AAAA'] });
    if (data.code.includes('mattress') && window.HOLD) window.held.push(answer); else answer();
  });
  tell({ type: 'anify.draft.ready', version: VERSION, issues: ISSUES, trial: VERSION > 0 && ISSUES.length === 0 });
</script>`;

/** What Studio has as the name and the description of every draft. */
const TEXTS = { version: 3, name: { zh: '粉色小卧室', en: 'Pink bedroom' }, description: { zh: '小美的房间，有一张软软的床。', en: 'The room of Mei, with a soft bed.' } };

async function open(page: Page, { drafts = [draftOf('pink', '')], language = 'zh', model = 'fixed-reply' as string | null, hold = false, issues = [] as string[], version = 0, save = {} as Partial<CoreSaveData> } = {}) {
  await storeLanguage(page, language);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: language as 'zh', ...save }), world: { ...e2eWorld, world: { ...e2eWorld.world, id: save.worldId ?? e2eWorld.world.id } } });
  if (model) await page.addInitScript(({ uid, model }) => {
    if (window === window.top && !localStorage.getItem('anify-create-connection')) localStorage.setItem('anify-create-connection', JSON.stringify({ uid, using: 'custom', keys: {}, custom: { format: 'chat', baseUrl: 'https://service.test/v1', key: 'synthetic-key-0001', model } }));
  }, { uid: e2eUser.uid, model });
  const asked: { text: string }[] = [];
  await page.route('https://service.test/**', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') asked.push({ text: request.postData()! });
    const answer = await fakeModel(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }));
    // The player may have stopped it meanwhile.
    await answer.arrayBuffer().then((body) => route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(body) })).catch(() => route.abort().catch(() => undefined));
  });
  await page.route('https://studio.test/room/*/preview.jpg', (route) => route.fulfill({ ...PICTURE, headers: { 'cross-origin-resource-policy': 'cross-origin' } }));
  await page.route('https://studio.test/world/*/cover*', (route) => route.fulfill({ ...PICTURE, headers: { 'cross-origin-resource-policy': 'cross-origin' } }));
  for (const address of ['room/*/room.json', 'world/*/trial']) await page.route(`https://studio.test/${address}`, (route) => route.fulfill({ json: { ...TEXTS, id: 'pink-room', worldId: `draft-${route.request().url().split('/').at(-2)}-3` }, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } }));
  for (const kind of ['room', 'world']) await page.route(`${gameOrigin}/${kind}/**`, (route) => route.fulfill({
    contentType: 'text/html', headers: { 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'cross-origin' },
    body: PAGE.replaceAll('VERSION', String(version)).replaceAll('ISSUES', JSON.stringify(issues)).replace('window.HOLD', String(hold)),
  }));
  const listed = [...drafts];
  await page.route('**/api/studio/drafts', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { drafts: listed } });
    return listed.length === 20 ? route.fulfill({ status: 409, json: { error: 'too_many_drafts' } }) : route.fulfill({ status: 201, json: draftOf(NEW, '', 'draft', route.request().postDataJSON()) });
  });
  await page.route('**/api/studio/drafts/*', (route) => {
    if (route.request().url().endsWith(`/${NEW}`)) return route.fulfill({ json: worldOf(NEW, '') });
    const at = listed.findIndex(({ id }) => route.request().url().endsWith(`/${id}`));
    if (at < 0) return route.fulfill({ status: 404, json: { error: 'not_found' } });
    if (route.request().method() !== 'DELETE') return route.fulfill({ json: listed[at] });
    listed.splice(at, 1);
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/studio/drafts/apartments', (route) => route.fulfill({ json: { taken: [{ building: 'first', unit: 1201, room: null }, { building: 'first', unit: 1301, room: 'pink-room' }] } }));
  return { asked };
}

const words = (page: Page) => page.getByPlaceholder('想改哪里，直接说');
const say = async (page: Page, text: string) => { await words(page).fill(text); await words(page).press('Enter'); };
const steps = (page: Page) => page.locator('p:has(.lucide-check)');
/** Lets the run go on, once it is there. */
const letGo = (page: Page) => expect.poll(() => page.frames().find((frame) => frame.url().startsWith(gameOrigin))!.evaluate(() => (window as unknown as { held: (() => void)[] }).held.splice(0).map((answer) => answer()).length)).toBe(1);

test('a page that closes during a run goes on with the answer it already has, and the AI hears that the code may have run', async ({ page }) => {
  const { asked } = await open(page, { hold: true });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(steps(page)).toHaveCount(1);
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await page.reload();
  await expect.poll(() => asked.length).toBe(3);
  expect(asked.map(({ text }) => text.includes('broke off'))).toEqual([false, false, true]);
  // The pictures are not stored.
  expect(asked[1].text).toContain('/9j/AAAA');
  expect(asked[2].text).not.toContain('/9j/AAAA');
  // The answer was paid for, so it is there.
  expect(asked[2].text).toContain('mattress');
  await expect(page.getByText('摆上床和地毯：这次没成，会换个办法')).toBeVisible();
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await letGo(page);
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveCount(4);
  await page.reload();
  await expect(steps(page)).toHaveCount(4);
  expect(asked).toHaveLength(6);
});

test('of two pages with one conversation only one asks the AI, and the other says so until it takes over', async ({ page, context }) => {
  const first = await open(page, { hold: true });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  const other = await context.newPage();
  const second = await open(other, { hold: true });
  await other.goto(`/create/${PINK}`);
  await expect(other.getByText('这份作品正在另一个页面里做。')).toBeVisible();
  await expect(words(other)).toBeDisabled();
  expect(second.asked).toEqual([]);

  await other.getByRole('button', { name: '改到这里做' }).click();
  await expect(page.getByText('这份作品正在另一个页面里做。')).toBeVisible();
  await expect(other.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await letGo(other);
  await expect(other.getByText(/做好了。/)).toBeVisible();
  await expect(steps(other)).toHaveCount(4);
  expect([first.asked.length, second.asked.length]).toEqual([2, 4]);

  // Nobody has it any more, so it comes back as the other page left it, and nothing is asked again.
  await other.close();
  await expect(steps(page)).toHaveCount(4);
  await expect(words(page)).toBeEnabled();
  expect(first.asked).toHaveLength(2);
});

test('a conversation that broke off long ago waits for the player before it costs anything', async ({ page }) => {
  await page.clock.install();
  const { asked } = await open(page, { hold: true });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await page.goto('/create');
  await page.clock.fastForward(11 * 60_000);
  await page.goto(`/create/${PINK}`);
  await expect(page.getByText('先停在这里了。')).toBeVisible();
  expect(asked).toHaveLength(2);
  await page.getByRole('button', { name: '接着做' }).click();
  await expect.poll(() => asked.length).toBe(3);
});

test('the player can stop at any time and go on, and a sentence in between is heard after the step', async ({ page }) => {
  const { asked } = await open(page, { hold: true });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /停止/ }).click();
  await expect(page.getByText('先停在这里了。')).toBeVisible();
  await expect(steps(page)).toHaveCount(1);
  await page.reload();
  await expect(page.getByText('先停在这里了。')).toBeVisible();
  expect(asked).toHaveLength(2);
  await page.getByRole('button', { name: '接着做' }).click();
  await expect(page.getByText('摆上床和地毯：这次没成，会换个办法')).toBeVisible();
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await say(page, '灯光暖一点');
  await expect(page.getByText('灯光暖一点')).toBeVisible();
  await letGo(page);
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveCount(3);
  await expect(page.getByText('把灯光调暖一些', { exact: true })).toBeVisible();
});

test('code that never ends gives the room a new page, and the AI hears why', async ({ page }) => {
  await page.clock.install();
  const { asked } = await open(page, { hold: true });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText('摆上床和地毯', { exact: true })).toBeVisible();
  await page.locator('iframe').evaluate((frame) => frame.setAttribute('data-old', ''));
  await page.clock.runFor(39_000);
  await expect(page.locator('iframe[data-old]')).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('iframe[data-old]')).toHaveCount(0);
  await expect(page.getByText('摆上床和地毯：这次没成，会换个办法')).toBeVisible();
  await expect(page.getByText(/做好了。/)).toBeVisible();
  expect(asked[2].text).toContain('endless loop');
});

for (const minutes of [1, 11]) test(`a request that the phone cut in the background is ${minutes > 10 ? 'not ' : ''}sent again after ${minutes} minutes`, async ({ page }) => {
  await page.clock.install();
  const { asked } = await open(page);
  await page.goto(`/create/${PINK}`);
  const show = (hidden: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  let cut = 0;
  await page.route('https://service.test/**', async (route) => {
    if (cut || route.request().method() !== 'POST') return route.fallback();
    cut += 1;
    await show(true);
    await route.abort();
  });
  await say(page, '做一间粉色的卧室');
  await expect.poll(() => cut).toBe(1);
  await expect(page.getByText('正在动手…')).toBeVisible();
  expect(asked).toEqual([]);
  await page.clock.fastForward(minutes * 60_000);
  await show(false);
  if (minutes > 10) {
    await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
    return expect(asked).toEqual([]);
  }
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveCount(4);
});

test('a request that was cut goes on by itself after a reload, because Safari cuts it before the page hears that it closes', async ({ page }) => {
  const { asked } = await open(page);
  let cut = 0;
  await page.route('https://service.test/**', (route) => {
    if (cut || route.request().method() !== 'POST') return route.fallback();
    cut += 1;
    return route.abort();
  });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  expect(asked).toHaveLength(0);
  await page.reload();
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveCount(4);
});

for (const [model, text] of [['fail-402', '余额或额度不足'], ['fail-429', '服务商现在太忙']] as const) test(`${model} is explained, and nothing that the player said is lost`, async ({ page }) => {
  await open(page, { model });
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText(text)).toBeVisible();
  await page.reload();
  await expect(page.getByText('做一间粉色的卧室')).toBeVisible();
  await page.getByRole('button', { name: '接着做' }).click();
  await expect(page.getByText(text)).toBeVisible();
});

for (const width of [390, 320]) test(`a conversation on ${width} pixels says that it uses the ChatGPT plan, and at its limit leads to the usage first`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 568 });
  await page.addInitScript((uid) => localStorage.setItem('anify-create-connection', JSON.stringify({ uid, using: 'chatgpt', keys: {}, chatgpt: { format: 'responses', baseUrl: `${location.origin}/__local/chatgpt/v1`, key: '', model: 'gpt-fixed' } })), e2eUser.uid);
  await open(page);
  await page.route('**/__local/chatgpt/v1/responses', (route) => route.fulfill({ status: 429, json: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'No.' } } }));
  await page.goto(`/create/${PINK}`);
  await expect(page.getByText('正在用 ChatGPT 套餐')).toBeVisible();
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText('ChatGPT 的用量到上限了')).toBeVisible();
  const usage = page.getByRole('link', { name: '管理用量' });
  await expect(usage).toHaveCount(2);
  for (const link of await usage.all()) await expect(link).toHaveAttribute('href', 'https://chatgpt.com/settings/usage');
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  if (shots) await page.screenshot({ path: `${shots}/chatgpt-limit-${width}.png`, animations: 'disabled' });
});

test('without a connection the pages lead to the settings, and the works are still there', async ({ page }) => {
  await open(page, { model: null, drafts: [draftOf('pink', '粉色小卧室')] });
  await page.goto('/create/scene');
  await expect(page.getByRole('link', { name: /粉色小卧室/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '开始做场景' })).toHaveCount(0);
  await page.getByRole('link', { name: /粉色小卧室/ }).click();
  await expect(page.getByPlaceholder('先连接你的 AI')).toBeDisabled();
  await page.getByRole('link', { name: '还没有连接' }).click();
  await expect(page.getByText('还没有连接。')).toBeVisible();
  await page.getByRole('link', { name: '回到创作' }).click();
  await page.getByRole('link', { name: /创作场景/ }).click();
  await page.getByRole('button', { name: '去设置' }).click();
  await expect(page.getByText('还没有连接。')).toBeVisible();
});

test('a draft is deleted only after a question, which says what stays of a room that was shared', async ({ page }) => {
  await open(page, { drafts: [draftOf('pink', '粉色小卧室'), draftOf('sea', '海边书房', 'live')] });
  const deleted = deletesOf(page);
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await page.getByRole('link', { name: '返回创作' }).click();
  const asked: string[] = [];
  const press = async (at: number, accept: boolean) => {
    page.once('dialog', (dialog) => { asked.push(dialog.message()); return accept ? dialog.accept() : dialog.dismiss(); });
    await page.getByRole('button', { name: '删除这份草稿' }).nth(at).click();
  };
  await press(0, false);
  expect(deleted).toEqual([]);
  await press(0, true);
  await expect(page.getByRole('link', { name: /粉色小卧室/ })).toHaveCount(0);
  await press(0, true);
  await expect(page.getByText('你的作品会出现在这里。')).toBeVisible();
  expect(deleted).toEqual([`/api/studio/drafts/${PINK}`, `/api/studio/drafts/${idOf('sea')}`]);
  expect(asked[0]).toContain('找不回来');
  expect(asked[2]).toContain('已经发布的场景不受影响');
  expect(await page.evaluate(() => new Promise((resolve) => {
    indexedDB.open('anify-create').onsuccess = ({ target }) => {
      (target as IDBOpenDBRequest).result.transaction('conversations').objectStore('conversations').count().onsuccess = (counted) => resolve((counted.target as IDBRequest<number>).result);
    };
  }))).toBe(0);
});

test('a room that was not accepted says so and can be shared again, and what is missing is asked of the AI in words of the player', async ({ page }) => {
  const pullRequest = 'https://github.com/somebody/anify/pull/7';
  const { asked } = await open(page, { drafts: [draftOf('pink', '粉色小卧室', 'declined', { pullRequest })], version: 3 });
  let refusal: object = { error: 'issues', issues: ['preview.jpg is missing. Take a photo of the room.'] };
  await page.route(`**/api/studio/drafts/${PINK}/submit`, (route) => route.fulfill({ status: 422, json: refusal }));
  await page.goto(`/create/${PINK}`);
  await expect(page.getByText('这次没有通过审核')).toBeVisible();
  await expect(page.getByRole('link', { name: '看原因' })).toHaveAttribute('href', pullRequest);
  await expect(page.getByText('这台设备上没有之前的对话')).toBeVisible();

  const panel = page.getByTestId('game-overlay-panel');
  const submit = async () => {
    await page.getByRole('button', { name: '发布' }).click();
    await panel.getByLabel('署名').fill('旅人');
    await panel.getByRole('button', { name: /我同意按/ }).click();
    await panel.getByRole('button', { name: '提交审核', exact: true }).click();
  };
  await page.route('https://studio.test/room/*/room.json', (route) => route.fulfill({ status: 500 }), { times: 1 });
  await page.getByRole('button', { name: '发布' }).click();
  await expect(panel.getByRole('alert')).toContainText('没能读到要公开的介绍');
  await expect(panel.getByLabel('署名')).toHaveCount(0);
  await panel.getByRole('button', { name: '重试' }).click();
  // Everything that becomes public, in both languages.
  for (const text of [TEXTS.name, TEXTS.description].flatMap(Object.values)) await expect(panel.getByText(text).last()).toBeVisible();
  await panel.getByRole('button', { name: '关闭' }).click();
  await submit();
  await expect(panel.getByRole('listitem')).toHaveText(['还没有封面图']);
  await panel.getByRole('button', { name: '让 AI 补好' }).click();
  await expect(page.getByText('把还差的地方补好，让这个场景可以发布。')).toBeVisible();
  await expect(page.getByText(/做好了。/)).toBeVisible();
  expect(asked[0].text).toContain('preview.jpg is missing');
  await expect(page.locator('body')).not.toContainText('preview.jpg');

  refusal = { error: 'author' };
  await submit();
  await expect(panel.getByRole('alert')).toContainText('也不能带邮箱');

  // Another device changed it after the player had read it.
  await page.route('https://studio.test/room/*/room.json', (route) => route.fulfill({ json: { ...TEXTS, version: 4, description: { zh: '换了一段介绍。', en: 'Another description.' } }, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } }));
  const sent = page.waitForRequest(`**/api/studio/drafts/${PINK}/submit`);
  refusal = { error: 'stale' };
  await panel.getByRole('button', { name: '提交审核', exact: true }).click();
  expect((await sent).postDataJSON().version).toBe(3);
  await expect(panel.getByRole('alert')).toContainText('内容刚刚改过了');
  await expect(panel.getByText('换了一段介绍。')).toBeVisible();
  await expect(panel.getByRole('button', { name: '提交审核', exact: true })).toBeDisabled();
});

test('an address that is no draft says so and asks nothing of the rest of Anify', async ({ page }) => {
  await open(page);
  const asked: string[] = [];
  page.on('request', (request) => { const { pathname } = new URL(request.url()); if (/^\/api\/(v1\/characters|studio\/drafts\/.)/.test(pathname)) asked.push(pathname); });
  await page.goto('/create/..%2F..%2Fv1%2Fcharacters');
  await expect(page.getByRole('alert')).toContainText('不在了');
  expect(asked).toEqual([]);
  await page.getByRole('link', { name: '返回创作' }).click();
  await expect(page.getByText('粉色小卧室').or(page.getByText('还没有名字')).first()).toBeVisible();
});

test('the newest line stays in sight when two lines come right after each other, until the player scrolls up', async ({ page }) => {
  await open(page);
  await page.goto(`/create/${PINK}`);
  await say(page, '做一间粉色的卧室');
  const last = page.getByText(/做好了。/);
  await expect(last).toBeInViewport();
  await expect(words(page)).toBeEnabled();
  /** The list grows, and grows again after it was scrolled but before that is heard. */
  const grow = () => last.evaluate((line) => new Promise<void>((resolve) => requestAnimationFrame(() => {
    const more = (height: number) => { line.style.paddingTop = `${parseFloat(line.style.paddingTop || '0') + height}px`; };
    more(100);
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { more(100); requestAnimationFrame(() => requestAnimationFrame(() => resolve())); };
    port2.postMessage(null);
  })));
  const below = () => last.evaluate((line) => { let list = line.parentElement!; while (list.scrollHeight <= list.clientHeight || getComputedStyle(list).overflowY === 'visible') list = list.parentElement!; return list.scrollHeight - list.scrollTop - list.clientHeight; });
  for (let time = 0; time < 5; time += 1) await grow();
  await expect.poll(below).toBeLessThan(48);
  await last.hover();
  await page.mouse.wheel(0, -300);
  await expect.poll(below).toBeGreaterThan(200);
  await grow();
  expect(await below()).toBeGreaterThan(400);
});

test('a player writes a world, adds photos that the AI then uses, tries it out and comes back to the same conversation', async ({ page }) => {
  const { asked } = await open(page, { drafts: [] });
  await page.goto('/create/world');
  await page.getByRole('button', { name: /写一个冒险世界/ }).click();
  await expect(page).toHaveURL(new RegExp(`/create/${NEW}$`));
  await expect(page.getByText('想要一个什么样的冒险？')).toBeVisible();
  await expect(page.getByRole('link', { name: '试玩' })).toHaveCount(0);
  await say(page, '写一个风停了的山谷');
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveCount(4);
  expect(asked[0].text).toContain('You write an adventure');

  await page.getByRole('button', { name: '加照片' }).click();
  const panel = page.getByTestId('game-overlay-panel');
  await expect(panel.getByText('只选你有权公开的照片')).toBeVisible();
  const choose = async (count: number) => {
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: '我有权使用，选照片' }).click();
    await (await chooser).setFiles(Array.from({ length: count }, (_, at) => ({ name: `${at}.png`, mimeType: 'image/png', buffer: PICTURE.body as Buffer })));
  };
  await choose(11);
  await expect(panel.getByRole('alert')).toContainText('一次最多加 10 张');
  const frame = page.frames().find((frame) => frame.url().startsWith(gameOrigin))!;
  for (const [code, text] of [['too_large', '太大了'], ['unreadable', '打不开'], ['full', '最多放 60 张'], ['not_saved', '没有存上']] as const) {
    await frame.evaluate((code) => { (window as unknown as { PHOTO_ERROR?: string }).PHOTO_ERROR = code; }, code);
    await choose(1);
    await expect(panel.getByRole('alert')).toContainText(text);
  }
  await frame.evaluate(() => { delete (window as unknown as { PHOTO_ERROR?: string }).PHOTO_ERROR; });
  const before = asked.length;
  await choose(2);
  await expect(panel).toHaveCount(0);
  await expect(page.getByText('我加了 2 张照片，把它们用到世界里。')).toBeVisible();
  await expect(steps(page)).toHaveCount(5);
  expect(asked[before].text).toContain('pictures/photo-1.jpg, pictures/photo-2.jpg');
  await expect(page.locator('body')).not.toContainText('pictures/');

  await page.getByRole('link', { name: '试玩' }).click();
  await expect(page).toHaveURL(new RegExp(`/explore\\?world=${NEW}$`));
  await expect(page.getByTestId(`adventure-entry-world-draft-${NEW}-3`)).toBeVisible();
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: '关闭' }).click();
  await expect(page).toHaveURL(new RegExp(`/create/${NEW}$`));
  await expect(steps(page)).toHaveCount(5);

  await page.route(`**/api/studio/drafts/${NEW}/submit`, (route) => route.fulfill({ json: { state: 'submitted', pullRequest: null } }));
  const sent = page.waitForRequest(`**/api/studio/drafts/${NEW}/submit`);
  await page.getByRole('button', { name: '发布' }).click();
  await panel.getByLabel('署名').fill('旅人');
  await panel.getByRole('button').nth(1).click();
  await panel.getByRole('button', { name: '提交审核', exact: true }).click();
  expect((await sent).postDataJSON().version).toBe(TEXTS.version);
});

test('a world with something missing can not be tried out, and the player reads what it is', async ({ page }) => {
  await open(page, { drafts: [worldOf('moss', '苔镇')], version: 2, issues: ['world.json: metadata.areas: a playable world needs a starting town', 'pictures/photo-1.jpg: is not used in world.json'] });
  await page.goto('/create');
  await page.getByRole('link', { name: /苔镇/ }).click();
  await expect(page.getByText('世界还在，这台设备上没有之前的对话。')).toBeVisible();
  await page.getByRole('button', { name: '发布' }).click();
  const panel = page.getByTestId('game-overlay-panel');
  await expect(panel.getByRole('listitem')).toHaveText(['地图还没连好', '有图片还没用上']);
  await panel.getByRole('button', { name: '关闭' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('link', { name: '试玩' })).toHaveCount(0);
  await page.getByRole('button', { name: '试玩' }).click();
  await expect(panel.getByRole('listitem')).toHaveText(['地图还没连好', '有图片还没用上']);
});

test('nothing closes the panel while it adds photos, and the world then says that they are not used yet', async ({ page }) => {
  // The AI has no credit, so the photos stay unused.
  const { asked } = await open(page, { drafts: [worldOf('moss', '苔镇')], version: 2, model: 'fail-402' });
  await page.goto(`/create/${idOf('moss')}`);
  await page.getByRole('button', { name: '加照片' }).click();
  await page.frames().find((frame) => frame.url().startsWith(gameOrigin))!.evaluate(() => { (window as unknown as { KEEP_PHOTOS: boolean }).KEEP_PHOTOS = true; });
  const panel = page.getByTestId('game-overlay-panel');
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: '我有权使用，选照片' }).click();
  await (await chooser).setFiles({ name: '0.png', mimeType: 'image/png', buffer: PICTURE.body as Buffer });
  await expect(panel.getByRole('status')).toHaveText('正在加照片…');
  await expect(panel.getByRole('button', { name: '关闭' })).toBeDisabled();
  await page.mouse.click(5, 400);
  await page.waitForTimeout(500);
  await expect(panel).toBeVisible();
  expect(asked).toEqual([]);
  await letGo(page);
  await expect(panel).toHaveCount(0);
  await expect(page.getByText('余额或额度不足')).toBeVisible();
  await page.getByRole('button', { name: '试玩' }).click();
  await expect(panel.getByRole('listitem')).toHaveText(['有图片还没用上']);
});

test('a page of a draft that does not open says so, stops the AI and opens again', async ({ page }) => {
  await page.clock.install();
  const { asked } = await open(page, { drafts: [worldOf('moss', '苔镇')], version: 2 });
  let broken = true;
  await page.route(`${gameOrigin}/world/**`, (route) => broken ? route.abort() : route.fallback());
  await page.goto(`/create/${idOf('moss')}`);
  await say(page, '写一个风停了的山谷');
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.locator('p:has(.animate-spin)')).toBeVisible();
  await page.clock.runFor(31_000);
  const alert = page.getByRole('alert').filter({ hasText: '草稿页面没打开，请检查网络。' });
  await expect(alert).toBeVisible();
  await expect(page.getByText('先停在这里了。')).toBeVisible();
  // Going on without the network ends the same way.
  await page.getByRole('button', { name: '接着做' }).click();
  await expect.poll(() => asked.length).toBe(2);
  await expect(alert).toHaveCount(0);
  await page.clock.runFor(31_000);
  await expect(alert).toBeVisible();
  await expect(page.getByText('先停在这里了。')).toBeVisible();
  expect(asked).toHaveLength(2);
  expect(asked[1].text).not.toContain('endless loop');

  broken = false;
  await alert.getByRole('button', { name: '重试' }).click();
  await expect(page.getByRole('link', { name: '试玩' })).toBeVisible();
  await expect(alert).toHaveCount(0);
  await page.getByRole('button', { name: '接着做' }).click();
  await expect(page.getByText(/做好了。/)).toBeVisible();
});

const { battleState, resumeCheckpoint } = createBattleSave();
for (const [name, world, drafts, end] of [
  ['their own draft', `draft-${NEW}-3`, [worldOf(NEW, '苔镇')], `/create/${NEW}`],
  ['the draft of somebody else', `draft-${NEW}-3`, [], '/'],
  ['a published world after a trial', undefined, [worldOf(NEW, '苔镇')], '/'],
] as const) for (const [path, save] of [['adventure', {}], ['battle', { battleState, resumeCheckpoint }]] as const) test(`the way out of ${path === 'battle' ? 'a battle' : 'an adventure'} in ${name} leads to ${end === '/' ? 'the home page' : 'its conversation'}`, async ({ page }) => {
  await open(page, { drafts: [...drafts], version: 2, save: { ...(world && { worldId: world }), currentAreaId: 'forest', ...save } });
  // The page of a new draft is always there in the other tests.
  if (!drafts.length) await page.route(`**/api/studio/drafts/${NEW}`, (route) => route.fulfill({ status: 404, json: { error: 'not_found' } }));
  if (!world) {
    await page.goto(`/create/${NEW}`);
    await page.getByRole('link', { name: '试玩' }).click();
    await expect(page).toHaveURL(/explore/);
  }
  const answer = world ? page.waitForResponse(`**/api/studio/drafts/${NEW}`) : undefined;
  await page.goto(`/${path}`);
  await answer;
  await page.getByTestId(/top-nav-root$/).getByRole('button', { name: end === '/' ? '首页' : '返回创作' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(end);
});

test('without a connection nobody can add photos', async ({ page }) => {
  await open(page, { drafts: [worldOf('moss', '苔镇')], version: 2, model: null });
  await page.goto(`/create/${idOf('moss')}`);
  await expect(page.getByRole('link', { name: '试玩' })).toBeVisible();
  await expect(page.getByRole('button', { name: '加照片' })).toHaveCount(0);
});

test('the twenty-first work is refused in words', async ({ page }) => {
  await open(page, { drafts: Array.from({ length: 20 }, (_, at) => draftOf(`room${at}`, `房间 ${at}`)) });
  await page.goto('/create/scene');
  await page.getByText('森林、海边和山谷').click();
  await page.getByRole('button', { name: '开始做场景' }).click();
  await expect(page.getByRole('alert')).toContainText('先删掉一份');
});

for (const [language, width, height] of [['zh', 390, 844], ['zh', 320, 568], ['en', 390, 844], ['en', 320, 568]] as const) test(`the pages fit a phone of ${width} in ${language}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const en = language === 'en';
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${language}-${width}.png` }); };
  await open(page, { language, version: 3, drafts: [
    draftOf('pink', en ? 'Pink bedroom' : '粉色小卧室', 'declined', { pullRequest: 'https://github.com/somebody/anify/pull/7' }),
    worldOf('moss', en ? 'Moss town' : '苔镇', 'submitted', { preview: `https://studio.test/world/${idOf('moss')}/cover?v=3` }), draftOf('new', ''),
  ] });
  await page.goto('/create');
  await expect(page.getByRole('link', { name: en ? /Pink bedroom/ : /粉色小卧室/ })).toBeVisible();
  const widthOf = (path: string) => page.locator(`img[src*="/${path}"]`).evaluate((picture: HTMLImageElement) => picture.naturalWidth);
  await expect.poll(() => widthOf(`${PINK}/preview.jpg`)).toBe(1);
  await expect.poll(() => widthOf(`${idOf('moss')}/cover`)).toBe(1);
  await expectNoHorizontalOverflow(page);
  await shot('home');
  await page.getByRole('link', { name: en ? /Pink bedroom/ : /粉色小卧室/ }).click();
  const input = page.locator('#anify-chat-message');
  await expect(input).toBeEnabled();
  // Broken into two lines, the link would be twice as high.
  expect((await page.getByRole('link', { name: en ? 'See why' : '看原因' }).boundingBox())!.height).toBeLessThan(30);
  await input.fill(en ? 'A pink bedroom' : '做一间粉色的卧室');
  await input.press('Enter');
  await expect(steps(page)).toHaveCount(4);
  await expect(page.getByText(en ? /^Done\./ : /做好了。/)).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await expect(input).not.toBeFocused();
  const share = page.getByRole('button', { name: en ? 'Publish' : '发布' });
  const enter = page.getByRole('link', { name: en ? 'Walk in' : '走进去' });
  await expectLocatorInViewport(input, 'the input');
  await expectNoLocatorOverlap(share, enter, 'the buttons on the room');
  await shot('editor');
  // As high as the keyboard of an iPhone.
  await input.focus();
  await page.addStyleTag({ content: `:root { --keyboard-inset-bottom: ${height * 0.38}px !important }` });
  await expect(share).toBeHidden();
  await expectLocatorInViewport(input, 'the input above the keyboard');
  await expectLocatorInViewport(page.locator('iframe'), 'the room above the keyboard');
  await expect(page.getByText(en ? /^Done\./ : /做好了。/)).toBeInViewport();
  await shot('keyboard');

  await page.goto(`/create/${idOf('moss')}`);
  const photos = page.getByRole('button', { name: en ? 'Add photos' : '加照片' });
  await expectNoLocatorOverlap(share, page.getByRole('link', { name: en ? 'Try it' : '试玩' }), 'the buttons on the world');
  await expectNoHorizontalOverflow(page);
  await photos.click();
  const choose = page.getByRole('button', { name: en ? 'I have the right, choose' : '我有权使用，选照片' });
  await expectLocatorInViewport(choose, 'the choice of photos');
  await page.waitForTimeout(300);
  await shot('photos');
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: en ? 'Close' : '关闭' }).click();
  await share.click();
  await expect(page.getByText(TEXTS.description.en)).toBeVisible();
  await expect.poll(() => widthOf(`${idOf('moss')}/cover`)).toBe(1);
  await page.waitForTimeout(300);
  await shot('world-submit');
});

test('creating has a page for each kind with the works of that kind, and games are still to come', async ({ page }) => {
  await open(page, { drafts: [draftOf('pink', '粉色小卧室'), worldOf(idOf('moss'), '苔镇')] });
  const works = page.getByRole('link', { name: /粉色小卧室|苔镇/ });
  await page.goto('/create');
  await expect(works).toHaveCount(2);
  for (const [name, path, count] of [['创作角色', 'characters', 0], ['创作场景', 'scene', 1], ['创作冒险世界', 'world', 1], ['创作小游戏', 'game', 0]] as const) {
    await page.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`/create/${path}$`));
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(works).toHaveCount(count);
    await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
    if (path === 'game') await expect(page.getByText('开发中，敬请期待')).toBeVisible();
    await page.getByRole('link', { name: '返回创作' }).click();
  }
});

const at = (unit: number) => ({ type: 'apartment', building: 'first', unit });
/** The picker and the panel as a phone shows them, upright and on its side. */
const shotBothWays = async (page: Page, name: string, shown?: Locator) => {
  for (const [width, height] of [[844, 390], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await expectNoHorizontalOverflow(page);
    if (!shots) continue;
    await shown?.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${name}-${width}.png` });
  }
};

test('a player says where a scene stands before it begins, and behind which free door', async ({ page }) => {
  await open(page, { drafts: [draftOf('pink', '粉色小卧室', 'live', { place: at(1301) })] });
  await page.goto('/create/scene');
  await expect(page.getByRole('link', { name: /粉色小卧室/ })).toContainText('公寓 1301');
  const begin = page.getByRole('button', { name: '开始做场景' });
  await expect(begin).toBeDisabled();
  await shotBothWays(page, 'types');
  await page.getByRole('radio', { name: /城镇/ }).press('Space');
  await expect(begin).toBeEnabled();
  await page.getByText('大厦里有门牌的一户').click();
  const doors = page.getByRole('group', { name: '初始公寓大厦' }).getByRole('radio');
  await expect(doors).toHaveCount(30);
  await expect(doors.first()).toHaveAccessibleName('3001');
  await expect(begin).toBeDisabled();
  for (const unit of [1201, 1301]) await expect(page.getByRole('radio', { name: `${unit}，已经有人了` })).toBeDisabled();
  const door = page.getByText('2901', { exact: true });
  expect((await door.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await door.click();
  await shotBothWays(page, 'doors');
  const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/studio/drafts'));
  await begin.click();
  expect((await sent).postDataJSON()).toEqual({ kind: 'room', place: at(2901) });
  await expect(page).toHaveURL(new RegExp(`/create/${NEW}$`));
});

test('the panel shows where a scene stands, and lets the player choose another door when somebody was faster', async ({ page }) => {
  const draft = draftOf('pink', '粉色小卧室', 'draft', { place: null });
  await open(page, { drafts: [draft], version: 3 });
  await page.route(`**/api/studio/drafts/${PINK}/place`, (route) => { draft.place = route.request().postDataJSON(); return route.fulfill({ status: 204 }); });
  await page.route(`**/api/studio/drafts/${PINK}`, (route) => route.fulfill({ json: draft }));
  const pullRequest = 'https://github.com/somebody/anify/pull/7';
  let faster = true;
  await page.route(`**/api/studio/drafts/${PINK}/submit`, (route) => faster ? route.fulfill({ status: 409, json: { error: 'unit_taken' } }) : route.fulfill({ json: { state: 'submitted', pullRequest } }));
  await page.goto(`/create/${PINK}`);
  await page.getByRole('button', { name: '发布' }).click();
  const panel = page.getByTestId('game-overlay-panel');
  const send = panel.getByRole('button', { name: '提交审核', exact: true });
  const save = panel.getByRole('button', { name: '就选这里' });
  // Begun before places were chosen.
  await panel.getByLabel('署名').fill('旅人');
  await panel.getByRole('button', { name: /我同意按/ }).click();
  await expect(save).toBeDisabled();
  await expect(send).toBeDisabled();
  await panel.getByText('大厦里有门牌的一户').click();
  // The apartment that this scene has already.
  await panel.getByText('1301', { exact: true }).click();
  await shotBothWays(page, 'panel-doors', panel.getByText('1501', { exact: true }));
  await save.click();
  await expect(panel.getByText('初始公寓大厦 1301')).toBeVisible();
  await shotBothWays(page, 'panel', panel.getByText('初始公寓大厦 1301'));

  await page.route('**/api/studio/drafts/apartments', (route) => route.fulfill({ json: { taken: [1201, 1301].map((unit) => ({ building: 'first', unit, room: null })) } }));
  await send.click();
  await expect(panel.getByRole('alert')).toContainText('刚刚被别人选走了');
  await expect(panel.getByRole('radio', { name: '1301，已经有人了' })).toBeDisabled();
  await expect(save).toBeDisabled();
  await expect(panel.getByRole('alert')).toBeInViewport();
  await shotBothWays(page, 'panel-taken', panel.getByRole('alert'));
  await panel.getByText('1101', { exact: true }).click();
  await save.click();
  await expect(panel.getByText('初始公寓大厦 1101')).toBeVisible();
  await expect(panel.getByLabel('署名')).toHaveValue('旅人');
  faster = false;
  await send.click();
  await expect(panel.getByRole('status')).toContainText('已经提交');
  expect(draft.place).toEqual(at(1101));
});
