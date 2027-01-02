import { devices, expect, test as base, type Page } from '@playwright/test';

import { chooseCharacter, enterWorld, openRoute, switchUser } from '../../e2e/fixtures/adventureEntry.ts';
import { AdventureBackend } from '../../e2e/fixtures/adventureEntryMock.ts';
import { storeLanguage } from '../../e2e/fixtures/page.ts';
import { e2eWorld } from '../../e2e/fixtures/world.ts';
import { expectLocatorInViewport, expectNoLocatorOverlap } from '../../e2e/mobile-layout-assertions.ts';

const GAME = `game:${'a'.repeat(32)}`;
const WORLDS = 'explore-point-adventure:worlds';

interface Scene {
  control: (patch?: { behavior: string }) => Promise<{ alive: number; opened: number }>;
}

const test = base.extend<{ backend: AdventureBackend; scene: Scene }>({
  backend: [async ({ context }, use, testInfo) => {
    const { sceneOrigin, gameOrigin } = testInfo.config.metadata as Record<string, string>;
    const backend = new AdventureBackend();
    await backend.install(context);
    // Later routes win: keep the real app document with its headers, and let the two synthetic origins answer.
    await context.route((url) => [sceneOrigin, gameOrigin].includes(url.origin), (route) => route.continue());
    await context.route((url) => url.hostname === '127.0.0.1' && !/\.\w+$|^\/(api|r2|@)/.test(url.pathname), (route) => (
      route.request().isNavigationRequest() ? route.continue() : route.fallback()
    ));
    await use(backend);
    backend.assertIsolated();
  }, { auto: true }],
  scene: [async ({ request }, use, testInfo) => {
    const url = `${(testInfo.config.metadata as Record<string, string>).sceneOrigin}/control`;
    const control: Scene['control'] = async (data) => (await request.post(url, { data, maxRetries: 1 })).json();
    await control({ behavior: 'normal' });
    await use({ control });
  }, { auto: true }],
});

const ue = (page: Page) => page.getByTestId('explore-ue');
const ueFrame = (page: Page) => page.frameLocator('[data-testid="explore-ue"] iframe');
const send = (page: Page, message: object) => ueFrame(page).locator('body').evaluate((_, value) => (window as unknown as { send: (message: unknown) => void }).send(value), message);
const received = (page: Page) => ueFrame(page).locator('body').evaluate(() => (window as unknown as { received: unknown[] }).received);

async function explore(page: Page, search = '') {
  await page.goto(`/explore${search}`);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect(ueFrame(page).getByRole('button', { name: 'Art adventure' })).toBeVisible();
}

test('isolates the page and gives the scene display points only', async ({ page, scene }) => {
  await explore(page);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(ueFrame(page).locator('#isolated')).toHaveText('true');
  const points = [{ pointId: GAME, kind: 'game', title: 'Test game' }, { pointId: 'adventure:worlds', kind: 'adventure', title: 'Art adventure' }, { pointId: 'room:new', kind: 'room', title: 'Build a room of your own' }];
  // The list comes with the start message, or right after it when the scene was faster.
  const start = { type: 'anify.scene.start', v: 1, points, anchorId: null };
  const after = [{ type: 'anify.scene.insets', v: 1, top: 0 }, { type: 'anify.scene.language', v: 1, language: 'en' },
    { type: 'anify.scene.settings', v: 1, settings: { yaw: 1, pitch: 1, fov: 78, invertX: false, invertY: false, walk: false, quality: 0, fps: 120, vsync: true } }];
  expect([[start, ...after], [{ ...start, points: [] }, ...after, { type: 'anify.scene.points', v: 1, points }]]).toContainEqual(await received(page));
  const frame = page.locator('iframe');
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
  await expect(frame).toHaveAttribute('allow', 'cross-origin-isolated; autoplay; gamepad');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect.poll(async () => (await scene.control()).alive).toBe(1);
});

test('pauses the same scene while the selector or a game panel is open and resumes it on cancel', async ({ page, scene }) => {
  await explore(page);
  const { opened } = await scene.control();
  await ueFrame(page).getByRole('button', { name: 'Art adventure' }).click();
  await expect(page.getByTestId('adventure-entry')).toBeVisible();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
  await expect(ueFrame(page).locator('#log')).toHaveText(/^start insets language settings( points)? pause$/);
  await page.getByRole('button', { name: /^(Close|关闭)$/ }).click();
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  await expect(ueFrame(page).locator('#log')).toHaveText(/^start insets language settings( points)? pause resume points$/);
  expect(await scene.control()).toEqual({ alive: 1, opened });
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
});

async function enter(page: Page) {
  await page.getByTestId(WORLDS).click();
  await chooseCharacter(page, 'mira');
  await enterWorld(page, 'sky');
}

async function enterSky(page: Page) {
  await enter(page);
  await expect(page).toHaveURL(/\/adventure/);
}

test('the map has the places of the world of the save when the apartment is the first page', async ({ page }) => {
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

const roomOf = (id: string, zh: string, en: string) => ({
  schemaVersion: 1, id, name: { zh, en }, description: { zh, en }, author: 'Test', spawn: { position: [0, 0, 1], yaw: 0 },
  model: `/r2/modules/rooms/${id}.glb`, preview: `/r2/modules/rooms/${id}.jpg`,
});
/** The rooms that arrived in the scene, each with the first byte of its model. */
const rooms = async (page: Page) => ueFrame(page).locator('body').evaluate(() => (window as unknown as { received: { type: string; pointId: string; model: ArrayBuffer | null }[] }).received
  .filter(({ type }) => type === 'anify.scene.room').map(({ pointId, model }) => [pointId, model && new Uint8Array(model)[0]]));

test('opens a room inside the scene without a pause and leads back to the painting', async ({ page }) => {
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('attic', '阁楼', 'Attic'), roomOf('pink', '粉色房间', 'Pink room')] } }));
  const waiting: Record<string, (answer: { status: number; body?: Buffer }) => void> = {};
  await page.route('**/r2/modules/rooms/*.glb', async (route) => {
    const id = /(\w+)\.glb$/.exec(route.request().url())![1];
    const answer = await new Promise<{ status: number; body?: Buffer }>((resolve) => { waiting[id] = resolve; });
    delete waiting[id];
    // The page has given up on a request that a newer one replaced.
    await route.fulfill(answer).catch(() => undefined);
  });
  await explore(page);
  const scene = ueFrame(page);
  const press = (name: string) => scene.getByRole('button', { name }).click();
  const requested = (id: string) => expect.poll(() => id in waiting).toBe(true);

  await press('Pink room');
  await expect(scene.getByRole('status')).toHaveText('正在打开…');
  await requested('pink');
  await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  waiting.pink({ status: 500 });
  await expect(scene.getByRole('status')).toHaveText('门打不开，请再试一次');
  expect(await rooms(page)).toEqual([['room:pink', null]]);

  // Only the last choice arrives, also when the first one is answered later.
  await press('Attic');
  await requested('attic');
  await press('Pink room');
  await requested('pink');
  waiting.pink({ status: 200, body: Buffer.from([7]) });
  await expect(scene.getByRole('status')).toHaveText('在房间里');
  waiting.attic({ status: 200, body: Buffer.from([9]) });
  await press('回公寓');
  // A room still on its way does not follow the player to another place.
  await press('Attic');
  await requested('attic');
  await press('Art adventure');
  await expect(page.getByTestId('adventure-entry')).toBeVisible();
  waiting.attic({ status: 200, body: Buffer.from([9]) });
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
  expect(await rooms(page)).toEqual([['room:pink', null], ['room:pink', 7]]);
});

for (const [language, title] of [['en', 'Build a room of your own'], ['zh', '做一间自己的房间']] as const) test(`the last entry at the door leads to the page for creating in ${language}, without a room for the scene to wait for`, async ({ page, backend }) => {
  backend.player('player-a').save.language = language;
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('pink', '粉色房间', 'Pink room')] } }));
  await page.route('**/api/studio/drafts', (route) => route.fulfill({ json: { drafts: [] } }));
  await page.goto('/explore');
  const scene = ueFrame(page);
  await expect(scene.locator('#points button').last()).toHaveText(title);
  await expect(scene.locator('#points button')).toHaveCount(4);
  // The language of the save can come after the start.
  expect((await received(page) as { language?: string }[]).findLast((message) => message.language)?.language).toBe(language);
  await scene.getByRole('button', { name: title }).click();
  await expect(page).toHaveURL(/\/create\/scene$/);
  await expect(page.getByRole('heading', { name: language === 'en' ? 'Create a scene' : '创作场景' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the door lists every one of a hundred rooms and opens the last', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const names = Array.from({ length: 100 }, (_, index) => `Room ${index + 1}`);
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: names.map((name, index) => roomOf(`room-${index + 1}`, `房间 ${index + 1}`, name)) } }));
  await page.route('**/r2/modules/rooms/room-100.glb', (route) => route.fulfill({ body: Buffer.from([7]) }));
  await explore(page);
  const scene = ueFrame(page);
  await expect(scene.getByRole('button', { name: /^Room \d+$/u })).toHaveText(names);
  await scene.getByRole('button', { name: 'Room 100', exact: true }).click();
  await expect(scene.getByRole('status')).toHaveText('在房间里');
  expect(await rooms(page)).toEqual([['room:room-100', 7]]);
});

const DRAFT = 'Ab-_'.repeat(8);

test('the link of a draft leads into its room once, by the door, where it is first beside the published room with the same ID', async ({ page }) => {
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('pink', '粉色房间', 'Pink room')] } }));
  await page.route('**/r2/modules/rooms/pink.glb', (route) => route.fulfill({ body: Buffer.from([7]) }));
  const draft = `https://studio.test/room/${DRAFT}`;
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`${draft}/room.json`, (route) => route.fulfill({ headers, json: { ...roomOf('pink', '粉色房间', 'Pink room'), model: `${draft}/room.glb`, preview: `${draft}/preview.jpg` } }));
  let answer = () => {};
  const loaded = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(`${draft}/room.glb`, async (route) => {
    await loaded;
    await route.fulfill({ headers, body: Buffer.from([9]) });
  });
  await explore(page, `?room=${DRAFT}`);
  const scene = ueFrame(page);
  expect((await received(page))[0]).toMatchObject({ type: 'anify.scene.start', anchorId: 'solace:rooms' });
  await expect(scene.getByRole('status')).toHaveText('正在打开…');
  await expect(scene.getByRole('button', { name: /Pink room/ })).toHaveText(['Draft: Pink room', 'Pink room']);
  answer();
  await expect(scene.getByRole('status')).toHaveText('在房间里');
  await scene.getByRole('button', { name: '回公寓' }).click();
  for (const name of ['Draft: Pink room', 'Pink room']) {
    await scene.getByRole('button', { name, exact: true }).click();
    await expect(scene.getByRole('status')).toHaveText('在房间里');
    await scene.getByRole('button', { name: '回公寓' }).click();
  }
  expect(await rooms(page)).toEqual([['room:draft:pink', 9], ['room:draft:pink', 9], ['room:pink', 7]]);
  // Back from Studio with the same draft, the last place in the apartment does not count.
  await send(page, { type: 'anify.scene.anchor', anchorId: 'balcony' });
  await openRoute(page, '/settings');
  await expect(page.locator('iframe')).toHaveCount(0);
  await openRoute(page, `/explore?room=${DRAFT}`);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  expect((await received(page))[0]).toMatchObject({ type: 'anify.scene.start', anchorId: 'solace:rooms' });
  await expect(scene.getByRole('status')).toHaveText('在房间里');
});

test('a draft whose model does not arrive leaves the player at the door, which can be tried again', async ({ page }) => {
  const draft = `https://studio.test/room/${DRAFT}`;
  const headers = { 'access-control-allow-origin': '*' };
  let status = 500;
  await page.route(`${draft}/room.json`, (route) => route.fulfill({ headers, json: { ...roomOf('pink', '粉色房间', 'Pink room'), model: `${draft}/room.glb` } }));
  await page.route(`${draft}/room.glb`, (route) => route.fulfill({ status, headers, body: Buffer.from([9]) }));
  await explore(page, `?room=${DRAFT}`);
  const scene = ueFrame(page);
  await expect(scene.getByRole('status')).toHaveText('门打不开，请再试一次');
  expect(await rooms(page)).toEqual([['room:draft:pink', null]]);
  status = 200;
  await scene.getByRole('button', { name: 'Draft: Pink room' }).click();
  await expect(scene.getByRole('status')).toHaveText('在房间里');
});

test('the apartment opens as usual for a draft that Studio does not have, and asks nothing for a wrong link', async ({ page }) => {
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('pink', '粉色房间', 'Pink room')] } }));
  const asked: string[] = [];
  await page.route('https://studio.test/**', (route) => { asked.push(new URL(route.request().url()).pathname); return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, json: { error: 'Not found' } }); });
  for (const room of [DRAFT, `${DRAFT}x`, '../'.repeat(11).slice(0, 32)]) {
    await explore(page, `?room=${encodeURIComponent(room)}`);
    await expect(ueFrame(page).getByRole('button', { name: /Pink room/ })).toHaveText(['Pink room']);
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(asked).toEqual([`/room/${DRAFT}/room.json`]);
});

for (const [name, leave] of [
  ['another account', (page: Page) => switchUser(page, 'player-b')],
  ['a return to the page', async (page: Page) => {
    await openRoute(page, '/settings');
    await expect(page.locator('iframe')).toHaveCount(0);
    await openRoute(page, '/explore');
  }],
] as const) test(`a room that was still on its way does not open for ${name}`, async ({ page, scene }) => {
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('pink', '粉色房间', 'Pink room')] } }));
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    void page.route('**/r2/modules/rooms/*.glb', async (route) => {
      const answered = new Promise<void>((done) => { answer = done; });
      resolve();
      await answered;
      await route.fulfill({ body: Buffer.from([7]) }).catch(() => undefined);
    });
  });
  await explore(page);
  const { opened } = await scene.control();
  await ueFrame(page).getByRole('button', { name: 'Pink room' }).click();
  await asked;
  await leave(page);
  await expect.poll(async () => (await scene.control()).opened).toBe(opened + 1);
  await expect(ueFrame(page).getByRole('button', { name: 'Pink room' })).toBeVisible();
  answer();
  // A later message shows that nothing is still on its way.
  await ueFrame(page).getByRole('button', { name: 'Art adventure' }).click();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
  await expect(ueFrame(page).locator('#log')).toHaveText(/pause$/);
  expect(await rooms(page)).toEqual([]);
});

test('unloads on entry without loading a second time, and lets the painting resume the active save', async ({ page, scene }) => {
  await explore(page);
  const { opened } = await scene.control();
  await enterSky(page);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect.poll(() => scene.control()).toEqual({ alive: 0, opened });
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

test('an entry that fails after its save arrived brings the scene back', async ({ page, scene, backend }) => {
  await explore(page);
  const { opened } = await scene.control();
  // Another device goes on to the next world at once, so the save that arrives does not fit.
  backend.faults.set('POST /player/adventure/enter', async (route, commit) => {
    await commit();
    backend.switchFromAnotherDevice('player-a', { worldId: 'sea', characterId: 'mira' });
    await route.fulfill({ json: { active: { worldId: 'sky', characterId: 'mira' } } });
  });
  await enter(page);
  await expect.poll(async () => (await scene.control()).opened).toBe(opened + 1);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect(page).toHaveURL(/\/explore$/);
});

test('replaces the scene on an account switch and keeps anchors per player', async ({ page, scene }) => {
  await explore(page);
  await send(page, { type: 'anify.scene.anchor', anchorId: 'balcony' });
  const { opened } = await scene.control();
  const anchor = async () => ((await received(page))[0] as { anchorId: string | null } | undefined)?.anchorId;
  await openRoute(page, '/settings');
  await expect(page.locator('iframe')).toHaveCount(0);
  await openRoute(page, '/explore');
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  expect(await anchor()).toBe('balcony');

  await switchUser(page, 'player-b');
  await expect.poll(async () => (await scene.control()).opened).toBe(opened + 2);
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  expect(await anchor()).toBe(null);
  await expect.poll(async () => (await scene.control()).alive).toBe(1);
});

test('leaves nothing behind after twelve entries, including exits while loading', async ({ page, scene }) => {
  await explore(page);
  await page.evaluate(() => { (window as { sameDocument?: boolean }).sameDocument = true; });
  const { opened } = await scene.control();
  for (let round = 0; round < 12; round += 1) {
    await openRoute(page, '/settings');
    await expect(page.locator('iframe')).toHaveCount(0);
    await scene.control({ behavior: round % 3 === 0 ? 'loading' : 'normal' });
    await openRoute(page, '/explore');
    await expect(ue(page)).toHaveAttribute('data-state', round % 3 === 0 ? 'loading' : 'playable');
    await expect(page.locator('iframe')).toHaveCount(1);
    // The frame is there before it asks for its page, and leaving that early would load nothing.
    await expect.poll(async () => (await scene.control()).opened).toBe(opened + round + 1);
  }
  await openRoute(page, '/settings');
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  expect((await scene.control()).opened).toBe(opened + 12);
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
});

test('offers a retry after a lost GPU and returns home when asked', async ({ page, scene }) => {
  await explore(page);
  const lose = () => send(page, { type: 'anify.scene.failed', code: 'gpu-lost' });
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

test('a scene that fails behind the painting leaves what the player is choosing, and the failure waits until it is closed', async ({ page }) => {
  await explore(page);
  const entry = page.getByTestId('adventure-entry');
  const close = page.getByRole('button', { name: 'Close', exact: true });
  // Closed without a failure, the painting gives the focus back to the button that opened it.
  await page.getByTestId(WORLDS).click();
  await expect(entry).toHaveAttribute('aria-busy', 'false');
  await close.click();
  await expect(entry).toHaveCount(0);
  await expect(page.getByTestId(WORLDS)).toBeFocused();

  await ueFrame(page).getByRole('button', { name: 'Art adventure' }).click();
  await chooseCharacter(page, 'mira');
  await expect(page.getByRole('radio', { name: 'Mira' })).toBeChecked();
  await send(page, { type: 'anify.scene.failed', code: 'gpu-lost' });
  const card = page.getByTestId('explore-ue-failed');
  await expect(card).toHaveAttribute('data-code', 'gpu-lost');
  // The player goes on with the keys, without a new click.
  await expect(page.getByRole('radio', { name: 'Mira' })).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Orin' })).toBeChecked();
  await close.click();
  await expect(entry).toHaveCount(0);
  await card.getByRole('button', { name: 'Try again' }).click();
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  await expect(entry).toHaveCount(0);
});

test('explains unsupported devices without loading another renderer', async ({ page, scene }) => {
  await scene.control({ behavior: 'unsupported' });
  await page.goto('/explore');
  await expect(page.getByTestId('explore-ue-failed')).toContainText('WebGPU');
  await expect(page.locator('#app-viewport-root canvas')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('runs a game page with the Studio headers inside the isolated page without isolating the game', async ({ page }) => {
  await explore(page);
  await ueFrame(page).getByRole('button', { name: 'Test game' }).click();
  await expect(ueFrame(page).locator('#log')).toHaveText(/pause$/);
  const game = page.frameLocator('[data-testid="game-host"] iframe');
  await expect(game.locator('#asset')).toHaveText('loaded');
  await expect(game.locator('#isolated')).toHaveText('false');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
});

// The tests of the build have a phone held upright. Every size is there from the start: when it changed before the page opened, full Chromium sometimes sent no click into the game at all.
for (const viewport of [{ width: 1280, height: 720 }, { width: 852, height: 393 }]) test.describe(`${viewport.width}x${viewport.height}`, () => {
  test.use({ viewport });
  test('gives a game the whole area below the host bar', async ({ page }) => {
    await explore(page);
    await page.getByTestId(`explore-point-${GAME}`).click();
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
    await page.mouse.click(exitBox.x + exitBox.width / 2, exitBox.y + exitBox.height / 2);
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(page.getByTestId('game-host')).toHaveCount(0);
    await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  });
});

test('keeps every entry of the scene page reachable', async ({ page }) => {
  await page.route('**/*.mp3', (route) => route.fulfill());
  await explore(page);
  const entries = page.locator('[data-testid^="explore-point-"]');
  await expect(entries).toHaveCount(2);
  // The last size is a phone held sideways with the browser's own bars on screen.
  for (const [width, height] of [[1280, 720], [852, 393], [393, 852], [852, 306]] as const) await test.step(`${width}x${height}`, async () => {
    await page.setViewportSize({ width, height });
    for (const entry of await entries.all()) await entry.click({ trial: true });
    const boxes = await Promise.all([...await entries.all(), page.getByTestId('background-music-button')].map(async (entry) => (await entry.boundingBox())!));
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
  });
});

for (const language of ['zh', 'en'] as const) test(`shows whole names in the list of a phone and keeps six games clear of the other buttons in ${language}`, async ({ page, backend }) => {
  const titles = [['3D 立直麻将', '3D Riichi Mahjong'], ['桌上的测试游戏', 'Test game at the table']];
  const games = Array.from({ length: 6 }, (_, index) => {
    const [zh, en] = titles[index % titles.length];
    return { pointId: `game:${String(index).repeat(32)}`, title: { zh, en }, entry: `/a-game/${'c'.repeat(64)}/index.html` };
  });
  await page.route('**/games.json', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { games } }));
  await page.route('**/*.mp3', (route) => route.fulfill());
  backend.player('player-a').save.language = language;
  await storeLanguage(page, language);
  await page.goto('/explore');
  await expect(ue(page)).toHaveAttribute('data-state', 'playable');
  const entries = page.locator('[data-testid^="explore-point-"]');
  await expect(entries).toHaveCount(7);
  const list = page.locator('nav').filter({ has: entries.first() });
  const diagnostics = page.getByRole('button', { name: /^(Scene diagnostics|场景诊断)$/ });
  await send(page, { type: 'anify.scene.device', device: 'touch' });
  for (const [width, height] of [[390, 844], [360, 640], [320, 568], [844, 390]] as const) await test.step(`${width}x${height}`, async () => {
    await page.setViewportSize({ width, height });
    await expectNoLocatorOverlap(list, diagnostics, 'list and diagnostics');
    await expectNoLocatorOverlap(list, page.getByTestId('background-music-button'), 'list and music button');
    await expectNoLocatorOverlap(list, page.getByTestId('game-top-nav-root').locator(':scope > div'), 'list and dock');
    for (const control of [page.getByTestId('touch-move'), ...await page.getByTestId('touch-look').getByRole('button').all()]) {
      await expectLocatorInViewport(control, 'touch control');
      await expectNoLocatorOverlap(list, control, 'list and touch control');
      await expectNoLocatorOverlap(page.getByTestId('background-music-button'), control, 'music button and touch control');
    }
    for (const entry of await entries.all()) {
      const text = entry.locator('span');
      expect(await text.evaluate((node) => node.scrollWidth <= node.clientWidth), 'no part of the name is cut').toBe(true);
      expect((await text.boundingBox())!.height, 'two lines at most').toBeLessThanOrEqual(40);
      await entry.click({ trial: true });
    }
    // The lowest 40 pixels fade out, and at the end of the list no entry is in them.
    expect(await list.evaluate((node) => {
      node.scrollTo(0, node.scrollHeight);
      const faded = getComputedStyle(node).maskImage.includes('linear-gradient');
      return faded && node.getBoundingClientRect().bottom - node.lastElementChild!.getBoundingClientRect().bottom;
    })).toBeGreaterThanOrEqual(39.5);
  });
});

test('the Dock of the apartment opens four panels over the scene, which take the buttons of the page away and give the focus back', async ({ page }) => {
  await explore(page);
  const list = page.locator('[data-testid^="explore-point-"]');
  const diagnostics = page.getByRole('button', { name: 'Scene diagnostics' });
  const shown = async (count: number) => {
    await expect(list).toHaveCount(count * 2);
    await expect(diagnostics).toHaveCount(count);
  };
  await shown(1);
  const dock = page.getByTestId('game-top-nav-root').getByRole('button');
  expect(await dock.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))).toEqual(['Me', 'Inventory', 'Home', 'Map', 'Settings']);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectLocatorInViewport(page.getByTestId('game-top-nav-root').locator(':scope > div'), `dock at ${width}px`);
  }
  for (const at of [0, 1, 3, 4]) {
    await dock.nth(at).click();
    const panel = page.locator('[data-panel]');
    await expect(panel).toBeVisible();
    // Dark enough to read on a bright scene.
    await expect(panel.locator('[data-ui-surface]').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.7)');
    await expect(ue(page)).toHaveAttribute('data-paused', 'true');
    await shown(0);
    await page.keyboard.press('Escape');
    await shown(1);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
  }
});

test('the settings of the scene reach it at once, stay on the device and lead back to the start', async ({ page }) => {
  await explore(page);
  const last = async (type: string) => (await received(page) as { type: string; settings?: object }[]).findLast((message) => message.type === `anify.scene.${type}`);
  await send(page, { type: 'anify.scene.menu' });
  const panel = page.getByTestId('game-overlay-panel');
  await expect(panel).toContainText('Keys');
  await panel.getByRole('slider', { name: 'Field of view' }).fill('90');
  await panel.getByRole('button', { name: 'Very high' }).click();
  await expect.poll(() => last('settings')).toMatchObject({ settings: { fov: 90, quality: 2 } });
  await send(page, { type: 'anify.scene.button', key: 'back' });
  await expect(ue(page)).toHaveAttribute('data-paused', 'false');
  await send(page, { type: 'anify.scene.menu' });
  await expect(panel).toBeVisible();
  // The gamepad goes through the panel too, whose first button is the cross.
  for (const key of ['next', 'next', 'press']) await send(page, { type: 'anify.scene.button', key });
  await expect(panel).toHaveCount(0);
  await expect.poll(() => last('reset')).toBeTruthy();
  await expect(ueFrame(page).locator('#log')).toHaveText(/resume points reset$/);

  await explore(page);
  expect(await last('settings')).toMatchObject({ settings: { fov: 90, quality: 2 } });
  await send(page, { type: 'anify.scene.device', device: 'touch' });
  await send(page, { type: 'anify.scene.menu' });
  await expect(panel).not.toContainText('Keys');
  await panel.getByRole('button', { name: 'Restore defaults' }).click();
  await expect.poll(() => last('settings')).toMatchObject({ settings: { fov: 78, quality: 0 } });
});

test('the chair leads to the games of the computer, which are back after a game until the player gets up', async ({ page }) => {
  await explore(page);
  const scene = ueFrame(page);
  await scene.getByRole('button', { name: 'Chair' }).click();
  const prompt = page.getByRole('button', { name: 'Sit down and play' });
  // Its key for the keys, and its middle at the place that the scene gave.
  await expect(prompt).toHaveText(/^F/);
  const { width, height } = page.viewportSize()!;
  const middle = async () => {
    const { x, y, width: w, height: h } = (await prompt.boundingBox())!;
    return [Math.round(x + w / 2), Math.round(y + h / 2)];
  };
  expect(await middle()).toEqual([width * 0.3, height * 0.45].map(Math.round));
  await send(page, { type: 'anify.scene.prompt', text: 'Sit down and play', x: 0.6, y: 0.5 });
  await expect.poll(middle).toEqual([width * 0.6, height * 0.5].map(Math.round));
  await prompt.click();
  const games = page.getByTestId('explore-games');
  await expect(games.getByRole('button')).toHaveText(['Test game']);
  await expect(page.getByTestId('game-top-nav-root')).toHaveCount(0);
  await expect(prompt).toHaveCount(0);
  await games.getByRole('button').click();
  await expect(page.getByTestId('game-host').getByRole('status')).toHaveCount(0);
  await expect(games).toHaveCount(0);
  await page.getByTestId('game-host').getByRole('button').first().click();
  await page.getByRole('alertdialog').getByRole('button').first().click();
  await expect(games).toBeVisible();
  await expect(ue(page)).toHaveAttribute('data-paused', 'true');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(scene.locator('#log')).toHaveText(/resume points stand$/);
  await expect(page.getByTestId('game-top-nav-root')).toBeVisible();
});

test('a door with several rooms shows them on the page, and the chosen one opens through the door', async ({ page }) => {
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [roomOf('attic', '阁楼', 'Attic'), roomOf('pink', '粉色房间', 'Pink room')] } }));
  await page.route('**/r2/modules/rooms/*.glb', (route) => route.fulfill({ body: Buffer.from([7]) }));
  await explore(page);
  await ueFrame(page).getByRole('button', { name: 'Door' }).click();
  const list = page.getByTestId('explore-rooms').getByRole('button');
  await expect(list).toHaveText(['Attic', 'Pink room', 'Build a room of your own']);
  await list.nth(1).click();
  await expect(ueFrame(page).getByRole('status')).toHaveText('在房间里');
  await send(page, { type: 'anify.scene.menu' });
  await page.getByRole('button', { name: 'Back to the apartment' }).click();
  await expect(ueFrame(page).getByRole('button', { name: 'Pink room' })).toBeVisible();
});

test('on a phone the stick walks, a round button holds and a drag anywhere else turns the camera under a stick of its own', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await explore(page);
  await expect(page.getByTestId('touch-look')).toHaveCount(0);
  await send(page, { type: 'anify.scene.device', device: 'touch' });
  const sent = async () => (await received(page) as { type: string; v: number }[]).filter(({ type }) => /\.(move|look|press)$/.test(type)).map(({ type, v: _, ...body }) => ({ [type.slice(12)]: body }));
  const stick = (await page.getByTestId('touch-move').boundingBox())!;
  await page.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
  await page.mouse.down();
  await page.mouse.move(stick.x + stick.width / 2, stick.y - 100);
  await page.mouse.up();
  const rest = { move: { x: 0, y: 0 } };
  await expect.poll(async () => (await sent()).slice(-2)).toEqual([{ move: { x: expect.closeTo(0, 1), y: expect.closeTo(1, 1) } }, rest]);

  const before = (await sent()).length;
  const jump = page.getByRole('button', { name: 'Jump' });
  await jump.hover();
  await page.mouse.down();
  await page.mouse.up();
  const look = page.getByTestId('touch-look-stick');
  await expect(look).toHaveCount(0);
  await page.mouse.move(200, 400);
  await page.mouse.down();
  await expect(look).toBeVisible();
  const { x, y, width, height } = (await look.boundingBox())!;
  expect([x + width / 2, y + height / 2]).toEqual([200, 400]);
  await page.mouse.move(240, 380);
  await page.mouse.up();
  await expect(look).toHaveCount(0);
  await expect.poll(async () => (await sent()).slice(before)).toEqual([{ press: { key: 'jump', down: true } }, { press: { key: 'jump', down: false } }, { look: { x: 10, y: 5 } }]);

  // A panel takes the controls away, also under a finger.
  await page.mouse.move(stick.x + 10, stick.y + 10);
  await page.mouse.down();
  await send(page, { type: 'anify.scene.seated' });
  await expect(page.getByTestId('touch-look')).toHaveCount(0);
  await page.mouse.up();
  expect((await sent()).at(-1)).toEqual(rest);
});

test('the shop is in the Dock of an adventure only in a town that has one, and the second press of a double tap buys nothing more', async ({ page, backend }) => {
  await explore(page);
  await enterSky(page);
  const shop = page.getByTestId('game-top-nav-root').getByRole('button', { name: 'Shop' });
  // Every world begins in its town.
  await expect(shop).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectLocatorInViewport(page.getByTestId('game-top-nav-root').locator(':scope > div'), `dock at ${width}px`);
    // The corners of 44px around the middle of every icon take the tap, and no neighbour does.
    for (const button of await page.getByTestId('game-top-nav-root').getByRole('button').all()) {
      expect(await button.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return [-21, 21].flatMap((dx) => [-21, 21].map((dy) => element.contains(document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy))));
      }), `${await button.getAttribute('aria-label')} at ${width}px`).toEqual([true, true, true, true]);
    }
  }
  await shop.click();
  const gold = Number(await page.getByTestId('shop-gold').textContent());
  const posts = backend.posts('/player/action').length;
  await page.getByTestId('shop-buy-healing-potion').dblclick({ delay: 120 });
  await expect(page.getByTestId('shop-gold')).toHaveText(String(gold - 10));
  expect(backend.posts('/player/action')).toHaveLength(posts + 1);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByTestId('adventure-destination-forest').click();
  await expect(shop).toHaveCount(0);
  await expect(page.getByTestId('game-top-nav-root').getByRole('button', { name: 'Inventory' })).toBeVisible();
});

test.describe('in Safari on an iPhone', () => {
  // The size inside the page of an app on the home screen, measured on a phone of 402x874.
  test.use({ userAgent: devices['iPhone 15'].userAgent, viewport: { width: 402, height: 812 }, hasTouch: true });

  test('the scene ends at the lower edge of the screen, where its sticks are, and the diagnostics button is below the Dock', async ({ page }) => {
    await explore(page);
    await expect(page.locator('html')).toHaveClass(/is-iphone-safari.*scroll-locked/u);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(62);
    const edges = () => page.locator('[data-testid="explore-ue"] iframe').evaluate((frame) => {
      const { top, bottom } = frame.getBoundingClientRect();
      return [top, bottom - innerHeight];
    });
    await expect.poll(edges).toEqual([-62, 0]);
    expect((await received(page) as { type: string; top?: number }[]).findLast(({ type }) => type === 'anify.scene.insets')?.top).toBe(62);
    const diagnostics = page.getByRole('button', { name: 'Scene diagnostics' });
    await expectNoLocatorOverlap(diagnostics, page.getByTestId('game-top-nav-root').locator(':scope > div'), 'diagnostics button and top dock');
    await diagnostics.tap();
    await expect(page.getByTestId('scene-status')).toBeInViewport({ ratio: 1 });
  });
});

test('loads the login page as a separate document without isolation', async ({ page, scene }) => {
  await explore(page);
  await openRoute(page, '/login?recover=%22true%22');
  await page.waitForFunction(() => !crossOriginIsolated);
  await expect(page).toHaveURL(/\/login\?recover=%22true%22$/);
  await expect.poll(async () => (await scene.control()).alive).toBe(0);
  // The new document exists before the app in it listens to navigation.
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await openRoute(page, '/explore');
  await page.waitForFunction(() => crossOriginIsolated);
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
});
