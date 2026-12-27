import { expect, test as base, type Page } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { storeLanguage } from '../../e2e/fixtures/page.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';

const POINT = `explore-point-game:${'a'.repeat(32)}`;
const EXPLORE = '/explore?world=e2e-world&area=town';

interface Backend {
  set: (patch: Record<string, unknown>) => Promise<void>;
  log: () => Promise<{ host?: string; path?: string; cookie?: string; authorization?: string; referer?: string }[]>;
}

const test = base.extend<{ backend: Backend; language: 'zh' | 'en' }>({
  language: ['zh', { option: true }],
  backend: async ({ request }, use, testInfo) => {
    const url = testInfo.config.metadata.gameControl as string;
    const set = async (data: Record<string, unknown>) => { expect((await request.post(url, { data })).ok()).toBe(true); };
    await set({ reset: true });
    await use({ set, log: async () => (await request.get(url)).json() });
    // The tests of the scene use the same server.
    await set({ reset: true });
  },
  page: async ({ page, backend, language }, use) => {
    void backend;
    const external: string[] = [];
    await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    await installGameApiMock(page, { initialSave: createBaseSave({ language, currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
    await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
    await storeLanguage(page, language);
    await use(page);
    expect(external.filter((url) => /googleapis\.com\/v1|identitytoolkit|securetoken|anify\.ai|workers\.dev/.test(url))).toEqual([]);
  },
});

const game = (page: Page) => page.frameLocator('[data-testid="game-host"] iframe');
const inputDisabled = async (page: Page) => (await page.getByTestId('explore-ue').getAttribute('data-paused')) === 'true';

async function openGame(page: Page) {
  await page.goto(EXPLORE);
  await page.getByTestId(POINT).click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
}

async function expectSceneRestored(page: Page) {
  await expect(page.locator('[data-testid="game-host"] iframe')).toHaveCount(0);
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.locator('#app-viewport-root')).not.toHaveAttribute('inert');
  if (new URL(page.url()).pathname === '/explore') await expect.poll(() => inputDisabled(page)).toBe(false);
}

test('runs an isolated game, confirms every exit request and restores the scene', async ({ page, backend }, testInfo) => {
  await openGame(page);
  const point = page.getByTestId(POINT);
  const frame = page.getByTitle('游戏：测试游戏', { exact: true });
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(frame).toHaveAttribute('allow', /camera 'none'.*fullscreen 'none'/);
  await expect(frame).not.toHaveAttribute('allowfullscreen');
  await expect(frame).toBeFocused();
  await expect(page.getByTestId('game-host-source')).toHaveText(`来源：${testInfo.config.metadata.gameOrigin as string}`);
  await expect(page.locator('#app-viewport-root')).toHaveAttribute('inert');
  expect(await inputDisabled(page)).toBe(true);
  await expect(game(page).locator('#blocked')).toHaveText('parent cookie storage');
  await expect(game(page).locator('#reachable')).toHaveText('');

  // Two child messages make one dialog, and neither destroys the game.
  await game(page).locator('#exit').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: '继续游戏' })).toBeFocused();
  await dialog.getByRole('button', { name: '继续游戏' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(frame).toBeFocused();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start anify.game.pause anify.game.resume');

  await page.getByRole('button', { name: '退出游戏' }).click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start anify.game.pause anify.game.resume anify.game.pause');
  await dialog.getByRole('button', { name: '确认退出' }).click();
  await expectSceneRestored(page);
  await expect(point).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await point.click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
  const gameHost = new URL(testInfo.config.metadata.gameOrigin as string).host;
  const gameRequests = (await backend.log()).filter(({ host }) => host === gameHost);
  expect(gameRequests.filter(({ path }) => path?.endsWith('index.html'))).toHaveLength(2);
  // The list is read again for every start, because a new version has a new address.
  expect(gameRequests.filter(({ path }) => path === '/games.json').length).toBeGreaterThanOrEqual(3);
  for (const { cookie, authorization, referer } of gameRequests) expect([cookie, authorization, referer]).toEqual([undefined, undefined, undefined]);
});

test.describe('English', () => {
  test.use({ language: 'en' });
  test('uses the translated frame title and exit controls', async ({ page }) => {
    await openGame(page);
    await expect(page.getByTitle('Game: Test game', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Exit game' }).click();
    await page.getByRole('button', { name: 'Confirm exit' }).click();
    await expectSceneRestored(page);
  });
});

test('without any game the original scene stays usable', async ({ page, backend }) => {
  await backend.set({ listed: false });
  await page.goto(EXPLORE);
  await expect.poll(async () => (await backend.log()).some(({ path }) => path === '/games.json')).toBe(true);
  await page.getByTestId('explore-point-adventure:worlds').click();
  await expect(page.getByTestId('game-overlay-panel')).toBeVisible();
  await expect(page.getByTestId(POINT)).toHaveCount(0);
});

test('cancelling a slow start removes the frame and allows re-entry', async ({ page }, testInfo) => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(`${testInfo.config.metadata.gameOrigin as string}/**/index.html`, async (route) => { await answered; await route.continue().catch(() => undefined); }, { times: 1 });
  await page.goto(EXPLORE);
  await page.getByTestId(POINT).click();
  await expect(page.getByRole('status')).toHaveText('正在加载…');
  await page.getByRole('button', { name: '退出游戏' }).click();
  await expectSceneRestored(page);
  await page.getByTestId(POINT).click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
  answer();
  await page.waitForTimeout(1000);
  await expect(page.locator('[data-testid="game-host"] iframe')).toHaveCount(1);
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
});

test('a game that is gone since the list was read never gets a frame, and leaves the list', async ({ page, backend }) => {
  await page.goto(EXPLORE);
  await expect(page.getByTestId(POINT)).toBeVisible();
  await backend.set({ listed: false });
  await page.getByTestId(POINT).click();
  await expect(page.getByRole('alert')).toHaveText('暂时无法进入，请重试。');
  await expectSceneRestored(page);
  await expect(page.getByTestId(POINT)).toHaveCount(0);
});

test('an exit while offline keeps the game in the directory, which is read again when the network returns', async ({ page, context, backend }) => {
  await openGame(page);
  await context.setOffline(true);
  const failed = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/games.json'));
  await page.getByRole('button', { name: '退出游戏' }).click();
  await page.getByRole('button', { name: '确认退出' }).click();
  await expectSceneRestored(page);
  await failed;
  await expect(page.getByTestId('explore-point-adventure:worlds')).toBeVisible();
  await expect(page.getByTestId(POINT)).toBeVisible();

  await backend.set({ listed: false });
  await context.setOffline(false);
  await expect(page.getByTestId(POINT)).toHaveCount(0);
  await expect(page.getByTestId('explore-point-adventure:worlds')).toBeVisible();
});

test('a page that is missing never starts, and the timeout cleans up', async ({ page, backend }) => {
  await backend.set({ missing: true });
  await page.clock.install();
  await page.goto(EXPLORE);
  await page.getByTestId(POINT).click();
  // The browser shows nothing of it, so the answered request is all there is to wait for.
  await expect.poll(async () => (await backend.log()).some(({ path }) => path?.endsWith('/index.html'))).toBe(true);
  await expect(page.getByRole('status')).toHaveText('正在加载…');
  await page.clock.fastForward(16_000);
  await expect(page.getByRole('alert')).toHaveText('暂时无法进入，请重试。');
  await expectSceneRestored(page);
});

test('a game that leaves its page ends the session', async ({ page, backend }) => {
  await backend.set({ escape: true });
  await openGame(page);
  await game(page).locator('#leave').click();
  await expect(page.getByRole('alert')).toHaveText('游戏已中断，已返回场景。');
  await expectSceneRestored(page);
  expect((await backend.log()).filter(({ path }) => path === '/escaped')).toEqual([]);
});

test('leaving the route destroys the running game without asking', async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate((path) => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, EXPLORE);
  await page.getByTestId(POINT).click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
  await page.goBack();
  await expect(page).toHaveURL(/\/settings/);
  await expectSceneRestored(page);
});

test('the isolated page allows the game and apartment but excludes the sign-in frame', async ({ page }, testInfo) => {
  const otherOrigin = new URL(testInfo.config.metadata.gameControl as string).origin;
  await page.route('https://placeholder.firebaseapp.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'auth' }));
  await page.goto(EXPLORE);
  const violations = await page.evaluateHandle((other) => {
    const origins: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => origins.push(new URL(event.blockedURI).origin));
    for (const src of ['https://placeholder.firebaseapp.com/__/auth/iframe', `${other}/`, `${location.origin}/`]) {
      document.body.append(Object.assign(document.createElement('iframe'), { src }));
    }
    return origins;
  }, otherOrigin);
  await expect.poll(async () => new Set(await violations.jsonValue())).toEqual(new Set([otherOrigin, 'https://placeholder.firebaseapp.com']));
});
