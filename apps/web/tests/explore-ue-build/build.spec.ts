import { readdirSync, readFileSync } from 'node:fs';

import { devices, expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';

const GAME = `game:${'a'.repeat(32)}`;
const UID = 'e2e-user';
const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = () => {
  const now = Math.floor(Date.now() / 1000);
  return `${segment({ alg: 'none' })}.${segment({ sub: UID, user_id: UID, iat: now, exp: now + 3600 })}.synthetic`;
};

interface Identity { lookups: number; urls: string[] }

/** Answers the Firebase REST calls of one synthetic player. The SDK, its stores and its checks are the real ones. */
async function installIdentity(page: Page, gameOrigin: string): Promise<Identity> {
  const identity: Identity = { lookups: 0, urls: [] };
  page.context().on('request', (request) => identity.urls.push(request.url()));
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
  await page.route('https://identitytoolkit.googleapis.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith(':signInWithPassword')) {
      return route.fulfill({ json: { localId: UID, email: 'player@example.test', idToken: idToken(), refreshToken: 'synthetic-refresh', expiresIn: '3600', registered: true } });
    }
    if (pathname.endsWith(':lookup')) {
      identity.lookups += 1;
      return route.fulfill({ json: { users: [{ localId: UID, email: 'player@example.test', emailVerified: true, providerUserInfo: [] }] } });
    }
    return route.abort();
  });
  await page.route('**/api/game-points', (route) => route.fulfill({ json: { points: [{ pointId: GAME, kind: 'game', title: '无包测试页' }] } }));
  await page.route('**/api/game-points/launch', (route) => route.fulfill({
    json: { entryUrl: `${gameOrigin}/player/${'a'.repeat(32)}.00000000-0000-4000-8000-000000000000.1.1999999999.${'S'.repeat(43)}/${'c'.repeat(64)}/index.html` },
  }));
  return identity;
}

/** Where a scene is configured, signing in ends with a page load of its own, and home only appears after it. */
async function signIn(page: Page) {
  await page.locator('input[name="email"]').fill('player@example.test');
  await page.locator('input[name="password"]').fill('synthetic');
  await page.locator('input[name="password"]').press('Enter');
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/);
}

const isolated = (page: Page) => page.evaluate(() => crossOriginIsolated);
const navigate = (page: Page, path: string) => page.evaluate((to) => { history.pushState(null, '', to); }, path);
const useBuild = async (page: Page, build: 'old' | 'new') => { expect((await page.request.post('/__build', { data: build })).ok()).toBe(true); };

for (const [device, options] of Object.entries({ desktop: {}, iPhone: { userAgent: devices['iPhone 15'].userAgent } })) {
  test.describe(device, () => {
    test.use(options);
    test('signs in on a separate page and verifies the session again in the isolated one', async ({ page }, testInfo) => {
      const identity = await installIdentity(page, testInfo.config.metadata.sceneGameOrigin as string);
      await useBuild(page, 'new');
      await page.goto('/explore');
      await expect(page).toHaveURL(/\/login$/);
      await page.waitForFunction(() => !crossOriginIsolated);
      await signIn(page);
      await page.waitForFunction(() => crossOriginIsolated);
      // The first lookup belongs to the sign-in, the second to the restored session of the new document.
      await expect.poll(() => identity.lookups).toBeGreaterThanOrEqual(2);
      const documentUrl = page.url();
      await navigate(page, '/explore');
      await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
      expect(documentUrl).not.toMatch(/token|#/);
      expect(identity.urls.filter((url) => /synthetic|eyJ/.test(url))).toEqual([]);
      // An isolated page must not even try to load the sign-in frame.
      const afterSignIn = identity.urls.slice(identity.urls.lastIndexOf(documentUrl));
      expect(afterSignIn.filter((url) => /firebaseapp\.com|apis\.google\.com/.test(url))).toEqual([]);
      expect(await page.evaluate(() => [...document.querySelectorAll('iframe')].map(({ src }) => new URL(src).pathname))).toEqual(['/index.html']);
    });
  });
}

test('an installed service worker moves to the isolated page and leaves the login page alone', async ({ page }, testInfo) => {
  await installIdentity(page, testInfo.config.metadata.sceneGameOrigin as string);
  await useBuild(page, 'old');
  await page.goto('/login');
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  expect(await isolated(page)).toBe(false);

  await useBuild(page, 'new');
  // The old worker answers this navigation from its cache; the app then updates it and reloads.
  await page.reload();
  await page.waitForFunction(() => crossOriginIsolated);
  const registrations = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(({ scope }) => new URL(scope).pathname));
  expect(await registrations()).toEqual(['/']);
  const response = await page.goto('/');
  expect(response!.fromServiceWorker()).toBe(true);
  expect(await isolated(page)).toBe(true);
  for (const path of ['/login', '/register']) {
    const login = await page.goto(path);
    expect(login!.fromServiceWorker()).toBe(false);
    expect(await isolated(page)).toBe(false);
  }
  expect(await registrations()).toEqual(['/']);
});

/** Puts the new version online and lets the page find it, as its timer does every minute. */
async function release(page: Page) {
  await useBuild(page, 'new');
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
}

test('a new version waits for the page where a message is being typed and sent, not for the other tab', async ({ page, context }, testInfo) => {
  const gameOrigin = testInfo.config.metadata.sceneGameOrigin as string;
  await installIdentity(page, gameOrigin);
  await useBuild(page, 'old');
  await page.goto('/login');
  await signIn(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.locator('.home-container').getByText('Dialogue', { exact: true }).locator('xpath=..').click();
  const input = page.locator('#anify-chat-message');
  await input.fill('half a sen');

  const other = await context.newPage();
  await installIdentity(other, gameOrigin);
  await other.goto('/');
  await expect(other.locator('#anify-chat-message')).toBeVisible();
  // Only the new version isolates its pages.
  await release(other);
  await other.waitForFunction(() => crossOriginIsolated);
  await expect(input).toHaveValue('half a sen');
  expect(await isolated(page)).toBe(false);

  // The field keeps the message, locked, until Shell has accepted it.
  let deliver = () => {};
  const delivery = new Promise<void>((resolve) => { deliver = resolve; });
  const sent: string[] = [];
  await page.route('**/api/codex/v1/runs', async (route) => {
    sent.push(route.request().postDataJSON().input);
    await delivery;
    await route.fallback();
  });
  await input.fill('half a sentence');
  await input.press('Enter');
  await expect.poll(() => sent).toEqual(['half a sentence']);
  await expect(input).toHaveValue('half a sentence');
  await expect(input).toBeDisabled();
  expect(await isolated(page)).toBe(false);
  const accepted = page.waitForResponse('**/api/codex/v1/runs');
  deliver();
  expect((await accepted).ok()).toBe(true);
  await page.waitForFunction(() => crossOriginIsolated);
  expect(sent).toEqual(['half a sentence']);
});

test('a new version waits for a typed password', async ({ page }, testInfo) => {
  await installIdentity(page, testInfo.config.metadata.sceneGameOrigin as string);
  await useBuild(page, 'old');
  await page.goto('/login');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const password = page.locator('input[name="password"]');
  await password.fill('synth');
  await page.evaluate(() => { document.documentElement.dataset.version = 'old'; });
  const marked = page.locator('html[data-version=old]');
  const changed = page.evaluate(() => new Promise<void>((resolve) => { navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(resolve, 500)); }));
  await release(page);
  await changed;
  await expect(password).toHaveValue('synth');
  await expect(marked).toHaveCount(1);
  await password.fill('');
  await expect(marked).toHaveCount(0);
});

// A test of its own, because a browser that had the new version may still open the settings with it.
test('a new version waits for a new name that is not saved yet', async ({ page }, testInfo) => {
  await installIdentity(page, testInfo.config.metadata.sceneGameOrigin as string);
  await useBuild(page, 'old');
  await page.goto('/login');
  await signIn(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Unnamed user' }).click();
  const name = page.locator('input[maxlength="20"]');
  await name.fill('Traveler');
  // The field goes away here, and the name waits for the save button.
  await name.press('Enter');
  const settled = page.evaluate(() => new Promise<void>((resolve) => { navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(resolve, 500)); }));
  await release(page);
  await settled;
  await expect(page.getByRole('button', { name: 'Traveler' })).toBeVisible();
  expect(await isolated(page)).toBe(false);
  await navigate(page, '/');
  await page.waitForFunction(() => crossOriginIsolated);
});

test('an installed app opens the licenses of everything in the build', async ({ page }) => {
  await useBuild(page, 'new');
  await page.goto('/login');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const response = await page.goto('/licenses.txt');
  expect(response!.headers()['content-type']).toContain('text/plain');
  const text = await response!.text();
  const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
  const fonts = Object.keys(dependencies).filter((name) => name.startsWith('@fontsource/'));
  for (const notice of [
    'gsap.com/standard-license', '## react - ', '## @firebase/app - ', 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
    'Copyright 2018 Google LLC', 'Copyright (c) Tailwind Labs', 'Copyright (c) 2025 Shu Ding', 'uses Unreal® Engine',
    ...fonts, ...(fonts.length > 0 ? ['SIL OPEN FONT LICENSE'] : []),
  ]) expect(text).toContain(notice);
});

test('the scripts keep the copyright comment of GSAP', () => {
  const assets = 'node_modules/.cache/e2e-build/new/assets';
  const scripts = readdirSync(assets).filter((name) => name.endsWith('.js')).map((name) => readFileSync(`${assets}/${name}`, 'utf8')).join('\n');
  // Not toMatch, which would print two megabytes of code when it fails.
  expect(/@license Copyright [\d-]+, GreenSock\. All rights reserved\./.test(scripts)).toBe(true);
});

// The development server covers the other sizes; only a build bundles the styles.
test.describe('393x852', () => {
  const viewport = { width: 393, height: 852 };
  test.use({ viewport });
  test('the built styles give a game its whole area', async ({ page }, testInfo) => {
    await installIdentity(page, testInfo.config.metadata.sceneGameOrigin as string);
    await useBuild(page, 'new');
    await page.goto('/login');
    await signIn(page);
    await page.goto('/explore');
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
    await page.getByTestId(`explore-point-${GAME}`).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    const game = page.frameLocator('[data-testid="game-host"] iframe');
    await expect(page.getByTestId('game-host').getByRole('status')).toHaveCount(0);
    for (const name of ['1', '出牌', '14', '出牌']) {
      const box = (await game.getByRole('button', { name, exact: true }).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await expect(game.locator('#played')).toHaveText('1 14');
    const frame = (await page.locator('[data-testid="game-host"] iframe').boundingBox())!;
    expect([frame.x, frame.width, Math.round(frame.y + frame.height)]).toEqual([0, viewport.width, viewport.height]);
    await page.screenshot({ path: testInfo.outputPath('game.png') });
  });
});
