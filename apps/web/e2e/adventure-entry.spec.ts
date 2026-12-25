import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

import { AdventureBackend } from './fixtures/adventureEntryMock';

// Chromium itself resolves nothing but loopback, so even a request that skips routing cannot leave.
test.use({
  serviceWorkers: 'block',
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] },
});

const ENTER = '/player/adventure/enter';
const LEAVE = '/player/adventure/leave';
const COMPANIONS = '/player/companions';
const BOOKMARKS = '/player/media-bookmarks';

let backend: AdventureBackend;

test.beforeEach(async ({ context }) => {
  backend = new AdventureBackend();
  await backend.install(context);
});

test.afterEach(() => backend.assertIsolated());

async function openEntry(page: Page) {
  await page.getByTestId('host-open').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
}

async function createCompanion(page: Page, name: string, description = `${name} is calm.`) {
  const open = page.getByTestId('adventure-entry-create-open');
  if (await open.isVisible()) await open.click();
  await page.getByRole('textbox').nth(0).fill(name);
  await page.getByRole('textbox').nth(1).fill(description);
  await page.getByTestId('adventure-entry-create-submit').click();
  await expect(page.getByTestId('adventure-entry-create')).toHaveCount(0);
}

async function enterWorld(page: Page, world: string) {
  await page.getByTestId(`adventure-entry-world-${world}`).click();
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page).toHaveURL(/\/adventure/u);
}

/** A refusal reads the real state once. The page it opens reads the save again only when the last read is over two seconds old. */
function expectOneReload(requests: AdventureBackend['requests']) {
  const reads = requests.map(({ path }) => path).filter((path) => path === '/player/save' || path === COMPANIONS);
  expect(reads[0]).toBe(COMPANIONS);
  expect([1, 2]).toContain(reads.filter((path) => path === '/player/save').length);
}

/** The page still shows reality while Engine is in a world; the refusal of any other action makes the page read its real save. */
async function resynchronize(page: Page) {
  const buy = page.getByTestId('host-buy');
  const stale = (await buy.elementHandle())!;
  await buy.click();
  await expect(page.getByTestId('adventure-refusal-notice')).toContainText('It was switched on another page or device.');
  // The reason comes before the real save, which mounts the page again and would close a panel opened until then.
  await stale.waitForElementState('hidden');
}

async function startAdventure(page: Page, world: string) {
  await page.getByTestId('adventure-destination-forest').click();
  await expect(page).toHaveURL(new RegExp(`/adventure\\?.*world=${world}`, 'u'));
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
}

async function leaveFromAdventure(page: Page) {
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page).toHaveURL(/\/explore$/u);
}

test('creates a companion, enters once, recovers on reload, leaves and switches worlds without leaks', async ({ page }) => {
  const reality = JSON.stringify(backend.player('player-a').save);
  await page.goto('/explore');
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-companions-empty')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-enter')).toBeDisabled();
  await createCompanion(page, '  Mira  ', '  A patient cartographer.  ');
  expect(backend.posts(COMPANIONS).map(({ body }) => body)).toEqual([{ name: 'Mira', description: 'A patient cartographer.' }]);

  // Cancelling only closes the panel: nothing is written and the page stays.
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  await expect(page).toHaveURL(/\/explore$/u);
  expect(backend.posts(ENTER)).toEqual([]);
  await openEntry(page);
  await page.getByTestId('adventure-entry-companion-companion-1').click();

  const navigation = () => page.evaluate(() => [history.length, (window as { hostCloses?: number }).hostCloses]);
  const [entries, closes] = await navigation();
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').dblclick();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira are in Training Town.');
  expect(backend.posts('/codex/v1/runs')).toHaveLength(0);
  // Entering moves to the adventure once, and never calls back into the host that is gone.
  expect(await navigation()).toEqual([entries! + 1, closes]);
  await startAdventure(page, 'sky');
  const narrative = page.getByText(/^Mira answers in sky, session-\d+\.$/u);
  await expect(narrative).toBeVisible();
  const firstNarrative = await narrative.textContent();
  expect(backend.posts(ENTER).map(({ body }) => body)).toEqual([{ worldId: 'sky', companionId: 'companion-1', language: 'en' }]);

  // Only the private companion joins: no public NPC tab and no NPC plugin.
  await expect(page.getByTestId('adventure-companion')).toContainText('Mira');
  await expect(page.getByRole('button', { name: /Lynn|Lyra/u })).toHaveCount(0);
  const opening = backend.posts('/codex/v1/runs')[0].body!;
  expect(opening.plugins).toEqual(['anify-gm']);
  expect(opening.thread).toEqual({ id: expect.stringMatching(/^gm:reserved-/u) });
  const threads = backend.requests.filter(({ path }) => path === '/codex/v1/messages').map(({ query }) => query.get('threadId')!);
  expect(threads.filter((id) => !id.startsWith('gm:'))).toEqual([]);

  // A forged URL cannot move the player, and reloading resumes the same thread without a new run.
  await page.goto('/adventure?world=sea&area=training-grove');
  await expect(page).toHaveURL(/world=sky/u);
  await expect(narrative).toHaveText(firstNarrative!);
  await expect(page.getByTestId('adventure-companion')).toContainText('Mira');
  expect(backend.posts('/codex/v1/runs')).toHaveLength(1);

  await leaveFromAdventure(page);
  expect(JSON.stringify(backend.player('player-a').save)).toBe(reality);

  // The same world and companion resume their own thread instead of opening a second adventure.
  await openEntry(page);
  await page.getByTestId('adventure-entry-companion-companion-1').click();
  await enterWorld(page, 'sky');
  await expect(narrative).toHaveText(firstNarrative!);
  expect(backend.posts('/codex/v1/runs')).toHaveLength(1);
  await leaveFromAdventure(page);

  await openEntry(page);
  await createCompanion(page, 'Orin');
  await enterWorld(page, 'sea');
  await startAdventure(page, 'sea');
  await expect(page.getByText(/^Orin answers in sea, session-\d+\.$/u)).toBeVisible();
  await expect(page.getByTestId('adventure-companion')).toContainText('Orin');
  await expect(page.getByText(/Mira/u)).toHaveCount(0);
  expect(backend.posts('/codex/v1/runs')[1].body!.thread).not.toEqual(opening.thread);
  expect(new Set(backend.posts(ENTER).map(({ key }) => key)).size).toBe(3);
  expect(JSON.stringify(backend.player('player-a').reality)).toBe(reality);
});

test('a lost enter response is retried with the same key and never starts a second adventure', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  backend.faults.set(`POST ${ENTER}`, (route) => route.abort('connectionreset'));
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByRole('alert')).toContainText('Request failed');
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');

  // Engine commits this one, but the save cannot be read back.
  backend.faults.set('GET /player/save', (route) => route.fulfill({ status: 503, json: { error: 'save_read_failed' } }));
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByRole('alert')).toContainText('save_read_failed');
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: 'Close' }).click();
  await resynchronize(page);
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-active')).toContainText('Mira');
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('Mira');
  const enters = backend.posts(ENTER);
  expect(enters).toHaveLength(2);
  expect(enters[0].key).toBe(enters[1].key);

  backend.faults.set(`POST ${LEAVE}`, (route) => route.abort('connectionreset'));
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page.getByTestId('adventure-destination').getByRole('alert')).toBeVisible();
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page).toHaveURL(/\/explore$/u);
  const leaves = backend.posts(LEAVE);
  expect(leaves[0].key).toBe(leaves[1].key);
});

test('an adventure the GM ends returns to the one reality and keeps home usable', async ({ page }) => {
  const reality = JSON.stringify(backend.player('player-a').save);
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  await page.getByTestId('adventure-chat-input').getByRole('textbox').fill('End the adventure');
  await page.getByTestId('adventure-chat-input').getByRole('textbox').press('Enter');
  await page.getByTestId('adventure-leave-story').click();
  await expect(page).toHaveURL(/\/explore$/u);
  expect(JSON.stringify(backend.player('player-a').save)).toBe(reality);
  expect(backend.posts(LEAVE)).toHaveLength(1);
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-world-sky')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-active')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anify-active-character')!).state.activeCharacterId)).toBe('lyra');
});

test('a bookmark still being saved when the player leaves is cancelled and never reaches reality', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  backend.faults.set(`POST ${BOOKMARKS}`, async (_route, commit) => { await held; await commit(); });
  await page.getByRole('button', { name: /save/iu }).first().click();
  await expect.poll(() => backend.posts(BOOKMARKS).length).toBe(1);
  expect(backend.posts(BOOKMARKS)[0].body).toEqual({
    active: { worldId: 'sky', companionId: 'companion-1' }, saved: true,
    sourceSessionId: backend.player('player-a').save.adventure!.sessionId, taskId: expect.any(String),
  });
  const cancelled = page.waitForEvent('requestfailed', (request) => request.url().includes(BOOKMARKS));
  await leaveFromAdventure(page);
  await cancelled;
  release();
  await page.evaluate(() => window.history.pushState({}, '', '/cg'));
  await expect(page.getByTestId('memory-count')).toHaveText('Saved: 0');
  await expect(page.getByTestId('memory-empty')).toBeVisible();
  await expect(page.getByText(/Painting of/u)).toHaveCount(0);
  // Engine pins the save as well: the late request was made for an adventure that is no longer active.
  expect([...backend.player('player-a').bookmarks.values()].flat()).toEqual([]);
  await expect(page.getByTestId('adventure-refusal-notice')).toHaveCount(0);
});

test('a bookmark follows only the list Engine returns, and an unknown outcome is retried with its key', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  const toggle = page.getByTestId('adventure-media-bookmark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  // Engine commits, but the answer is lost: the page must not claim it worked.
  backend.faults.set(`POST ${BOOKMARKS}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  backend.faults.set(`GET ${BOOKMARKS}`, (route) => route.fulfill({ status: 500, json: { error: 'list_failed' } }));
  await toggle.click();
  await expect(page.getByText('Request failed')).toBeVisible();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const [first, second, ...more] = backend.posts(BOOKMARKS);
  expect(more).toEqual([]);
  expect([second.key, second.body]).toEqual([first.key, first.body]);

  // Removing it here is a new request with its own key.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(backend.posts(BOOKMARKS)[2]).toMatchObject({ body: { saved: false } });
  expect(backend.posts(BOOKMARKS)[2].key).not.toBe(first.key);

  for (const [error, status, text] of [
    ['media_not_ready', 409, 'no finished file yet'],
    ['media_not_found', 404, 'no longer exists'],
    ['media_unavailable', 503, 'not available right now'],
    ['adventure_session_changed', 409, 'This adventure has ended or changed.'],
  ] as const) {
    const count = backend.posts(BOOKMARKS).length;
    backend.faults.set(`POST ${BOOKMARKS}`, (route) => route.fulfill({ status, json: { error } }));
    await toggle.click();
    await expect(page.getByTestId('adventure-refusal-notice')).toContainText(text);
    await expect(toggle).toBeEnabled();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(backend.posts(BOOKMARKS)).toHaveLength(count + 1);
  }

  // A list that cannot be read is an error with a way to try again, never an empty album.
  backend.faults.set(`GET ${BOOKMARKS}`, (route) => route.fulfill({ status: 503, json: { error: 'media_unavailable' } }));
  await page.goto('/memories');
  await expect(page.getByRole('alert')).toContainText('not available right now');
  await expect(page.getByTestId('memory-empty')).toHaveCount(0);
  await page.getByTestId('memory-retry').click();
  await expect(page.getByTestId('memory-empty')).toBeVisible();
});

test('only a list read after a lost save, for the same save, turns the next click into a new request', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  const toggle = page.getByTestId('adventure-media-bookmark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const reads = () => backend.requests.filter(({ method, path }) => method === 'GET' && path === BOOKMARKS).length;
  const keys = () => backend.posts(BOOKMARKS).map(({ key }) => key);
  const failRead = () => backend.faults.set(`GET ${BOOKMARKS}`, (route) => route.fulfill({ status: 500, json: { error: 'list_failed' } }));
  const loseRequest = () => backend.faults.set(`POST ${BOOKMARKS}`, (route) => route.abort('connectionreset'));
  // A read that began before the save and answers only after it was lost.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let answered!: () => void;
  const stale = new Promise<void>((resolve) => { answered = resolve; });
  const before = reads();
  backend.faults.set(`GET ${BOOKMARKS}`, async (_route, commit) => {
    await commit();
    await held;
    answered();
  });
  await page.waitForTimeout(5100);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(reads).toBe(before + 1);
  loseRequest();
  failRead();
  // A double click is still one request.
  await toggle.dblclick();
  await expect.poll(reads).toBe(before + 2);
  expect(keys()).toHaveLength(1);
  const arrived = page.waitForResponse((response) => response.url().endsWith(BOOKMARKS) && response.status() === 200);
  release();
  await stale;
  await (await arrived).finished();
  await page.waitForTimeout(200);
  await expect(toggle).toBeEnabled();
  loseRequest();
  failRead();
  await toggle.click();
  await expect.poll(() => keys().length).toBe(2);
  expect(keys()[1]).toBe(keys()[0]);

  // Nothing was committed. Reading the list says so, and the next click is the player's new decision.
  await page.evaluate(() => window.history.pushState({}, '', '/memories'));
  await expect(page.getByTestId('memory-count')).toHaveText('Saved: 0');
  await page.waitForTimeout(2100);
  const settled = reads();
  await page.evaluate(() => window.history.pushState({}, '', '/adventure'));
  await expect.poll(reads).toBe(settled + 1);
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(keys()).toHaveLength(3);
  expect(keys()[2]).not.toBe(keys()[0]);
});

test('a lost save keeps its key while another save saves successfully, until its own list is read', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  const toggle = page.getByTestId('adventure-media-bookmark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const player = backend.player('player-a');
  const sky = JSON.stringify({ worldId: 'sky', companionId: 'companion-1' });
  let unreadable = true;
  // Only the list of this save cannot be read, however often the page tries.
  const failSkyReads = () => backend.faults.set(`GET ${BOOKMARKS}`, async (route, commit) => {
    if (unreadable) failSkyReads();
    if (unreadable && player.save.worldId === 'sky') await route.fulfill({ status: 500, json: { error: 'list_failed' } });
    else await commit();
  });
  const switchTo = async (world: string) => {
    await leaveFromAdventure(page);
    await openEntry(page);
    await page.getByTestId('adventure-entry-companion-companion-1').click();
    await enterWorld(page, world);
  };

  // Engine commits, but neither the answer nor the list reaches the page. Another device then removes the item.
  failSkyReads();
  backend.faults.set(`POST ${BOOKMARKS}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await toggle.click();
  await expect(page.getByText('Request failed')).toBeVisible();
  await expect(toggle).toBeEnabled();
  expect(player.bookmarks.get(sky)).toHaveLength(1);
  player.bookmarks.set(sky, []);

  await switchTo('sea');
  await startAdventure(page, 'sea');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await switchTo('sky');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeEnabled();
  // The page repeats a failed read by itself, and one that succeeds before the click would settle the lost save.
  backend.faults.set(`POST ${BOOKMARKS}`, async (_route, commit) => { unreadable = false; await commit(); });
  await toggle.dblclick();
  await expect.poll(() => backend.posts(BOOKMARKS).length).toBe(3);
  const [lost, elsewhere, retry] = backend.posts(BOOKMARKS);
  expect([retry.key, retry.body]).toEqual([lost.key, lost.body]);
  expect(elsewhere.key).not.toBe(lost.key);
  // The replay does not undo the other device, and the player learns why.
  await expect(page.getByTestId('adventure-refusal-notice')).toContainText('changed on another page or device');
  expect(player.bookmarks.get(sky)).toEqual([]);

  // The list has been read now, so the next click is a new request.
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(backend.posts(BOOKMARKS)).toHaveLength(4);
  expect(backend.posts(BOOKMARKS)[3].key).not.toBe(lost.key);
  expect(player.bookmarks.get(sky)).toHaveLength(1);
});

/** How much of the text inside `box` a person cannot see: covered by something else, or outside the window. */
const unseenText = (box: Locator) => box.evaluate((element) => {
  let samples = 0;
  let unseen = 0;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // Text cut off by its own ellipsis is not what this looks for.
    const shown = node.parentElement!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const line of range.getClientRects()) for (let x = line.left + 2; x < Math.min(line.right, shown.right); x += 6) {
      const y = line.top + line.height / 2;
      if (y > shown.bottom) continue;
      samples += 1;
      if (!element.contains(document.elementFromPoint(x, y))) unseen += 1;
    }
  }
  return { samples, unseen };
});

test('the reason for a refused save can be read and closed while the error of an earlier request is still open', async ({ page }, testInfo) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  const toggle = page.getByTestId('adventure-media-bookmark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  // The save is committed but its answer is lost, no list can be read, and another device removes the item meanwhile.
  let unreadable = true;
  const failReads = () => backend.faults.set(`GET ${BOOKMARKS}`, async (route, commit) => {
    if (!unreadable) return commit();
    failReads();
    await route.fulfill({ status: 500, json: { error: 'list_failed' } });
  });
  failReads();
  backend.faults.set(`POST ${BOOKMARKS}`, async (route, commit) => { await commit(); await route.fulfill({ status: 500, json: { error: 'answer_lost' } }); });
  await toggle.click();
  const error = page.getByTestId('global-request-error');
  await expect(error).toContainText('HTTP 500');
  await expect(toggle).toBeEnabled();
  backend.player('player-a').bookmarks.clear();
  unreadable = false;
  await toggle.click();
  const notice = page.getByTestId('adventure-refusal-notice');
  await expect(notice).toContainText('This image or video was changed on another page or device. You now see what is really saved.');

  const closeNotice = page.getByTestId('adventure-refusal-dismiss');
  const closeError = page.getByRole('button', { name: 'Dismiss request error' });
  for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(size);
    await page.screenshot({ path: testInfo.outputPath(`both-${size.width}.png`) });
    for (const box of [notice, error]) {
      const { samples, unseen } = await unseenText(box);
      expect(samples).toBeGreaterThan(40);
      expect.soft(unseen, `${size.width}x${size.height}`).toBe(0);
    }
    for (const button of [closeNotice, closeError]) {
      expect.soft(await button.click({ trial: true, timeout: 2000 }).then(() => true, () => false), `${size.width}x${size.height}`).toBe(true);
    }
  }
  // On the small window they cover the page until a wheel over any of it moves them away; nothing has to be closed first.
  const onTop = (button: Locator) => button.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  const choice = page.getByTestId('adventure-choice-0');
  const wheelOverChoice = async (by: number) => {
    const { x, y } = (await choice.boundingBox())!;
    await page.mouse.move(x + 20, y + 20);
    await page.mouse.wheel(0, by);
  };
  expect(await onTop(toggle)).toBe(false);
  await wheelOverChoice(1200);
  await expect.poll(() => onTop(choice)).toBe(true);
  // The list was made shorter by the smaller window, so it has its own way to go.
  await page.mouse.move(160, 250);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => onTop(toggle)).toBe(true);
  await wheelOverChoice(-1200);
  // Each closes only itself, and neither repeats the request.
  const writes = backend.posts(BOOKMARKS).length;
  await closeNotice.click();
  await expect(notice).toHaveCount(0);
  await expect(error).toBeVisible();
  await closeError.click();
  await expect(error).toHaveCount(0);
  expect(backend.posts(BOOKMARKS)).toHaveLength(writes);
});

test('entering again after leaving is a new request even when the answer to the first one was lost', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  backend.faults.set(`POST ${ENTER}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByRole('alert')).toContainText('Request failed');
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: 'Close' }).click();
  await resynchronize(page);
  await openEntry(page);
  await page.getByTestId('adventure-entry-continue').click();
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page).toHaveURL(/\/explore$/u);
  expect(backend.posts(LEAVE)).toHaveLength(1);

  await openEntry(page);
  await page.getByTestId('adventure-entry-companion-companion-1').click();
  await enterWorld(page, 'sky');
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira are in Training Town.');
  const enters = backend.posts(ENTER);
  expect(enters).toHaveLength(2);
  expect(enters[1].key).not.toBe(enters[0].key);
});

test('a committed entry whose answer was lost can be continued from the same selector', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  backend.faults.set(`POST ${ENTER}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
  await page.getByTestId('adventure-entry-retry').click();
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira');
});

test('a retry and a continuation that cannot be read say so and can be repeated', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  backend.faults.set(`POST ${ENTER}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Request failed');
  backend.faults.set(`GET ${COMPANIONS}`, (route) => route.fulfill({ status: 503, json: { error: 'list_read_failed' } }));
  await page.getByTestId('adventure-entry-retry').click();
  await expect(alert).toContainText('list_read_failed');
  await page.getByTestId('adventure-entry-retry').click();
  await expect(alert).toHaveCount(0);
  backend.faults.set('GET /player/save', (route) => route.fulfill({ status: 503, json: { error: 'save_read_failed' } }));
  await page.getByTestId('adventure-entry-continue').click();
  await expect(alert).toContainText('save_read_failed');
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira');
  expect(backend.posts(ENTER)).toHaveLength(1);
});

test('a committed return whose answer was lost is completed by a retry from the same selector', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  backend.faults.set(`POST ${LEAVE}`, async (route, commit) => { await commit(); await route.abort('connectionreset'); });
  await page.getByTestId('adventure-entry-leave').click();
  await page.getByTestId('adventure-entry-retry').click();
  await expect(page).toHaveURL(/\/explore$/u);
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-enter')).toBeVisible();
  expect(backend.posts(LEAVE)).toHaveLength(1);
});

test('accounts are isolated, including a response that arrives after switching accounts', async ({ page, browser, baseURL }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');

  const other = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await backend.install(other, 'player-b');
  const otherPage = await other.newPage();
  await otherPage.goto('/explore');
  await openEntry(otherPage);
  await expect(otherPage.getByTestId('adventure-entry-companions-empty')).toBeVisible();
  // Even when a tampered list offers another account's companion, the refusal is final and visible.
  backend.faults.set(`GET ${COMPANIONS}`, (route) => route.fulfill({ json: {
    companions: backend.player('player-a').companions, active: null,
  } }));
  await otherPage.reload();
  await openEntry(otherPage);
  await otherPage.getByTestId('adventure-entry-companion-companion-1').click();
  await otherPage.getByTestId('adventure-entry-world-sky').click();
  await otherPage.getByTestId('adventure-entry-enter').click();
  await expect(otherPage.getByRole('alert')).toHaveText(/This world or companion is not available\./u);
  await expect(otherPage).toHaveURL(/\/explore$/u);
  expect(backend.player('player-b').reality).toBeNull();
  await other.close();

  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  backend.faults.set(`POST ${ENTER}`, async (_route, commit) => { await commit(); await held; });
  await page.getByTestId('adventure-entry-world-sky').click();
  await page.getByTestId('adventure-entry-enter').click();
  await expect.poll(() => backend.player('player-a').reality !== null).toBe(true);
  const cancelled = page.waitForEvent('requestfailed', (request) => request.url().endsWith(ENTER));
  await page.evaluate(() => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser('player-b'));
  await cancelled;
  release();
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-companions-empty')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page).toHaveURL(/\/explore$/u);
  await expect(page.getByText(/Mira/u)).toHaveCount(0);
});

test('a closed or unreadable world still lets the player return to reality but not enter again', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await expect(page.getByTestId('adventure-destination')).toBeVisible();

  backend.worlds = [];
  backend.unreadableWorlds.add('sky');
  await page.reload();
  await expect(page.getByTestId('adventure-destination-empty')).toBeVisible();
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page).toHaveURL(/\/explore$/u);
  expect(backend.player('player-a').reality).toBeNull();
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-worlds-empty')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-enter')).toBeDisabled();
});

test('a reloaded adventure keeps its own world when the default world answers between the save and it', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');

  // The save arrives first and remounts the page while the default world is still loading; sky answers last.
  const saved = page.waitForResponse((response) => response.url().endsWith('/player/save'));
  await page.route(/\/worlds\/anthromyth\/metadata/u, async (route) => { await saved; await new Promise((done) => setTimeout(done, 300)); await route.fallback(); });
  await page.route(/\/worlds\/sky\/metadata/u, async (route) => { await saved; await new Promise((done) => setTimeout(done, 900)); await route.fallback(); });
  await page.reload();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(page).toHaveURL(/world=sky/u);
});

test('leaving targets the adventure this page shows, never one another device switched to', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await createCompanion(page, 'Orin');
  await page.getByTestId('adventure-entry-companion-companion-1').click();
  await enterWorld(page, 'sky');
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira');

  backend.switchFromAnotherDevice('player-a', { worldId: 'sea', companionId: 'companion-2' });
  await page.getByTestId('adventure-destination-leave').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Orin');
  await expect(page.getByTestId('adventure-destination').getByRole('alert')).toContainText('The adventure state changed.');
  expect(backend.posts(LEAVE).map(({ body }) => body)).toEqual([{ worldId: 'sky', companionId: 'companion-1' }]);
  expect(backend.player('player-a').save.worldId).toBe('sea');
});

test('a refused entry from a stale page keeps its reason through the remount, routes and panels but not another account', async ({ page }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await createCompanion(page, 'Orin');
  await page.getByTestId('adventure-entry-world-sea').click();
  await page.getByTestId('adventure-entry-companion-companion-2').click();

  backend.switchFromAnotherDevice('player-a', { worldId: 'sky', companionId: 'companion-1' });
  const before = backend.requests.length;
  await page.getByTestId('adventure-entry-enter').click();
  // The panel is gone with the reality page it was opened on, but the reason is not.
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  const notice = page.getByTestId('adventure-refusal-notice');
  await expect(notice).toContainText('Your last action did not take effect');
  await expect(notice).toContainText('Leave the current world before entering another one.');
  expect(backend.posts(ENTER).map(({ body }) => body)).toEqual([{ worldId: 'sea', companionId: 'companion-2', language: 'en' }]);
  expectOneReload(backend.requests.slice(before));
  expect(backend.player('player-a').save.worldId).toBe('sky');
  // The apartment stays open, and its painting now leads to the adventure that is active.
  await expect(page).toHaveURL(/\/explore$/u);
  await openEntry(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('adventure-destination')).toContainText('You and Mira');
  await expect(notice).toBeVisible();

  // Changing the route and opening and closing the panel keep it.
  await page.evaluate(() => window.history.pushState({}, '', '/settings'));
  await expect(page.getByTestId('host-open')).toBeVisible();
  await expect(notice).toBeVisible();
  await openEntry(page);
  await page.getByTestId('game-overlay-panel').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('adventure-entry')).toHaveCount(0);
  await expect(notice).toBeVisible();

  await page.evaluate(() => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser('player-b'));
  await expect(notice).toHaveCount(0);
  await openEntry(page);
  await expect(page.getByTestId('adventure-entry-companions-empty')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(backend.posts(ENTER)).toHaveLength(1);
  expect(backend.posts(LEAVE)).toHaveLength(0);
});

test('an area refused because another device returned to reality explains itself in Chinese until it is dismissed', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'zh' } }, version: 0 }));
  });
  backend.player('player-a').save.language = 'zh';
  await page.setViewportSize({ width: 320, height: 568 });
  const reality = JSON.stringify(backend.player('player-a').save);
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await expect(page.getByTestId('adventure-destination-forest')).toBeEnabled();

  backend.switchFromAnotherDevice('player-a', null);
  const before = backend.requests.length;
  await page.getByTestId('adventure-destination-forest').click();
  await expect(page).toHaveURL(/\/explore$/u);
  const notice = page.getByTestId('adventure-refusal-notice');
  await expect(notice).toContainText('刚才的操作没有生效');
  await expect(notice).toContainText('它在其他页面或设备上被切换了');
  // One clear reason, not a second generic request failure.
  await expect(page.getByText('接口异常')).toHaveCount(0);
  const after = backend.requests.slice(before);
  expect(after.filter(({ method }) => method === 'POST').map(({ path, body }) => [path, body])).toEqual([
    ['/player/action', { command: 'explore.enter forest', active: { worldId: 'sky', companionId: 'companion-1' } }],
  ]);
  expectOneReload(after);
  expect(JSON.stringify(backend.player('player-a').save)).toBe(reality);

  const box = (await notice.boundingBox())!;
  expect(box.x >= 0 && box.x + box.width <= 320).toBe(true);
  await page.getByTestId('adventure-refusal-dismiss').click();
  await expect(notice).toHaveCount(0);
});

test('a GM turn refused with 429 is explained only to the account and save that sent it, even when the answer is late', async ({ page }) => {
  const RUNS = '/codex/v1/runs';
  const refuse = (route: Route) => route.fulfill({ status: 429, json: { error: 'Codex shell is at per-user concurrency capacity.', code: 'RUN_CAPACITY_REACHED' } });
  const switchUser = (uid: string) => page.evaluate((next) => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser(next), uid);
  const notice = page.getByTestId('adventure-refusal-notice');
  const choice = page.getByTestId('adventure-choice-0');
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await startAdventure(page, 'sky');
  const { turnCount } = backend.player('player-a').save.adventure!;
  const sent = backend.posts(RUNS).length;

  backend.faults.set(`POST ${RUNS}`, refuse);
  await choice.click();
  await expect(notice).toContainText('Nothing was sent');
  await expect(choice).toBeEnabled();
  await switchUser('player-b');
  await expect(page).toHaveURL(/\/explore$/u);
  await expect(notice).toHaveCount(0);

  await switchUser('player-a');
  await page.goto('/adventure');
  await expect(choice).toBeEnabled();
  // Both moves below leave a submission behind whose refusal only arrives afterwards.
  const submitAndHold = async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    backend.faults.set(`POST ${RUNS}`, async (route) => { await held; await refuse(route).catch(() => undefined); });
    const count = backend.posts(RUNS).length;
    await choice.click();
    await expect.poll(() => backend.posts(RUNS).length).toBe(count + 1);
    return release;
  };
  const staysSilent = async (release: () => void) => {
    release();
    await page.waitForTimeout(500);
    await expect(page.getByText('Nothing was sent')).toHaveCount(0);
    await expect(page.getByText('/api/codex/v1/runs')).toHaveCount(0);
  };
  const beforeAccount = await submitAndHold();
  await switchUser('player-b');
  await expect(page).toHaveURL(/\/explore$/u);
  await staysSilent(beforeAccount);

  await switchUser('player-a');
  await page.goto('/adventure');
  await expect(choice).toBeEnabled();
  const beforeSave = await submitAndHold();
  backend.switchFromAnotherDevice('player-a', null);
  await page.getByTestId('adventure-media-bookmark').click();
  await expect(page).toHaveURL(/\/explore$/u);
  await expect(notice).toContainText('It was switched on another page or device.');
  await staysSilent(beforeSave);
  expect(backend.posts(RUNS)).toHaveLength(sent + 3);

  // Back in the same save, the turn is unchanged and can be played.
  backend.switchFromAnotherDevice('player-a', { worldId: 'sky', companionId: 'companion-1' });
  await page.goto('/adventure');
  await expect(choice).toBeEnabled();
  expect(backend.player('player-a').save.adventure!.turnCount).toBe(turnCount);
  await choice.click();
  await expect(page.getByText(/turn 2/u)).toBeVisible();
  await expect(choice).toBeEnabled();
  expect(backend.posts(RUNS)).toHaveLength(sent + 4);
});

test('a write aimed at a slot another tab left is refused, resynchronized and never replayed', async ({ page, context }) => {
  await page.goto('/explore');
  await openEntry(page);
  await createCompanion(page, 'Mira');
  await page.reload();
  await page.getByTestId('host-buy').click();
  await expect.poll(() => backend.player('player-a').save.player.gold).toBe(90);

  const otherTab = await context.newPage();
  await otherTab.goto('/explore');
  await openEntry(otherTab);
  await otherTab.getByTestId('adventure-entry-companion-companion-1').click();
  await enterWorld(otherTab, 'sky');
  await startAdventure(otherTab, 'sky');

  await resynchronize(page);
  await openEntry(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page).toHaveURL(/\/adventure\?.*world=sky/u);
  await expect(page.getByTestId('adventure-companion')).toContainText('Mira');
  expect(backend.posts('/player/action').map(({ body }) => body!.active)).toEqual([null, { worldId: 'sky', companionId: 'companion-1' }, null]);
  expect(backend.player('player-a').reality!.player.gold).toBe(90);
  expect(backend.player('player-a').save.player.gold).toBe(100);
});

test('shows empty and failed lists in Chinese and recovers on retry', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'zh' } }, version: 0 }));
  });
  backend.player('player-a').save.language = 'zh';
  backend.worlds = [];
  await page.goto('/explore');
  await openEntry(page);
  await expect(page.getByText('暂时没有可进入的世界，请稍后再来。')).toBeVisible();

  backend.worlds = ['sky'];
  backend.faults.set('GET /worlds', (route) => route.fulfill({ status: 500, json: { error: 'world_list_failed' } }));
  await page.reload();
  await page.getByTestId('host-open').click();
  await expect(page.getByRole('alert')).toContainText('请求失败：world_list_failed');
  await page.getByTestId('adventure-entry-retry').click();
  await expect(page.getByTestId('adventure-entry-world-sky')).toContainText('天空群岛');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`fits a ${width}x${height} phone with long names`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.goto('/explore');
    await openEntry(page);
    await createCompanion(page, 'M'.repeat(40), 'Patient. '.repeat(55));
    await expect(page.getByRole('button', { name: 'Close' })).toBeInViewport();
    await testInfo.attach('selector', { body: await page.screenshot(), contentType: 'image/png' });
    const entry = page.getByTestId('adventure-entry');
    expect(await entry.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.getByTestId('adventure-entry-world-sky').click();
    const enter = page.getByTestId('adventure-entry-enter');
    await enter.scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Close' })).toBeInViewport();
    const box = (await enter.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
    await enter.click();
    await startAdventure(page, 'sky');
    await expect(page.getByTestId('adventure-companion')).toBeVisible();
    await expect(page.getByTestId('adventure-chat-input')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await testInfo.attach('adventure', { body: await page.screenshot(), contentType: 'image/png' });
  });
}

test('a panel keeps its height and the focused field in view when the phone keyboard opens', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 812 });
  await page.goto('/explore');
  await openEntry(page);
  const field = page.getByRole('textbox').nth(1);
  await field.focus();
  const panel = page.getByTestId('game-overlay-panel');
  await expect.poll(async () => (await panel.boundingBox())!.height).toBe(609);
  const before = await field.boundingBox();
  // A real keyboard shrinks only the visual viewport.
  await page.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: 416 });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--mobile-viewport-height'))).toBe('416px');
  expect((await panel.boundingBox())!.height).toBe(609);
  expect(await field.boundingBox()).toEqual(before);
});
