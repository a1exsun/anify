import { expect, test } from '@playwright/test';

import { createRemoteRecord, installGameApiMock, openingNarrative, openPainting } from './fixtures/gameApiMock';
import { commandsOf, PICTURE, runsOf } from './fixtures/page';
import { servePagedMessages, watchPlace } from './fixtures/pagedMessages';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

const createTownSave = (overrides: Parameters<typeof createBaseSave>[0] = {}) => createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'], ...overrides });

test('home chat waits for character metadata before accepting a message', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  let releaseWorld!: () => void;
  const worldReady = new Promise<void>((resolve) => { releaseWorld = resolve; });
  await page.route((url) => /^\/api\/v1\/worlds\/[^/]+\/metadata$/u.test(url.pathname), async (route) => {
    await worldReady;
    await route.fulfill({ json: e2eWorld });
  });
  try {
    await page.goto('/?mode=chat');
    await expect(page.getByRole('textbox')).toBeDisabled();
    releaseWorld();
    await expect(page.getByRole('textbox')).toBeEnabled();
    await page.getByRole('textbox').fill('Ready after character loading.');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByText('Ready after character loading.', { exact: true })).toBeVisible();
  } finally {
    releaseWorld();
  }
});

test('home chat accepts a message only after the whole conversation has loaded', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  const question = { id: 'question', runId: 'answered-run', role: 'user', content: 'An earlier question', createdAt: new Date(0).toISOString() };
  const answer = { ...question, id: 'answer', role: 'assistant', content: 'An earlier answer' };
  let reads = 0;
  // The run ends between the two reads, so the page reads the conversation twice.
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { messages: reads++ ? [question, answer] : [question], nextCursor: null } }));
  await page.route('**/api/codex/v1/runs/answered-run', (route) => route.fulfill({ json: { runId: 'answered-run', status: 'completed' } }));
  await page.addInitScript(() => {
    const states: boolean[] = [];
    Object.assign(window, { inputStates: states });
    new MutationObserver(() => {
      const input = document.querySelector<HTMLInputElement>('#anify-chat-message');
      if (input && input.disabled !== states.at(-1)) states.push(input.disabled);
    }).observe(document, { subtree: true, childList: true, attributeFilter: ['disabled'] });
  });
  await page.goto('/?mode=chat');
  await expect(page.getByText('An earlier answer', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
  // Text typed while the input is open for a moment stays unsent, because Enter then reaches a disabled input.
  expect(await page.evaluate(() => (window as unknown as { inputStates: boolean[] }).inputStates), 'disabled once, then enabled').toEqual([true, false]);
});

test('home chat reads back to its first message, stays there when a reply arrives, and starts anew with another character', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave(), codexEventsDelayMs: 1500 });
  const thread = (name: string) => Array.from({ length: 120 }, (_, index) => ({ id: `${name}-${index + 1}`, role: index % 2 ? 'assistant' : 'user', content: `${name} ${index + 1}.` }));
  const threads = { 'character:anify-lyra': thread('Lyra'), 'character:anify-lynn': thread('Lynn') };
  let hold = false;
  let release = () => {};
  const reads = await servePagedMessages(page, threads, async (cursor) => {
    if (cursor && hold) await new Promise<void>((resolve) => { release = resolve; });
  });
  await page.goto('/?mode=chat');
  const lines = page.locator('p').filter({ hasText: /^(Lyra|Lynn) \d+\.$/u });
  const expectFrom = (name: string, from: number) => expect(lines).toHaveText(Array.from({ length: 121 - from }, (_, index) => `${name} ${from + index}.`));
  const viewport = page.getByTestId('earlier-messages').locator('xpath=ancestor::*[contains(@class, "overflow-y-auto")][1]');
  const toTop = () => viewport.evaluate((element) => { element.scrollTop = 0; });
  await expectFrom('Lyra', 71);
  await expect(page.getByText('Lyra 120.', { exact: true })).toBeInViewport();
  expect(reads).toEqual(['character:anify-lyra@end']);

  hold = true;
  await toTop();
  await expect(page.getByTestId('earlier-messages')).toContainText(/正在加载更早的内容|Loading earlier/u);
  const moved = await watchPlace(page, 'Lyra 71.');
  release();
  await expectFrom('Lyra', 21);
  await page.waitForTimeout(100);
  expect(await moved()).toBeLessThan(2);

  // A page still on its way when the character changes belongs to nobody.
  await toTop();
  await expect.poll(() => reads.at(-1)).toBe('character:anify-lyra@20');
  await page.getByText('Contacts', { exact: true }).locator('..').click();
  await page.getByText('Lynn', { exact: true }).first().click();
  await expectFrom('Lynn', 71);
  release();
  hold = false;
  await page.waitForTimeout(300);
  await expectFrom('Lynn', 71);
  await expect(page.getByText('Lynn 120.', { exact: true })).toBeInViewport();

  for (const from of [21, 1]) {
    await toTop();
    await expectFrom('Lynn', from);
  }
  await toTop();
  await page.waitForTimeout(300);
  expect(reads.slice(3)).toEqual(['character:anify-lynn@end', 'character:anify-lynn@70', 'character:anify-lynn@20']);

  // The player sees what they say, goes back up, and the reply leaves them there.
  // A reply can change the save, so it is read again.
  const saveRead = page.waitForRequest('**/api/v1/player/save', { timeout: 15_000 });
  await page.getByRole('textbox').fill('Good night.');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Good night.', { exact: true })).toBeInViewport();
  await toTop();
  await expect(page.getByText('Lynn 1.', { exact: true })).toBeInViewport();
  const stayed = await watchPlace(page, 'Lynn 1.');
  await expect(page.getByRole('textbox')).toBeEnabled();
  await saveRead;
  await page.waitForTimeout(300);
  expect(await stayed()).toBeLessThan(2);
  await expectFrom('Lynn', 1);

  // Words that Shell accepts only after the player has left do not appear in the next conversation.
  const { promise: accepted, resolve: accept } = Promise.withResolvers<void>();
  await page.route('**/api/codex/v1/runs', async (route) => { await accepted; await route.fallback(); });
  await page.getByRole('textbox').fill('Sleep well.');
  await page.getByRole('textbox').press('Enter');
  await page.getByText('Contacts', { exact: true }).locator('..').click();
  await page.getByText('Lyra', { exact: true }).first().click();
  await expectFrom('Lyra', 71);
  accept();
  await page.waitForTimeout(300);
  await expect(page.getByText('Sleep well.', { exact: true })).toHaveCount(0);
});

test('a reply that arrives before the page hears of the scroll up leaves the player there', async ({ page }) => {
  const reply = 'Sleep well.';
  await installGameApiMock(page, { initialSave: createTownSave(), codexOutput: reply });
  await servePagedMessages(page, { 'character:anify-lyra': Array.from({ length: 40 }, (_, index) => ({ id: `line-${index + 1}`, role: index % 2 ? 'assistant' : 'user', content: `Line ${index + 1}.` })) });
  let answer = () => {};
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/codex/v1/runs/e2e-run/events', async (route) => {
    await answered;
    await route.fallback();
  });
  await page.goto('/?mode=chat');
  await expect(page.getByText('Line 40.', { exact: true })).toBeInViewport();
  await page.getByRole('textbox').fill('Good night.');
  await page.getByRole('textbox').press('Enter');
  const viewport = page.getByTestId('earlier-messages').locator('xpath=ancestor::*[contains(@class, "overflow-y-auto")][1]');
  await expect(page.getByText('Good night.', { exact: true })).toBeInViewport();
  await (await watchPlace(page, 'Good night.'))();

  // The browser reports a scroll only with the next frame, which takes long on a busy phone.
  await viewport.evaluate((element) => {
    const late = (event: Event) => event.stopImmediatePropagation();
    window.addEventListener('scroll', late, true);
    Object.assign(window, { endFrame: () => window.removeEventListener('scroll', late, true) });
    element.scrollTop = 0;
  });
  answer();
  await expect(page.getByText(reply, { exact: true })).toBeAttached();
  await page.evaluate(() => (window as unknown as { endFrame: () => void }).endFrame());
  await expect(page.getByRole('textbox')).toBeEnabled();
  await page.waitForTimeout(500);
  expect(await viewport.evaluate((element) => element.scrollTop)).toBe(0);
});

test('the intro address leads to the apartment', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: null, pendingAdventureOriginAreaId: 'town' }) });
  // A scene that does not answer leaves an error document in its frame.
  await page.route(/^http:\/\/localhost:\d+\/index\.html$/u, (route) => route.abort());

  await page.goto('/intro');
  await expect(page).toHaveURL(/\/explore$/u);
  await expect(page.locator('iframe')).toBeAttached();
  await expect(page.getByRole('img', { name: 'Anify intro 1', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const [name, pictures] of [['has no pictures', []], ['has pictures that do not load', e2eWorld.world.prologue.pictures]] as const) {
  test(`the prologue starts at once where its world ${name}`, async ({ page }) => {
    const world = { ...e2eWorld, world: { ...e2eWorld.world, prologue: { pictures: [...pictures] } } };
    await installGameApiMock(page, { world, initialSave: createTownSave(), prologue: createAdventureSession({ prologueStep: 0, gmThreadId: null }) });
    await page.route('**/opening/*.webp', (route) => route.fulfill({ status: 404 }));
    await openPainting(page);
    await page.getByTestId('adventure-entry-prologue').click();
    await expect(page).toHaveURL(/\/adventure\?area=forest&world=e2e-world$/u);
    await expect(page.getByText(openingNarrative)).toBeVisible();
  });
}

test('a quest names the thing that it gives instead of its id', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave({ pendingQuestOffers: [{
    id: 'hunt', name: 'Wolf hunt', description: '', category: 'side', objectives: [],
    rewards: [{ type: 'equipment', id: 'iron-sword', amount: 1 }, { type: 'item', id: 'not-in-this-world', amount: 2 }],
  }] }) });
  await page.goto('/adventure');
  await page.getByRole('button', { name: 'Quests', exact: true }).click();
  await expect(page.getByTestId('tasks-panel')).toContainText('1 Equipment (Iron Sword)');
  await expect(page.getByTestId('tasks-panel')).toContainText('2 Item (not-in-this-world)');
});

test('an item picture from the storage of Anify is drawn as a picture, not as its address', async ({ page }) => {
  const icon = '/r2/web/v1/worlds/sword.png';
  const save = createTownSave();
  save.inventory = [{ ...save.inventory[0]!, icon }];
  await installGameApiMock(page, { initialSave: save });
  await page.route(`**${icon}`, (route) => route.fulfill(PICTURE));
  await page.goto('/me?cat=inventory&tab=equipment');
  await expect(page.locator(`img[src="${icon}"]`)).toHaveCount(1);
  await expect(page.getByText(icon)).toHaveCount(0);
});

test('every line of a story starts at the same edge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installGameApiMock(page);
  await page.goto('/adventure?world=e2e-world&area=forest');
  const edges = await page.getByText('Lyra points out fresh tracks near the practice clearing.').evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].filter(({ width }) => width > 8).map(({ left }) => Math.round(left));
  });
  expect(edges.length).toBeGreaterThan(1);
  expect(new Set(edges).size).toBe(1);
});

test('adventure dock returns home and preserves the adventure for resuming', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  const commands = commandsOf(page);
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);

  await page.getByTestId('game-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);

  await page.locator('#dock-explore').click();
  await expect(page).toHaveURL(/\/explore$/u);
  await openPainting(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page).toHaveURL(/\/adventure/u);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page.getByText(openingNarrative, { exact: true })).toBeVisible();
  expect(commands).toEqual([]);
});

test('home navigation keeps settings accessible during a pending adventure', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: null, pendingAdventureOriginAreaId: 'town' }) });
  await page.goto('/');
  await page.getByTestId('bottom-nav-root').locator('a[href="/settings"]').click();
  await expect(page.getByRole('button', { name: 'Developer' })).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/u);

  await page.getByRole('button', { name: 'About' }).click();
  const license = page.getByRole('link', { name: 'Open Source Licenses' });
  await expect(license).toHaveAttribute('href', '/licenses.txt');
  await expect(license).toHaveCSS('color', /[ ,]0\.7\)$/u);
  await expect(page.getByText(/Terms of Service|Privacy Policy/u)).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Developer' }).click();
  await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/u);

  await page.getByTestId('bottom-nav-root').locator('a[href="/me"]').click();
  await expect(page.getByTestId('equipment-tab')).toBeVisible();
  await expect(page).toHaveURL(/\/me(?:\?|$)/u);

  await page.locator('#dock-explore').click();
  await expect(page).toHaveURL(/\/explore$/u);
  await openPainting(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('adventure-page')).toBeVisible();
  await expect(page).toHaveURL(/\/adventure(?:\?|$)/u);
});

test('battle route leads back to the adventure when no battle is active', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  await page.goto('/battle');

  await page.getByTestId('battle-return-adventure').click();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page).toHaveURL(/\/adventure(?:\?|$)/u);
});

test('an empty GM history keeps committed choices without synthesizing narrative or restarting', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  await page.route('**/api/codex/v1/messages**', (route) => route.fulfill({ json: { messages: [], nextCursor: null } }));
  const starts = runsOf(page);
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-history-loading')).toHaveCount(0);
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  await expect(page.getByText(openingNarrative, { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await page.reload();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  expect(starts).toEqual([]);
});

test('a delivery timeout after opening commit does not ask the player to restart the opening', async ({ page }) => {
  const initialSave = createBaseSave();
  initialSave.adventure = { ...initialSave.adventure!, phase: 'opening', turnCount: 0, choices: [] };
  await installGameApiMock(page, { initialSave, commitOpeningBeforeFailure: true });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Advance');
  await expect(page.getByTestId('adventure-start-error')).toHaveCount(0);
});

test('the map opens from the dock, shows the places of the realm and closes again', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/adventure?world=e2e-world&area=forest');

  await page.getByTestId('game-top-nav-root').locator('svg.lucide-map').click();

  const map = page.getByTestId('map-panel');
  await expect(map.getByText('Map: E2E Training World')).toBeVisible();
  const [open, closed] = ['Training Realm', 'Closed Realm'].map((name) => map.getByRole('button', { name }));
  await expect(closed).toBeDisabled();
  // One realm has a color of its own.
  await expect(open).toHaveCSS('border-color', 'rgba(34, 211, 238, 0.45)');
  await expect(closed).toHaveCSS('border-color', 'rgba(255, 255, 255, 0.45)');
  await open.click();
  await expect(map.getByText('Map: Training Realm')).toBeVisible();
  const places = map.getByRole('group', { name: 'Area graph' }).locator('[data-area-id]');
  await expect(places).toHaveText(['Training Town', '1', 'Training Gate', '2']);
  await expect(map.getByRole('listitem')).toHaveText(['1Practice Forest', '2Training Grove']);
  const list = map.getByRole('complementary', { name: 'Adventure areas' });
  for (const name of ['Zoom in map', 'Zoom out map', 'Go back']) await expectNoLocatorOverlap(map.getByRole('button', { name }), list, `${name} and list`);
  await page.getByTestId('map-panel-close').click();
  await expect(page.getByTestId('map-panel')).toHaveCount(0);
  await expect(page.getByTestId('adventure-page')).toBeVisible();
});

test('the map of a world with one realm and no regions opens at its places', async ({ page }) => {
  await installGameApiMock(page, { world: { ...e2eWorld, realms: e2eWorld.realms.slice(0, 1), regions: [] } });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByRole('button', { name: 'Map' }).click();
  const map = page.getByTestId('map-panel');
  await expect(map.getByText('Map: E2E Training World')).toBeVisible();
  await expect(map.getByRole('listitem')).toHaveText(['1Practice Forest', '2Training Grove']);
  await expect(map.getByRole('button', { name: 'Go back' })).toHaveCount(0);
});

test('a save that arrives late keeps the open settings tab and the typed name', async ({ page }) => {
  await installGameApiMock(page);
  // Only a device that has read the save before knows its language and shows a page without waiting for it.
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'E2E Player', exact: true })).toBeVisible();
  let releaseSave!: () => void;
  const saveReady = new Promise<void>((resolve) => { releaseSave = resolve; });
  await page.route('**/api/v1/player/save', async (route) => {
    await saveReady;
    await route.fallback();
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'E2E Player', exact: true }).click();
  await page.getByPlaceholder('Enter your name').fill('Half typed');
  await page.getByRole('button', { name: /Developer/u }).click();
  await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();

  const saved = page.waitForResponse('**/api/v1/player/save');
  releaseSave();
  await saved;
  // Nothing on this page shows the save, so give React time to render it.
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Account/u }).click();
  await expect(page.getByRole('button', { name: 'Half typed', exact: true })).toBeVisible();
});

for (const [name, change] of [['another world', { worldId: 'another-world' }], ['a reset', null]] as const) {
  test(`the save of ${name} closes what was open for the previous one`, async ({ page }) => {
    const save = createTownSave();
    await installGameApiMock(page, { initialSave: save });
    const saved = page.waitForResponse('**/api/v1/player/save');
    await page.goto('/settings');
    await saved;
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Developer/u }).click();
    await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();

    await page.evaluate(async (next) => {
      const { mutateSave } = await import('/src/hooks/useSave.ts' as string);
      await mutateSave(next, false);
    }, change && { ...save, ...change });
    await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toHaveCount(0);
  });
}

test('reset world names what it deletes, deletes Shell data before Engine state once confirmed, and the new character is created once, even when the answer is lost', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  const resetRequests: string[] = [];
  const creations: unknown[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'DELETE') resetRequests.push(pathname);
    if (pathname !== '/api/v1/player/save' || request.method() === 'GET') return;
    expect(request.headers()['idempotency-key'], request.method()).toBeTruthy();
    if (request.method() === 'POST') creations.push(request.postDataJSON());
  });

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Developer' }).click();
  const reset = page.getByRole('button', { name: 'Reset World', exact: true });
  await reset.click();
  await expect(page.getByText(/^This immediately deletes your character, inventory, .*page where you create a new character\. This cannot be undone/u)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
  expect(resetRequests).toEqual([]);
  await reset.click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();

  await expect(page).toHaveURL(/\/landing/u);
  expect(resetRequests).toEqual([
    '/api/codex/v1/user-data',
    '/api/v1/player/save',
  ]);

  await page.route('**/api/v1/player/save', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await page.route('**/api/v1/player/save', (read) => read.fulfill({ json: { initialized: true, record: createRemoteRecord(createTownSave()) } }));
    return route.abort('failed');
  });
  await page.getByRole('textbox').fill(' Second life ');
  await page.getByRole('button', { name: 'Begin Adventure' }).dblclick();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);
  expect(creations).toEqual([expect.objectContaining({ name: 'Second life' })]);
});

test('a player without a character is led from every page to its creation', async ({ page }) => {
  await installGameApiMock(page, { initialized: false });
  for (const path of ['/', '/intro', '/explore', '/adventure', '/battle', '/me']) await test.step(path, async () => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/landing$/u);
    await expect(page.getByRole('button', { name: /English/u })).toBeVisible();
  });
});

for (const initialized of [false, true]) {
  test(`without a world ${initialized ? 'an old save' : 'a new player'} gets one clear page everywhere, and the game once there is a world`, async ({ page }) => {
    await installGameApiMock(page, { initialized, initialSave: createTownSave() });
    let missing = true;
    await page.route('**/api/v1/worlds/home/metadata*', (route) => missing ? route.fulfill({ status: 404, json: { error: 'World not found' } }) : route.fallback());
    for (const path of ['/', '/landing', '/explore', '/adventure', '/me']) {
      await page.goto(path);
      await expect(page.getByTestId('no-world')).toContainText('There is no world yet');
      await expect(page.getByTestId('no-world').getByRole('link')).toHaveAttribute('href', 'https://studio.test');
    }
    const visited: string[] = [];
    page.on('framenavigated', (frame) => visited.push(frame.url()));
    await page.waitForTimeout(500);
    expect(visited, 'the page stays where it is').toEqual([]);
    await expect(page.getByTestId('global-request-error')).toHaveCount(0);
    missing = false;
    await page.goto('/');
    await expect(initialized ? page.getByTestId('bottom-nav-root') : page.getByRole('button', { name: /English/u })).toBeVisible();
    await expect(page.getByTestId('no-world')).toHaveCount(0);
  });
}

test('a player with a character cannot create another one', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/landing');
  await expect(page).toHaveURL(/\/$/u);
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
});

test('a save that cannot be read is explained on the home page, never taken for a new player, and read again on request', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  let fails = true;
  await page.route('**/api/v1/player/save', (route) => (fails ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.fallback()));
  await page.goto('/');
  const notice = page.getByRole('heading', { name: 'Account service is temporarily unavailable' });
  await expect(notice).toBeVisible();
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/u);
  fails = false;
  // Without the button the save is read again only after five seconds.
  const read = page.waitForResponse('**/api/v1/player/save', { timeout: 3000 });
  await page.getByRole('button', { name: 'Try again' }).click();
  await read;
  await expect(notice).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/u);
});

test('Web save inspector stays open during an adventure, is read-only and directs test editing to Studio', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/admin/save');
  const editor = page.getByRole('textbox', { name: '存档 JSON' });
  await expect(editor).toHaveValue(/"schema_version": "anify-save-v3"/u);
  await expect(editor).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: '保存修改' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/save$/u);
  await expect(page.getByRole('link', { name: '前往 Studio' })).toHaveAttribute('href', 'https://studio.test/player-saves');
});

test('admin threads page shows selectable read-only codex-shell history', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/admin/threads');

  await expect(page.getByRole('button', { name: /anify-lynn/u })).toBeVisible();
  await expect(page.getByText('今天适合去哪里冒险？')).toBeVisible();
  await expect(page.getByText('折光森林的雾已经散了，我们可以沿着溪流出发。')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByText('只读', { exact: true })).toBeVisible();
});

for (const fixed of [false, true]) {
  test(`the volume sliders are ${fixed ? 'hidden where the device keeps its own volume' : 'shown where a page can set the volume'}`, async ({ page }) => {
    // An iPhone returns the new volume at once, takes it back in the next task and sends no event.
    if (fixed) await page.addInitScript(() => {
      let volume = 1;
      Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
        get: () => volume,
        set: (value) => { volume = value; setTimeout(() => { volume = 1; }); },
      });
    });
    await installGameApiMock(page, { initialSave: createBaseSave() });
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Audio' }).click();
    await expect(page.getByText('Music', { exact: true })).toBeVisible();
    await expect(page.getByRole('slider')).toHaveCount(fixed ? 0 : 2);
  });
}
