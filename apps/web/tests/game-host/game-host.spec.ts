import { expect, test as base, type Page } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';

const POINT = `explore-point-game:${'a'.repeat(32)}`;
const EXPLORE = '/explore?world=e2e-world&area=town';

interface Backend {
  set: (patch: Record<string, unknown>) => Promise<void>;
  log: () => Promise<{ host?: string; path?: string; cookie?: string; authorization?: string; referer?: string }[]>;
}

const test = base.extend<{ backend: Backend; language: 'zh' | 'en'; token: string }>({
  language: ['zh', { option: true }],
  token: ['synthetic-b', { option: true }],
  backend: async ({ request, token }, use, testInfo) => {
    const url = `${testInfo.config.metadata.engineOrigin}/control`;
    const set = async (data: Record<string, unknown>) => { expect((await request.post(url, { data })).ok()).toBe(true); };
    await set({ reset: true, token });
    await use({ set, log: async () => (await request.get(url)).json() });
  },
  page: async ({ page, backend, language }, use, testInfo) => {
    void backend;
    const external: string[] = [];
    await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    await installGameApiMock(page, { initialSave: createBaseSave({ language, currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
    const { gatewayOrigin } = testInfo.config.metadata as Record<string, string>;
    await page.route('**/api/game-points{,/launch}', (route) => route.continue({ url: route.request().url().replace(/^http:..[^/]+/, gatewayOrigin) }));
    await page.addInitScript((value) => {
      if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} });
      localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 }));
    }, language);
    await use(page);
    expect(external.filter((url) => /googleapis\.com\/v1|identitytoolkit|securetoken|anify\.ai|workers\.dev/.test(url))).toEqual([]);
  },
});

const game = (page: Page) => page.frameLocator('[data-testid="game-host"] iframe');
const inputDisabled = async (page: Page) => (await page.getByTestId('explore-ue').getAttribute('data-paused')) === 'true';

async function enterGame(page: Page) {
  await page.getByTestId(POINT).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText(/^(第三方游戏可能联网，请勿输入私密信息|Third-party games may connect to the internet\. Do not enter private information\.)$/)).toBeVisible();
  await expect(page.locator('[data-testid="game-host"] iframe')).toHaveCount(0);
  await dialog.getByRole('button', { name: /^(继续进入|Continue)$/ }).click();
}

async function openGame(page: Page) {
  await page.goto(EXPLORE);
  await enterGame(page);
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
  const frame = page.getByTitle('游戏：立直麻将', { exact: true });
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
  await page.screenshot({ path: testInfo.outputPath('game.png') });

  // Two child messages make one dialog, and neither destroys the game.
  await game(page).locator('#exit').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toHaveCount(1);
  await expect(dialog.getByRole('button', { name: '继续游戏' })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('confirm.png') });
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
  expect(new Set(gameRequests.filter(({ path }) => path?.endsWith('index.html')).map(({ path }) => path)).size).toBe(2);
  for (const { cookie, authorization, referer } of gameRequests) expect([cookie, authorization, referer]).toEqual([undefined, undefined, undefined]);
});

test.describe('English', () => {
  test.use({ language: 'en' });
  test('uses the translated frame title and exit controls', async ({ page }) => {
    await openGame(page);
    await expect(page.getByTitle('Game: 立直麻将', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Exit game' }).click();
    await page.getByRole('button', { name: 'Confirm exit' }).click();
    await expectSceneRestored(page);
  });
});

for (const token of ['synthetic-c', 'unknown']) {
  test.describe(token, () => {
    test.use({ token });
    test('sees no game and keeps the original scene usable', async ({ page, backend }) => {
      await page.goto(EXPLORE);
      await expect.poll(async () => (await backend.log()).some(({ path }) => path === '/api/game-points')).toBe(true);
      await page.getByTestId('explore-point-adventure:worlds').click();
      await expect(page.getByTestId('game-overlay-panel')).toBeVisible();
      await expect(page.getByTestId(POINT)).toHaveCount(0);
    });
  });
}

test('declining the third-party notice requests no ticket and asks again', async ({ page, backend }) => {
  await page.goto(EXPLORE);
  const point = page.getByTestId(POINT);
  await point.click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expectSceneRestored(page);
  await expect(point).toBeFocused();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await backend.log()).filter(({ path }) => path === '/api/game-points/launch')).toEqual([]);
  await enterGame(page);
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
});

test('cancelling a slow launch discards the late ticket and allows re-entry', async ({ page }) => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/game-points/launch', async (route) => { await answered; await route.fallback(); }, { times: 1 });
  await page.goto(EXPLORE);
  await enterGame(page);
  await page.getByRole('button', { name: '退出游戏' }).click();
  await expectSceneRestored(page);
  await page.getByTestId(POINT).click();
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
  answer();
  await page.waitForTimeout(1000);
  await expect(page.locator('[data-testid="game-host"] iframe')).toHaveCount(1);
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
});

for (const [name, patch] of Object.entries({ 'a revoked launch': { launchStatus: 403 }, 'an author ticket': { ticket: 'author' }, 'a retired ticket': { ticket: 'p' } })) {
  test(`${name} never creates a frame`, async ({ page, backend }) => {
    await backend.set(patch);
    await page.goto(EXPLORE);
    await enterGame(page);
    await expect(page.getByRole('alert')).toHaveText('暂时无法进入，请重试。');
    await expectSceneRestored(page);
  });
}

test('a game withdrawn while paused closes on resume and leaves the directory', async ({ page, backend }) => {
  await openGame(page);
  await page.getByRole('button', { name: '退出游戏' }).click();
  await backend.set({ upload: null });
  await page.getByRole('button', { name: '继续游戏' }).click();
  await expect(page.getByRole('alert')).toHaveText('游戏已中断，已返回场景。');
  await expectSceneRestored(page);
  await expect(page.getByTestId(POINT)).toHaveCount(0);
});

test('an exit while offline keeps the game in the directory, which is read again when the network returns', async ({ page, context, backend }) => {
  await openGame(page);
  await context.setOffline(true);
  const failed = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/api/game-points'));
  await page.getByRole('button', { name: '退出游戏' }).click();
  await page.getByRole('button', { name: '确认退出' }).click();
  await expectSceneRestored(page);
  await failed;
  await expect(page.getByTestId('explore-point-adventure:worlds')).toBeVisible();
  await expect(page.getByTestId(POINT)).toBeVisible();

  await backend.set({ upload: null });
  await context.setOffline(false);
  await expect(page.getByTestId(POINT)).toHaveCount(0);
  await expect(page.getByTestId('explore-point-adventure:worlds')).toBeVisible();
});

for (const [name, patch] of Object.entries({ 'forged announcements': { behavior: 'forged' }, 'an expired ticket': { lifetimeSeconds: -1 } })) {
  test(`${name}: the game never starts and the timeout cleans up`, async ({ page, backend }) => {
    await backend.set(patch);
    await page.clock.install();
    await page.goto(EXPLORE);
    await enterGame(page);
    // The browser shows nothing of an expired ticket, so the answered request is all there is to wait for.
    if (name === 'an expired ticket') await expect.poll(async () => (await backend.log()).some(({ path }) => path?.endsWith('/index.html'))).toBe(true);
    else await expect(game(page).locator('body')).not.toHaveText('');
    await page.evaluate(() => window.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [new MessageChannel().port2]));
    await expect(page.getByRole('status')).toHaveText('正在加载…');
    await page.clock.fastForward(16_000);
    await expect(page.getByRole('alert')).toHaveText('暂时无法进入，请重试。');
    await expectSceneRestored(page);
  });
}

test('a player clock that is two hours fast does not reject a fresh ticket', async ({ page }) => {
  await page.clock.install({ time: Date.now() + 7_200_000 });
  await openGame(page);
});

test('a second announcement ends the session', async ({ page, backend }) => {
  await backend.set({ behavior: 'duplicate' });
  await page.goto(EXPLORE);
  await enterGame(page);
  await expect(page.getByRole('alert')).toHaveText('游戏已中断，已返回场景。');
  await expectSceneRestored(page);
});

for (const behavior of ['reload', 'escape']) {
  test(`navigation inside the frame (${behavior}) ends the session`, async ({ page, backend }) => {
    await backend.set({ behavior });
    await openGame(page);
    await game(page).locator('#leave').click();
    await expect(page.getByRole('alert')).toHaveText('游戏已中断，已返回场景。');
    await expectSceneRestored(page);
    expect((await backend.log()).filter(({ path }) => path === '/escaped')).toEqual([]);
  });
}

test('leaving the route destroys the running game without asking', async ({ page }) => {
  await page.goto('/settings');
  await page.evaluate((path) => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }, EXPLORE);
  await enterGame(page);
  await expect(game(page).locator('#messages')).toHaveText('anify.game.start');
  await page.goBack();
  await expect(page).toHaveURL(/\/settings/);
  await expectSceneRestored(page);
});

test('the isolated page allows the game and apartment but excludes the sign-in frame', async ({ page }, testInfo) => {
  const otherOrigin = testInfo.config.metadata.engineOrigin as string;
  await page.route('https://anify-oiy-ai.firebaseapp.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'auth' }));
  await page.goto(EXPLORE);
  const violations = await page.evaluateHandle((other) => {
    const origins: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => origins.push(new URL(event.blockedURI).origin));
    for (const src of ['https://anify-oiy-ai.firebaseapp.com/__/auth/iframe', `${other}/`, `${location.origin}/`]) {
      document.body.append(Object.assign(document.createElement('iframe'), { src }));
    }
    return origins;
  }, otherOrigin);
  await expect.poll(async () => new Set(await violations.jsonValue())).toEqual(new Set([new URL(page.url()).origin, otherOrigin, 'https://anify-oiy-ai.firebaseapp.com']));
});

test('the test gateway forwards two exact routes and never rewrites another identity', async ({ playwright, backend }, testInfo) => {
  const request = await playwright.request.newContext({ baseURL: testInfo.config.metadata.gatewayOrigin as string });
  const own = { authorization: 'Bearer local-e2e-token' };
  const launch = (data: unknown, headers: Record<string, string> = own) => request.post('/api/game-points/launch', { data, headers });
  for (const path of ['/api/game-points?uid=a', '/api/game-points/', '/api/game-packages', '/api/v1/worlds']) {
    expect((await request.get(path, { headers: own })).status(), path).toBe(404);
  }
  expect((await request.post('/api/game-packages', { headers: own })).status()).toBe(404);
  expect((await request.get('/api/game-points')).status()).toBe(401);
  expect((await request.get('/api/game-points', { headers: { authorization: 'Bearer synthetic-b' } })).status()).toBe(401);
  for (const data of [{}, { pointId: 7 }, { pointId: 'game:x', uid: 'a' }, []]) expect((await launch(data)).status()).toBe(400);
  expect(await backend.log()).toEqual([]);

  const response = await launch({ pointId: `game:${'a'.repeat(32)}` });
  expect([response.status(), response.headers()['cache-control']]).toEqual([200, 'no-store']);
  expect((await backend.log()).map(({ authorization }) => authorization)).toEqual(['Bearer synthetic-b']);
});
