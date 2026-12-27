import type { ErrorEvent } from '@sentry/browser';

import { expect, test as base, type Page } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';
import { connect, model } from '../../games/stage.ts';
import { installAccounts } from './accounts.ts';

const KEY = 'anify:scene';
const TABLE = `game:${'b'.repeat(32)}`;
const ROUND = `/round/${'c'.repeat(64)}/index.html`;
const SECRET = 'Alicia-secret';

const envelopes = async (page: Page) => (await page.request.get('/__reports')).json() as Promise<string[]>;
/** The events that the stand-in for Sentry got. */
const events = async (page: Page) => (await envelopes(page)).map((envelope) => JSON.parse(envelope.split('\n')[2]) as ErrorEvent);
const messages = async (page: Page) => (await events(page)).map((event) => event.message ?? event.exception!.values![0].value);
/** Longer than a new page waits for other windows and for Sentry. */
const nothingComes = async (page: Page) => {
  await page.waitForTimeout(5000);
  expect(await messages(page)).toEqual([]);
};
const note = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

const test = base.extend<{ scene: (behavior: string) => Promise<void> }>({
  // The tests replace files of the build, and a worker would answer first.
  serviceWorkers: 'block',
  scene: [async ({ context, page, request }, use, testInfo) => {
    const { sceneOrigin, gameOrigin } = testInfo.config.metadata as Record<string, string>;
    const scene = async (behavior: string) => { expect((await request.post(`${sceneOrigin}/control`, { data: { behavior } })).ok()).toBe(true); };
    expect((await request.post('/__build', { data: 'new', maxRetries: 1 })).ok()).toBe(true);
    await request.delete('/__reports');
    await scene('normal');
    await context.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname), (route) => route.abort());
    await installAccounts(context);
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
    const boxes = Buffer.from(model({ place: [{ size: [1, 0.1, 1], color: '#204030' }] })).toString('base64');
    await context.route(`${gameOrigin}/games.json`, (route) => route.fulfill({
      headers: { 'access-control-allow-origin': '*' }, json: { games: [{ pointId: TABLE, title: { zh: '牌局', en: 'Round' }, entry: ROUND }] },
    }));
    await context.route(`${gameOrigin}${ROUND}`, (route) => route.fulfill({
      headers: { 'content-security-policy': 'sandbox allow-scripts', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'cross-origin' },
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><script>
        const table = (${connect.toString()})({ onStart() {
          table.stage({ model: Uint8Array.from(atob('${boxes}'), (c) => c.charCodeAt(0)).buffer, seats: [{ name: 'A' }] });
          table.show({ ms: 0, objects: [], seats: [{}], status: 'Ready', choices: [] });
        }, onPick() {}, onChoose() {} });</script>`,
    }));
    await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
    await use(scene);
    // Whatever a test caused, none of it names the player or holds what the address had after its path.
    for (const envelope of await envelopes(page)) expect(envelope).not.toMatch(/secret|e2e-user|example\.test|synthetic/iu);
    await scene('normal');
  }, { auto: true }],
});

async function openApartment(page: Page) {
  await page.goto('/login');
  await page.locator('input[name="email"]').fill('e2e-user@example.test');
  await page.locator('input[name="password"]').fill('synthetic');
  await page.locator('input[name="password"]').press('Enter');
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.goto('/explore');
}

const playable = (page: Page) => expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');

test('an error is reported with the line of the code and without the words of the player', async ({ page }) => {
  await page.goto(`/login?room=${SECRET}#${SECRET}`);
  await page.evaluate(async (secret) => {
    await fetch(`/api/v1/worlds/${secret}/metadata?signature=${secret}`);
    console.log(secret);
    setTimeout(() => { throw new TypeError(`${secret} is angry`); });
    void Promise.reject(new Error(secret));
  }, SECRET);
  await expect.poll(() => messages(page)).toHaveLength(2);
  // The browsers do not agree on which of the two comes first.
  const event = (await events(page)).find(({ exception }) => exception!.values![0].type === 'TypeError')!;
  expect(event).toMatchObject({ environment: 'production', request: { url: '/login' }, exception: { values: [{ type: 'TypeError', mechanism: { handled: false } }] } });
  expect(event.request!.headers!['User-Agent']).toBe(await page.evaluate(() => navigator.userAgent));
  expect(JSON.parse((await envelopes(page))[0].split('\n')[2]).sdk.settings).toEqual({ infer_ip: 'never' });

  // Once Sentry is there, a report also tells which requests came before.
  await page.evaluate(async (secret) => {
    await fetch(`/api/v1/worlds/${secret}/metadata?signature=${secret}`);
    setTimeout(() => { (undefined as unknown as { name: string }).name; });
  }, SECRET);
  await expect.poll(() => messages(page)).toHaveLength(3);
  expect((await events(page))[2].breadcrumbs).toEqual([expect.objectContaining({ data: { method: 'GET', status_code: 200, url: '/api/v1/worlds/:id/metadata' } })]);
});

test('an error that React catches is reported from the page that shows it', async ({ page, baseURL }) => {
  await page.route('**/assets/login-*.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `export function component() { throw new Error('${SECRET}'); }` }));
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect.poll(() => messages(page)).toHaveLength(1);
  const [{ exception }] = await events(page);
  expect(exception!.values![0].mechanism!.handled).toBe(true);
  expect(exception!.values![0].stacktrace!.frames!.at(-1)!.filename).toMatch(new RegExp(`^${baseURL}/assets/login-[\\w-]+\\.js$`));
});

test('an error before the first page is reported', async ({ page }) => {
  // After the modules of the page have run and before React has drawn anything.
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const { getElementById } = document;
    document.getElementById = function (id) { if (id === 'root') throw new TypeError('root is not a function'); return getElementById.call(document, id); };
  });
  await page.goto('/login');
  await expect(page.locator('#root')).toBeEmpty();
  await expect.poll(() => messages(page)).toEqual(['root is not a function']);
});

test('a scene that fails is reported with its code', async ({ page, scene }) => {
  await scene('unsupported');
  await openApartment(page);
  await expect(page.getByTestId('explore-ue-failed')).toBeVisible();
  await expect.poll(() => messages(page)).toEqual(['Scene failed: unsupported']);
  expect(await note(page)).toBeNull();
});

test('a page that ended in the scene is reported by the next one, and only then', async ({ page }) => {
  await openApartment(page);
  await playable(page);
  await expect.poll(async () => JSON.parse((await note(page))!).stage).toBe('playable');
  await page.getByTestId(`explore-point-${TABLE}`).dispatchEvent('click');
  await expect.poll(async () => JSON.parse((await note(page)) ?? '{}').stage).toBe('table');
  const left = JSON.parse((await note(page))!) as { stage: string; start: number; last: number };

  // What the page can see is no interruption: a reload, the way to another app, and the way to another page.
  await page.reload();
  await nothingComes(page);
  await playable(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await note(page)).toBeNull();
  await page.waitForTimeout(1500);
  expect(await note(page)).toBeNull();
  await page.evaluate(() => { Reflect.deleteProperty(document, 'visibilityState'); Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false }); });
  await page.waitForTimeout(1500);
  expect(await note(page)).toBeNull();
  await page.evaluate(() => { Reflect.deleteProperty(document, 'hasFocus'); });
  await expect.poll(() => note(page)).not.toBeNull();
  await page.evaluate(() => { history.pushState(null, '', '/settings'); });
  await expect.poll(() => note(page)).toBeNull();
  await page.goto('/login');

  const reopen = async (ago: number) => {
    await page.evaluate(([key, value]) => { localStorage.setItem(key, value); }, [KEY, JSON.stringify({ ...left, start: Date.now() - ago - 42_000, last: Date.now() - ago })]);
    await page.reload();
  };
  // As a phone that was switched off.
  await reopen(6 * 60_000);
  await nothingComes(page);
  await reopen(20_000);
  await expect.poll(() => messages(page)).toEqual(['Page interrupted in the scene: table']);
  expect((await events(page))[0].tags).toMatchObject({ stage: 'table', seconds: 42, screen: expect.stringMatching(/^\d+x\d+@\d/) });
  await page.reload();
  await page.waitForTimeout(5000);
  expect(await messages(page)).toHaveLength(1);
});

test('a second window does not take the scene of the first one for an interrupted one', async ({ page, context }) => {
  await openApartment(page);
  await playable(page);
  const other = await context.newPage();
  await other.goto('/login');
  await nothingComes(other);
  expect(await note(page)).not.toBeNull();
});

test('a page that Chrome ends itself is reported by the next one', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chrome has an address that ends the page.');
  await openApartment(page);
  await playable(page);
  await expect.poll(async () => JSON.parse((await note(page))!).stage).toBe('playable');
  const crashed = page.waitForEvent('crash');
  void page.goto('chrome://crash').catch(() => {});
  await crashed;
  const next = await context.newPage();
  await next.goto('/login');
  await expect.poll(() => messages(next)).toEqual(['Page interrupted in the scene: playable']);
});

test('a build without an address of Sentry sends nothing and has no code of it', async ({ page, request }) => {
  expect((await request.post('/__build', { data: 'old', maxRetries: 1 })).ok()).toBe(true);
  const urls: string[] = [];
  page.on('request', (sent) => urls.push(sent.url()));
  await page.goto('/login');
  await page.evaluate(() => { setTimeout(() => { throw new Error('nobody hears this'); }); });
  await nothingComes(page);
  expect(urls.filter((url) => /sentry|envelope/.test(url))).toEqual([]);
});
