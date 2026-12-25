import { expect, test, type Page } from '@playwright/test';

import { AdventureBackend } from './fixtures/adventureEntryMock';
import { EngineFixture } from './fixtures/engineFixture';

// Runs the real Web against the Engine of this repository. Codex Shell is simulated, and Engine's own fixture stands in for the media renderer.
test.use({
  serviceWorkers: 'block',
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] },
});

const A = 'fixture-user-a';
const B = 'fixture-user-b';
let engine: EngineFixture;
let backend: AdventureBackend;

test.beforeEach(async ({ context }) => {
  engine = await EngineFixture.start();
  backend = new AdventureBackend(engine);
  await backend.install(context, A);
});

test.afterEach(async ({ context }) => {
  backend?.assertIsolated();
  // The page keeps reading its save and media, and those requests still need the Engine.
  await context.unrouteAll({ behavior: 'wait' });
  await engine?.stop();
});

// The seeded reality has a running adventure, so its page opens first and the selector is reached from home.
async function openEntry(page: Page) {
  await page.getByTestId('host-open').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
}

async function createCompanion(page: Page, name: string) {
  await page.getByRole('textbox').nth(0).fill(name);
  await page.getByRole('textbox').nth(1).fill(`${name} is calm.`);
  await page.getByTestId('adventure-entry-create-submit').click();
  await expect(page.getByTestId('adventure-entry-create')).toHaveCount(0);
}

async function enterWorld(page: Page, world: string) {
  await page.getByTestId(`adventure-entry-world-${world}`).click();
  await page.getByTestId('adventure-entry-enter').click();
}

test('plays a companion adventure in its own save and returns to an unchanged reality', async ({ page, browser, baseURL }) => {
  await page.goto('/settings');
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-world-world-one')).toContainText('World world-one');
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'world-one');
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira are in Town.');
  const entered = (await engine.save(A)).game;
  expect(entered.worldId).toBe('world-one');
  expect(entered.adventure).toBeNull();

  await page.getByTestId('adventure-destination-wilds').click();
  await expect(page.getByText('Mira opens world-one.')).toBeVisible();
  const playing = (await engine.save(A)).game;
  expect(playing.adventure!.partyCharacterIds).toEqual([playing.companion!.id]);
  expect(backend.posts('/codex/v1/runs').map(({ body }) => body!.thread)).toEqual([{ id: playing.adventure!.gmThreadId }]);
  expect(backend.posts('/player/action').map(({ body }) => body!.active)).toEqual([
    { worldId: 'world-one', companionId: playing.companion!.id },
  ]);

  await page.goto('/adventure?world=world-two&area=origin');
  await expect(page).toHaveURL(/world=world-one/u);
  await expect(page.getByText('Mira opens world-one.')).toBeVisible();
  await expect(page.getByTestId('adventure-companion')).toContainText('Mira');

  // Another account sees none of it.
  const other = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await backend.install(other, B);
  const otherPage = await other.newPage();
  await otherPage.goto('/settings');
  await openEntry(otherPage);
  await expect(otherPage.getByTestId('adventure-entry-companions-empty')).toBeVisible();
  const foreign = await engine.request(B, 'POST', '/api/v1/player/adventure/enter', {
    worldId: 'world-one', companionId: playing.companion!.id, language: 'en',
  }, 'foreign-entry');
  expect(foreign).toEqual({ status: 404, json: { error: 'companion_not_found' } });
  expect(await engine.save(B)).toEqual(engine.original.B);
  await other.close();

  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page).toHaveURL(/world=anthromyth/u);
  await expect(page.getByTestId('adventure-companion')).toHaveCount(0);
  expect(await engine.save(A)).toEqual(engine.original.A);
});

test('starts Campaign 0 on its reserved thread and refuses writes for a slot another device switched away from', async ({ page }) => {
  await page.goto('/settings');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'world-two');
  await expect(page.getByText('Mira opens world-two.')).toBeVisible();
  // The turn has to settle first, because its own read of the save would already notice the other device.
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  const { companion, adventure } = (await engine.save(A)).game;
  expect(backend.posts('/codex/v1/runs').map(({ body }) => body!.thread)).toEqual([{ id: adventure!.gmThreadId }]);

  const companionId = companion!.id;
  const act = (action: string, worldId: string, attempt = '') => engine.request(A, 'POST', `/api/v1/player/adventure/${action}`, {
    worldId, companionId, language: 'en',
  }, `other-device-${action}-${worldId}${attempt}`);
  expect((await act('leave', 'world-two')).status).toBe(200);
  expect((await act('enter', 'world-one')).status).toBe(200);

  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  await expect(page.getByTestId('adventure-entry-active')).toContainText('World world-one');
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira are in Town.');
  expect(backend.posts('/player/adventure/leave')).toEqual([]);
  expect((await engine.save(A)).game.worldId).toBe('world-one');

  // The page shows world-one; another device returns to reality before the player picks an area.
  expect((await act('leave', 'world-one')).status).toBe(200);
  await page.getByTestId('adventure-destination-wilds').click();
  await expect(page).toHaveURL(/world=anthromyth/u);
  const notice = page.getByTestId('adventure-refusal-notice');
  await expect(notice).toContainText('It was switched on another page or device.');
  expect(backend.posts('/player/action')).toHaveLength(1);
  expect(await engine.save(A)).toEqual(engine.original.A);

  // The selector still offers entry while another device enters first, so Engine refuses with 409.
  await page.evaluate(() => window.history.pushState({}, '', '/settings'));
  await openEntry(page);
  await page.getByTestId('adventure-entry-world-world-two').click();
  await page.getByTestId(`adventure-entry-companion-${companionId}`).click();
  expect((await act('enter', 'world-one', '-again')).status).toBe(200);
  const entries = backend.posts('/player/adventure/enter').length;
  const reads = backend.requests.length;
  await page.getByTestId('adventure-entry-enter').click();
  await expect(notice).toContainText('Leave the current world before entering another one.');
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  expect(backend.posts('/player/adventure/enter')).toHaveLength(entries + 1);
  expect(backend.requests.slice(reads).filter(({ method }) => method === 'GET').map(({ path }) => path))
    .toEqual(expect.arrayContaining(['/player/save', '/player/companions']));
  expect((await engine.save(A)).game).toMatchObject({ worldId: 'world-one', companion: { id: companionId } });
});

test('an icon of the world reaches the backpack as a picture, also when the GM copies it to an item of its own', async ({ page }) => {
  const { adventure, resumeCheckpoint, worldId } = (await engine.save(A)).game;
  const world = (await engine.request(A, 'GET', `/api/v1/worlds/${worldId}/metadata`, null)).json as { items: { id: string; icon: string }[] };
  const { icon } = world.items.find(({ id }) => id === 'potion')!;
  expect(icon).toMatch(/^\/r2\//u);
  const operation_id = 'icon-turn';
  await engine.tool(A, 'roll_check', { operation_id, adventure_session_id: adventure!.sessionId, revision: resumeCheckpoint.revision,
    action: 'Search', ability: 'INT', dc: 10, stakes: 'None.' }, adventure!.gmThreadId!);
  await engine.tool(A, 'anify_apply_gm_resolution', { operation_id, resolution: { type: 'adventure', narrative: 'Found.', choices: ['One', 'Two', 'Three'],
    items: [{ itemId: 'potion', quantity: 1 }, { itemId: 'old-flask', quantity: 1, name: 'Old Flask', icon }] } }, adventure!.gmThreadId!);

  for (const [tab, name] of [['consumable', 'Potion'], ['other', 'Old Flask']]) {
    await page.goto(`/me?cat=inventory&tab=${tab}`);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await expect(page.locator(`img[src="${icon}"]`)).toHaveCount(1);
    await expect(page.getByText(icon)).toHaveCount(0);
  }
});

test('a closed or moved world keeps the save, explains the conflict and lets the player return', async ({ page }) => {
  await page.goto('/settings');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'world-one');
  await expect(page.getByTestId('adventure-destination-wilds')).toBeVisible();
  const stored = (await engine.save(A)).game;

  await engine.republish('world-one', 'move');
  await page.getByTestId('adventure-destination-wilds').click();
  await expect(page.getByTestId('adventure-destination').getByRole('alert')).toContainText('Your save is unchanged.');
  expect((await engine.save(A)).game).toEqual(stored);

  expect(await engine.republish('world-one', 'close')).toEqual([]);
  await page.reload();
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page).toHaveURL(/world=anthromyth/u);
  expect(await engine.save(A)).toEqual(engine.original.A);

  await page.goto('/settings');
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-world-world-two')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-world-world-one')).toHaveCount(0);
  expect(await engine.request(A, 'POST', '/api/v1/player/adventure/enter', {
    worldId: 'world-one', companionId: stored.companion!.id, language: 'en',
  }, 'closed-entry')).toEqual({ status: 404, json: { error: 'world_not_available' } });
});

const BOOKMARKS = '/api/v1/player/media-bookmarks';
// Compared by parts, so a failing test never prints a signed link.
const listed = async (uid: string) => {
  const { active, items } = (await engine.request(uid, 'GET', BOOKMARKS, null)).json as { active: unknown; items: Array<{ taskId: string }> };
  return { active, taskIds: items.map(({ taskId }) => taskId) };
};
const openPage = (page: Page, path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);
const loaded = (page: Page, taskId: string) => page.getByTestId(`cg-${taskId}`).locator('img')
  .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0);

test('keeps real finished media per save and account through reloads, sessions and switches', async ({ page, browser, baseURL }) => {
  const real = await engine.completeMedia(A, 'image');
  await page.goto('/adventure');
  const toggle = page.getByTestId('adventure-media-bookmark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await listed(A)).toEqual({ active: null, taskIds: [real.taskId] });
  const write = backend.posts('/player/media-bookmarks')[0];
  expect(write.body).toEqual({ active: null, sourceSessionId: real.sourceSessionId, taskId: real.taskId, saved: true });
  // The write is followed by a read of the list, and a reload restores the state from the task ID.
  const order = backend.requests.filter(({ path }) => path === '/player/media-bookmarks').map(({ method }) => method);
  expect(order.slice(order.indexOf('POST'))).toEqual(['POST', 'GET']);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await openPage(page, '/memories');
  await expect(page.getByTestId(`memory-${real.taskId}`)).toContainText('A synthetic image.');
  await page.getByTestId(`memory-${real.taskId}`).getByRole('button', { name: 'A synthetic image.' }).click();
  await expect(page.getByTestId('memory-detail').locator('img')).toBeVisible();
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: 'Close' }).click();
  await openPage(page, '/cg');
  await expect.poll(() => loaded(page, real.taskId)).toBe(true);
  await page.getByTestId(`cg-${real.taskId}`).click();
  await expect(page.getByTestId('cg-lightbox').locator('img')).toBeVisible();
  // No link is stored in the browser.
  expect(await page.evaluate(async () => [
    /signature|\/asset\?/u.test(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])),
    (await caches.keys()).length,
  ])).toEqual([false, 0]);
  await page.getByTestId('cg-lightbox').getByRole('button', { name: 'Close' }).click();

  // A companion adventure starts with its own empty list.
  await openPage(page, '/settings');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'world-one');
  await expect(page.getByTestId('adventure-destination')).toBeVisible();
  await openPage(page, '/memories');
  await expect(page.getByTestId('memory-empty')).toBeVisible();
  await expect(page.getByTestId(`memory-${real.taskId}`)).toHaveCount(0);

  const older = await engine.completeMedia(A, 'image');
  await page.goto('/adventure');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await engine.endAdventure(A);
  const newer = await engine.completeMedia(A, 'video');
  expect(newer.sourceSessionId).not.toBe(older.sourceSessionId);
  await page.goto('/adventure');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await listed(A)).toEqual({ active: older.active, taskIds: [newer.taskId, older.taskId] });
  expect(backend.posts('/player/media-bookmarks').slice(-2).map(({ body }) => [body!.active, body!.sourceSessionId])).toEqual([
    [older.active, older.sourceSessionId], [older.active, newer.sourceSessionId],
  ]);
  await openPage(page, '/memories');
  await expect(page.getByTestId('memory-count')).toHaveText('Saved: 2');

  // The other account sees nothing and cannot use this task.
  const other = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await backend.install(other, B);
  const otherPage = await other.newPage();
  await otherPage.goto('/memories');
  await expect(otherPage.getByTestId('memory-empty')).toBeVisible();
  await other.close();
  expect(await engine.request(B, 'POST', BOOKMARKS, {
    active: null, sourceSessionId: real.sourceSessionId, taskId: real.taskId, saved: true,
  }, 'foreign-bookmark')).toEqual({ status: 404, json: { error: 'media_not_found' } });

  // Another device returns to reality: the stale album is refused, explained and replaced, and the write is not repeated.
  expect((await engine.request(A, 'POST', '/api/v1/player/adventure/leave', { ...older.active! }, 'other-device-leave')).status).toBe(200);
  page.on('dialog', (dialog) => void dialog.accept());
  const writes = backend.posts('/player/media-bookmarks').length;
  await page.getByTestId(`memory-${older.taskId}`).getByTestId('memory-delete').click();
  await expect(page.getByTestId('adventure-refusal-notice')).toContainText('It was switched on another page or device.');
  await expect(page.getByTestId(`memory-${real.taskId}`)).toBeVisible();
  await expect(page.getByTestId(`memory-${older.taskId}`)).toHaveCount(0);
  expect(backend.posts('/player/media-bookmarks')).toHaveLength(writes + 1);
  expect(await listed(A)).toEqual({ active: null, taskIds: [real.taskId] });

  // Back in the same save, media from its finished session is still there and can be removed.
  await engine.request(A, 'POST', '/api/v1/player/adventure/enter', { ...older.active!, language: 'en' }, 'other-device-enter');
  await page.reload();
  await page.getByTestId(`memory-${older.taskId}`).getByTestId('memory-delete').click();
  await expect(page.getByTestId(`memory-${older.taskId}`)).toHaveCount(0);
  await expect(page.getByTestId(`memory-${newer.taskId}`)).toBeVisible();
  expect(await listed(A)).toEqual({ active: older.active, taskIds: [newer.taskId] });

  // Switching accounts in place shows the next account's list at once.
  await page.evaluate((uid) => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser(uid), B);
  await expect(page.getByTestId(`memory-${newer.taskId}`)).toHaveCount(0);
  await expect(page.getByTestId('memory-empty')).toBeVisible();
});

test('the adventure page of one account shows nothing of another after a switch', async ({ page }) => {
  await engine.completeMedia(A, 'image');
  await engine.completeMedia(A, 'video');
  await page.goto('/adventure');
  await page.getByRole('button', { name: 'Set image as chat background' }).click();
  const shown = () => page.evaluate((uid) => [...document.querySelectorAll('img, video, [style*="background-image"]')]
    .filter((element) => element.outerHTML.includes(`uid=${uid}`)).length, A);
  await expect.poll(shown).toBeGreaterThan(0);
  await page.evaluate((uid) => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser(uid), B);
  await expect.poll(shown).toBe(0);
});

test('a video of the adventure loads and plays only while its card is near the screen', async ({ page }) => {
  for (const kind of ['image', 'image', 'image', 'image', 'video'] as const) await engine.completeMedia(A, kind);
  const requests: string[] = [];
  page.on('request', (request) => { if (request.resourceType() === 'media' && request.url().includes('/asset?')) requests.push(request.url()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/adventure');
  const images = page.getByRole('button', { name: 'Set image as chat background' });
  const card = page.getByRole('button', { name: 'Set video as chat background' });
  await expect(images).toHaveCount(4);
  await images.first().scrollIntoViewIfNeeded();
  await expect.poll(() => images.first().locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const size = (button: typeof card) => button.evaluate((element: HTMLElement) => [element.offsetWidth, element.offsetHeight]);
  const before = await size(card);
  expect(before).toEqual(await size(images.first()));
  expect(requests).toEqual([]);

  const paused = () => card.locator('video').evaluate((video: HTMLVideoElement) => video.paused || video.currentTime === 0);
  await card.scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);
  expect(requests.length).toBeGreaterThan(0);
  expect(await size(card)).toEqual(before);
  await images.first().scrollIntoViewIfNeeded();
  await expect.poll(() => card.locator('video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
});

test('a save whose answer was lost is retried with its key, but saving again after reading the list is a new request', async ({ page }) => {
  await page.clock.install();
  const media = await engine.completeMedia(A, 'image');
  const toggle = page.getByTestId('adventure-media-bookmark');
  const notice = page.getByTestId('adventure-refusal-notice');
  const writes = () => backend.posts('/player/media-bookmarks').map(({ key, body }) => [key, body!.saved]);
  const bookmark = (saved: boolean, key: string) => engine.request(A, 'POST', BOOKMARKS, {
    active: null, sourceSessionId: media.sourceSessionId, taskId: media.taskId, saved,
  }, key);
  // Engine commits, but the answer never reaches the page.
  const loseAnswer = () => backend.faults.set('POST /player/media-bookmarks', async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  const failRead = () => backend.faults.set('GET /player/media-bookmarks', (route) => route.fulfill({ status: 500, json: { error: 'list_failed' } }));
  const readAgain = async () => {
    const read = page.waitForResponse((response) => response.url().endsWith(BOOKMARKS) && response.request().method() === 'GET');
    await openPage(page, '/memories');
    await (await read).finished();
    await openPage(page, '/adventure');
  };
  await page.goto('/adventure');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  // The list read after the failure shows the real state, which settles what happened to the first request.
  loseAnswer();
  await toggle.click();
  await expect(page.getByText('Request failed')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect((await bookmark(false, 'other-device-remove')).status).toBe(200);
  // The page repeats no read within two seconds.
  await page.clock.fastForward(2100);
  await readAgain();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect.poll(() => writes().length).toBe(2);
  await expect(toggle).toBeEnabled();
  expect(await listed(A)).toEqual({ active: null, taskIds: [media.taskId] });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(writes()[1][0]).not.toBe(writes()[0][0]);
  await expect(notice).toHaveCount(0);

  // While no list could be read, the outcome stays unknown and the same removal keeps its key.
  loseAnswer();
  failRead();
  await toggle.click();
  await expect.poll(() => writes().length).toBe(3);
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  // Meanwhile another device saves it again, so Engine's replayed answer no longer describes the list.
  expect((await bookmark(true, 'other-device-save')).status).toBe(200);
  await toggle.click();
  await expect.poll(() => writes().length).toBe(4);
  expect(writes()[3]).toEqual(writes()[2]);
  await expect(notice).toContainText('changed on another page or device');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await listed(A)).toEqual({ active: null, taskIds: [media.taskId] });

  // The player saw that, so asking again is a new request and takes effect.
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(notice).toHaveCount(0);
  expect(writes()).toHaveLength(5);
  expect(writes()[4][0]).not.toBe(writes()[3][0]);
  expect(await listed(A)).toEqual({ active: null, taskIds: [] });
});

test('a lost save keeps its key while another save writes and reads its own list', async ({ page }) => {
  const media = await engine.completeMedia(A, 'image');
  const created = await engine.request(A, 'POST', '/api/v1/player/companions', { name: 'Mira', description: 'Calm.' }, 'prepare-companion');
  const companionId = (created.json as { companion: { id: string } }).companion.id;
  const active = { worldId: 'world-one', companionId };
  expect((await engine.request(A, 'POST', '/api/v1/player/adventure/enter', { ...active, language: 'en' }, 'prepare-enter')).status).toBe(200);
  const other = await engine.completeMedia(A, 'image');
  expect((await engine.request(A, 'POST', '/api/v1/player/adventure/leave', active, 'prepare-leave')).status).toBe(200);

  const toggle = page.getByTestId('adventure-media-bookmark');
  await page.goto('/adventure');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  let unreadable = true;
  // Only the list of reality cannot be read, however often the page tries.
  const failRealityReads = () => backend.faults.set('GET /player/media-bookmarks', async (route, commit) => {
    if (unreadable) failRealityReads();
    if (unreadable && !(await engine.save(A)).game.companion) await route.fulfill({ status: 500, json: { error: 'list_failed' } });
    else await commit();
  });
  failRealityReads();
  backend.faults.set('POST /player/media-bookmarks', async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await toggle.click();
  await expect(page.getByText('Request failed')).toBeVisible();
  await expect(toggle).toBeEnabled();
  expect(await listed(A)).toEqual({ active: null, taskIds: [media.taskId] });
  expect((await engine.request(A, 'POST', BOOKMARKS, {
    active: null, sourceSessionId: media.sourceSessionId, taskId: media.taskId, saved: false,
  }, 'other-device-remove')).status).toBe(200);

  await openPage(page, '/settings');
  await openEntry(page);
  await page.getByTestId(`adventure-entry-companion-${companionId}`).click();
  await enterWorld(page, 'world-one');
  await expect(page).toHaveURL(/world=world-one/u);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await listed(A)).toEqual({ active, taskIds: [other.taskId] });

  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page).toHaveURL(/world=anthromyth/u);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeEnabled();
  unreadable = false;
  await toggle.click();
  await expect.poll(() => backend.posts('/player/media-bookmarks').length).toBe(3);
  const [lost, , retry] = backend.posts('/player/media-bookmarks');
  expect([retry.key, retry.body]).toEqual([lost.key, lost.body]);
  // Engine replays the first answer, so the removal on the other device stands and the player learns why.
  await expect(page.getByTestId('adventure-refusal-notice')).toContainText('changed on another page or device');
  expect(await listed(A)).toEqual({ active: null, taskIds: [] });
});

const MEDIA = '/api/v1/adventure-media';
for (const [kind, talkMs, reload] of [
  ['image', 0, false], ['video', 0, true], ['video', 6000, false],
] as const) {
  test(`a long ${kind} render appears by itself when its conversation ends ${talkMs ? 'six seconds' : 'right'} after the task was made${reload ? ', with a reload in between' : ''}`, { tag: '@waiting' }, async ({ page }) => {
    await engine.holdRenders(true);
    let makeTask!: () => void;
    backend.mediaGate = new Promise<void>((resolve) => { makeTask = resolve; });
    backend.mediaTalkMs = talkMs;
    // A list that answers after the conversation has ended was the case that stopped the page from asking again.
    const slowList = () => backend.faults.set('GET /adventure-media', async (_route, commit) => {
      slowList();
      await new Promise((resolve) => setTimeout(resolve, 400));
      await commit();
    });
    slowList();
    const button = page.getByTestId(kind === 'image' ? 'adventure-summary-button' : 'adventure-video-button');
    const pending = page.getByTestId(`adventure-media-pending-${kind}`);
    const lists = () => backend.requests.filter(({ path }) => path === '/adventure-media');
    await page.goto('/adventure');
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await expect(button).toBeEnabled();
    // With nothing to wait for, the page has stopped asking by now.
    await page.waitForTimeout(5000);
    await button.click();
    await expect.poll(() => backend.posts('/codex/v1/runs').length).toBe(1);
    if (reload) {
      await page.reload();
      await page.waitForTimeout(5000);
    }
    makeTask();
    await expect(pending).toBeVisible();
    // Longer than every check that follows the end of a conversation.
    await page.waitForTimeout(talkMs + 9000);
    await expect(pending).toBeVisible();
    await engine.holdRenders(false);
    const sessionId = lists()[0].query.get('adventure_session_id')!;
    await expect(page.getByRole('button', { name: `Set ${kind} as chat background` })).toBeVisible({ timeout: 25_000 });
    await expect(pending).toHaveCount(0);

    // A finished list is only read again to renew its links.
    const settled = lists().length;
    await page.waitForTimeout(6000);
    expect(lists()).toHaveLength(settled);
    const { tasks } = (await engine.request(A, 'GET', `${MEDIA}?adventure_session_id=${sessionId}&limit=100`, null)).json as { tasks: unknown[] };
    expect(tasks).toHaveLength(1);
    expect(backend.posts('/codex/v1/runs')).toHaveLength(1);
  });
}

test('renews links before they expire and lets the player remove media whose file is gone, on a small phone', async ({ page }, testInfo) => {
  const media = await engine.completeMedia(A, 'image');
  const other = await engine.completeMedia(A, 'video');
  for (const { sourceSessionId, taskId } of [media, other]) {
    expect((await engine.request(A, 'POST', BOOKMARKS, { active: null, sourceSessionId, taskId, saved: true }, `seed-${taskId}`)).status).toBe(200);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install();
  await page.goto('/cg');
  const image = page.getByTestId(`cg-${media.taskId}`).locator('img');
  await expect.poll(() => loaded(page, media.taskId)).toBe(true);
  const first = await image.getAttribute('src');
  const expires = (link: string | null) => Number(new URL(link!).searchParams.get('expires'));
  // The next refresh is scheduled only once this one is settled, so let it finish before moving the clock again.
  const refreshAfter = async (minutes: number) => {
    await page.clock.runFor(2500);
    const refreshed = page.waitForResponse((response) => response.url().endsWith('/player/media-bookmarks'));
    await page.clock.fastForward(minutes * 60 * 1000);
    await (await refreshed).finished();
  };

  // Opening another page reads the list again but keeps the link that is still valid.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await openPage(page, '/memories');
  await page.clock.runFor(2500);
  const reread = page.waitForResponse((response) => response.url().endsWith('/player/media-bookmarks'));
  await openPage(page, '/cg');
  await (await reread).finished();
  await expect.poll(() => loaded(page, media.taskId)).toBe(true);
  expect(await image.getAttribute('src') === first).toBe(true);

  // So does a refresh long before expiry.
  await refreshAfter(5);
  expect(await image.getAttribute('src') === first).toBe(true);
  // Half an hour in, the link has run out and the one of a later window replaces it.
  // Only the page's clock was moved and Engine signs by real time, so the later link is made up here.
  await page.route('**/player/media-bookmarks', async (route) => {
    const { json } = await engine.request(A, 'GET', BOOKMARKS, null);
    const later = JSON.stringify(json).replaceAll(`expires=${expires(first)}`, `expires=${expires(first) + 1800}`);
    await route.fulfill({ contentType: 'application/json', body: later });
  });
  await refreshAfter(25);
  await expect.poll(async () => expires(await image.getAttribute('src')) > expires(first)).toBe(true);
  await page.unroute('**/player/media-bookmarks');

  await engine.loseFile(media);
  for (const path of ['/cg', '/memories']) {
    await page.goto(path);
    await expect(page.getByTestId('memory-missing')).toHaveCount(1);
    await expect(page.locator('video')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await testInfo.attach(path.slice(1), { body: await page.screenshot(), contentType: 'image/png' });
  }
  page.on('dialog', (dialog) => void dialog.accept());
  const remove = page.getByTestId(`memory-${media.taskId}`).getByTestId('memory-delete');
  const box = (await remove.boundingBox())!;
  expect(box.width >= 44 && box.height >= 44).toBe(true);
  await remove.click();
  await expect(page.getByTestId('memory-missing')).toHaveCount(0);
  expect(await listed(A)).toEqual({ active: null, taskIds: [other.taskId] });
});
