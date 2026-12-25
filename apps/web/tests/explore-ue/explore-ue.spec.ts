import { writeFile } from 'node:fs/promises';

import { expect, test as base, type Page } from '@playwright/test';

import { AdventureBackend } from '../../e2e/fixtures/adventureEntryMock.ts';
import { e2eWorld } from '../../e2e/fixtures/world.ts';

const GAME = `game:${'a'.repeat(32)}`;
const WORLDS = 'explore-point-adventure:worlds';

interface Scene {
  control: (patch?: { behavior: string }) => Promise<{ alive: number; opened: number }>;
}

const test = base.extend<{ backend: AdventureBackend; scene: Scene }>({
  backend: async ({ context }, use, testInfo) => {
    const { sceneOrigin, sceneGameOrigin: gameOrigin } = testInfo.config.metadata as Record<string, string>;
    const backend = new AdventureBackend();
    await backend.install(context);
    // Later routes win: keep the real app document with its headers, and let the two synthetic origins answer.
    await context.route((url) => [sceneOrigin, gameOrigin].includes(url.origin), (route) => route.continue());
    await context.route((url) => url.hostname === '127.0.0.1' && !/\.\w+$|^\/(api|r2|@)/.test(url.pathname), (route) => (
      route.request().isNavigationRequest() ? route.continue() : route.fallback()
    ));
    await context.route('**/api/game-points', (route) => route.fulfill({ json: { points: [{ pointId: GAME, kind: 'game', title: '无包测试页' }] } }));
    await context.route('**/api/game-points/launch', (route) => route.fulfill({
      json: { entryUrl: `${gameOrigin}/player/${'a'.repeat(32)}.00000000-0000-4000-8000-000000000000.1.1999999999.${'S'.repeat(43)}/${'c'.repeat(64)}/index.html` },
    }));
    await use(backend);
    backend.assertIsolated();
  },
  scene: [async ({ request }, use, testInfo) => {
    const url = `${(testInfo.config.metadata as Record<string, string>).sceneOrigin}/control`;
    const control: Scene['control'] = async (data) => (await request.post(url, { data })).json();
    await control({ behavior: 'normal' });
    await use({ control });
  }, { auto: true }],
});

const ue = (page: Page) => page.getByTestId('explore-ue');
const ueFrame = (page: Page) => page.frameLocator('[data-testid="explore-ue"] iframe');
const received = (page: Page) => ueFrame(page).locator('body').evaluate(() => (window as unknown as { received: unknown[] }).received);

async function explore(page: Page) {
  await page.goto('/explore');
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect(ueFrame(page).getByRole('button', { name: 'Art adventure' })).toBeVisible();
}

/** Client-side navigation, as the dock does it: the React document stays the same. */
async function navigate(page: Page, path: string) {
  await page.evaluate((to) => { history.pushState(null, '', to); }, path);
}

test('isolates the page and gives the scene display points only', async ({ page, backend, scene }, testInfo) => {
  void backend;
  await explore(page);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(ueFrame(page).locator('#isolated')).toHaveText('true');
  const points = [{ pointId: GAME, kind: 'game', title: '无包测试页' }, { pointId: 'adventure:worlds', kind: 'adventure', title: 'Art adventure' }];
  // The list comes with the start message, or right after it when the scene was faster.
  const start = { type: 'anify.scene.start', v: 1, points, anchorId: null };
  expect([[start], [{ ...start, points: [] }, { type: 'anify.scene.points', v: 1, points }]]).toContainEqual(await received(page));
  const frame = page.locator('iframe');
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
  await expect(frame).toHaveAttribute('allow', 'cross-origin-isolated; autoplay; gamepad');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect.poll(async () => (await scene.control()).alive).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('explore.png') });
});

test('pauses the same scene while the selector is open and resumes it on cancel', async ({ page, backend, scene }, testInfo) => {
  void backend;
  await explore(page);
  const { opened } = await scene.control();
  await ueFrame(page).getByRole('button', { name: 'Art adventure' }).click();
  await expect(page.getByTestId('adventure-entry')).toBeVisible();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
  await expect(ueFrame(page).locator('#log')).toHaveText(/^start( points)? pause$/);
  await page.screenshot({ path: testInfo.outputPath('selector.png') });
  await page.getByRole('button', { name: /^(Close|关闭)$/ }).click();
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  await expect(ueFrame(page).locator('#log')).toHaveText(/^start( points)? pause resume points$/);
  expect(await scene.control()).toEqual({ alive: 1, opened });
});

test('pauses the scene behind a game panel', async ({ page, backend }) => {
  void backend;
  await explore(page);
  await page.getByRole('button', { name: /^(Character|角色)$/ }).click();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
});

async function enter(page: Page) {
  await page.getByTestId(WORLDS).click();
  await page.getByRole('textbox').nth(0).fill('Mira');
  await page.getByRole('textbox').nth(1).fill('Calm.');
  await page.getByTestId('adventure-entry-create-submit').click();
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
}

async function enterSky(page: Page) {
  await enter(page);
  await expect(page).toHaveURL(/\/adventure/);
}

test('the map has the places of the world of the save when the apartment is the first page', async ({ page, backend }) => {
  void backend;
  await page.route('**/api/v1/worlds/*/metadata*', async (route) => {
    const id = /worlds\/([^/]+)\/metadata/.exec(route.request().url())![1];
    const world = structuredClone(e2eWorld);
    world.world.id = id;
    world.realms[0].name = `Realm of ${id}`;
    await route.fulfill({ json: world });
  });
  const map = page.getByTestId('map-panel');
  await explore(page);
  await page.getByRole('button', { name: /^(Map|地图)$/ }).click();
  await expect(map).toContainText('Realm of anthromyth');
  await page.reload();
  await enterSky(page);
  await explore(page);
  await page.getByRole('button', { name: /^(Map|地图)$/ }).click();
  await expect(map).toContainText('Realm of sky');
});

test('unloads on entry and lets the painting resume the active save', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  await enterSky(page);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect.poll(async () => (await scene.control()).alive).toBe(0);

  const { opened } = await scene.control();
  await explore(page);
  await page.getByTestId(WORLDS).click();
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page).toHaveURL(/\/adventure/);
  expect((await scene.control()).opened).toBe(opened + 1);
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect.poll(() => scene.control()).toEqual({ alive: 1, opened: opened + 2 });
});

test('entering a world does not load the scene a second time', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  const { opened } = await scene.control();
  await enterSky(page);
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  expect((await scene.control()).opened).toBe(opened);
});

test('an entry that fails after its save arrived brings the scene back', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  const { opened } = await scene.control();
  // The list still names no active adventure, so the save that arrives with it does not fit.
  await page.route('**/api/v1/player/adventure/enter', async (route) => {
    await page.route('**/api/v1/player/companions', (list) => list.fulfill({ json: { active: null, companions: [] } }));
    await route.fallback();
  });
  await enter(page);
  await expect.poll(async () => (await scene.control()).opened).toBe(opened + 1);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect(page).toHaveURL(/\/explore$/);
});

test('a legacy save with no matching scene still opens the apartment', async ({ page, backend }) => {
  Object.assign(backend.player('player-a').save, { worldId: 'sky', currentAreaId: 'retired-area' });
  await page.route('**/worlds/*/metadata*', (route) => route.abort());
  await explore(page);
  await expect(page.locator('#app-viewport-root canvas')).toHaveCount(0);
  await expect(page.getByTestId(WORLDS)).toBeVisible();
});

test('replaces the scene on an account switch and keeps anchors per player', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  await ueFrame(page).locator('body').evaluate(() => (window as unknown as { send: (message: unknown) => void }).send({ type: 'anify.scene.anchor', anchorId: 'balcony' }));
  const { opened } = await scene.control();
  const anchor = async () => ((await received(page))[0] as { anchorId: string | null } | undefined)?.anchorId;
  await navigate(page, '/settings');
  await expect(page.locator('iframe')).toHaveCount(0);
  await navigate(page, '/explore');
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  expect(await anchor()).toBe('balcony');

  await page.evaluate(() => (window as unknown as { __switchUser: (id: string) => void }).__switchUser('player-b'));
  await expect.poll(async () => (await scene.control()).opened).toBe(opened + 2);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  expect(await anchor()).toBe(null);
  await expect.poll(async () => (await scene.control()).alive).toBe(1);
});

test('leaves nothing behind after twelve entries, including exits while loading', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  await page.evaluate(() => { (window as { sameDocument?: boolean }).sameDocument = true; });
  const { opened } = await scene.control();
  for (let round = 0; round < 12; round += 1) {
    await navigate(page, '/settings');
    await expect(page.locator('iframe')).toHaveCount(0);
    await scene.control({ behavior: round % 3 === 0 ? 'loading' : 'normal' });
    await navigate(page, '/explore');
    await expect(ue(page)).toHaveAttribute('data-state', round % 3 === 0 ? 'loading' : 'playable');
    await expect(page.locator('iframe')).toHaveCount(1);
    // The frame is there before it asks for its page, and leaving that early would load nothing.
    await expect.poll(async () => (await scene.control()).opened).toBe(opened + round + 1);
  }
  await navigate(page, '/settings');
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  expect((await scene.control()).opened).toBe(opened + 12);
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
});

test('offers a retry after a lost GPU and returns home when asked', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  const lose = () => ueFrame(page).locator('body').evaluate(() => (window as unknown as { send: (message: unknown) => void }).send({ type: 'anify.scene.failed', code: 'gpu-lost' }));
  await lose();
  const card = page.getByTestId('explore-ue-failed');
  await expect(card).toHaveAttribute('data-code', 'gpu-lost');
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  await card.getByRole('button', { name: 'Try again' }).click();
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await lose();
  await card.getByRole('button', { name: 'Return home' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test('explains unsupported devices without loading another renderer', async ({ page, backend, scene }) => {
  void backend;
  await scene.control({ behavior: 'unsupported' });
  await page.goto('/explore');
  await expect(page.locator('#app-viewport-root canvas')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByTestId('explore-ue-failed')).toContainText('WebGPU');
});

test('runs a game page with the Studio headers inside the isolated page without isolating the game', async ({ page, backend }) => {
  void backend;
  await explore(page);
  await ueFrame(page).getByRole('button', { name: '无包测试页' }).click();
  await expect(ueFrame(page).locator('#log')).toHaveText(/pause$/);
  await page.getByRole('alertdialog').getByRole('button').first().click();
  const game = page.frameLocator('[data-testid="game-host"] iframe');
  await expect(game.locator('#asset')).toHaveText('loaded');
  await expect(game.locator('#isolated')).toHaveText('false');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
});

// Every size is there from the start: when it changed before the page opened, full Chromium sometimes sent no click into the game at all.
for (const viewport of [{ width: 1280, height: 720 }, { width: 852, height: 393 }, { width: 393, height: 852 }]) test.describe(`${viewport.width}x${viewport.height}`, () => {
  test.use({ viewport });
  test('gives a game the whole area below the host bar', async ({ page, backend }, testInfo) => {
    void backend;
    await explore(page);
    await page.getByTestId(`explore-point-${GAME}`).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    const game = page.frameLocator('[data-testid="game-host"] iframe');
    // The game runs before the host takes away its loading screen, which would take the clicks below.
    await expect(page.getByTestId('game-host').getByRole('status')).toHaveCount(0);

    const frame = page.locator('[data-testid="game-host"] iframe');
    const box = (await frame.boundingBox())!;
    const exit = page.getByTestId('game-host').getByRole('button').first();
    const exitBox = (await exit.boundingBox())!;
    expect([box.x, box.width, Math.round(box.y + box.height)]).toEqual([0, viewport.width, viewport.height]);
    expect(exitBox.y + exitBox.height).toBeLessThanOrEqual(box.y);
    expect(await frame.evaluate((element) => {
      const { position, display, borderTopWidth } = getComputedStyle(element);
      return { position, display, borderTopWidth };
    })).toEqual({ position: 'absolute', display: 'block', borderTopWidth: '0px' });

    const scroll = async () => [
      await page.evaluate(() => [scrollX, scrollY, document.documentElement.scrollHeight - innerHeight]),
      await game.locator('body').evaluate(() => [scrollX, scrollY, document.documentElement.scrollWidth - innerWidth]),
    ];
    const before = await scroll();
    // Real pointer coordinates, so anything covering the frame or the tile would take the click.
    for (const name of ['1', '出牌', '14', '出牌']) {
      const tile = (await game.getByRole('button', { name, exact: true }).boundingBox())!;
      const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
      expect(await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName, [x, y])).toBe('IFRAME');
      await page.mouse.click(x, y);
    }
    await expect(game.locator('#played')).toHaveText('1 14');
    expect(await scroll()).toEqual(before);
    expect(before).toEqual([[0, 0, 0], [0, 0, 0]]);
    await page.screenshot({ path: testInfo.outputPath('game.png') });
    await writeFile(testInfo.outputPath('geometry.json'), JSON.stringify({
      viewport, frame: box, exit: exitBox, scrollBefore: before, scrollAfter: await scroll(),
      headers: (await page.request.get('/explore')).headers(),
    }, null, 2));
    await page.mouse.click(exitBox.x + exitBox.width / 2, exitBox.y + exitBox.height / 2);
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(page.getByTestId('game-host')).toHaveCount(0);
    await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  });
});

// The last size is a phone held sideways with the browser's own bars on screen.
for (const viewport of [{ width: 1280, height: 720 }, { width: 852, height: 393 }, { width: 393, height: 852 }, { width: 852, height: 306 }]) test.describe(`${viewport.width}x${viewport.height}`, () => {
  test.use({ viewport });
  test('keeps every entry of the scene page reachable', async ({ page, backend }, testInfo) => {
    void backend;
    await explore(page);
    const entries = page.locator('[data-testid^="explore-point-"]');
    await expect(entries).toHaveCount(2);
    await page.screenshot({ path: testInfo.outputPath('entries.png') });
    for (const entry of await entries.all()) await entry.click({ trial: true });
    const boxes = await Promise.all([...await entries.all(), page.getByTestId('background-music-button')].map(async (entry) => (await entry.boundingBox())!));
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
  });
});

test('loads the login page as a separate document without isolation', async ({ page, backend, scene }) => {
  void backend;
  await explore(page);
  await navigate(page, '/login?recover=%22true%22');
  await page.waitForFunction(() => !crossOriginIsolated);
  await expect(page).toHaveURL(/\/login\?recover=%22true%22$/);
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  // The new document exists before the app in it listens to navigation.
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await navigate(page, '/explore');
  await page.waitForFunction(() => crossOriginIsolated);
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});
