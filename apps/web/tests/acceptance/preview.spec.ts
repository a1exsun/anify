import { expect, test, type Page } from '@playwright/test';

import { createPlayer, path, type Player } from './player.ts';
import { beginRoom, buildRoom, connectStudio, deleteRooms, expectDoor, withoutKeys } from './room.ts';

// Shows that the deployment and its settings work: every service answers, with a real account and the real scene. Whether the
// game itself is right is the business of local.spec.ts, which plays all of it before a release.
test.describe.configure({ mode: 'serial' });

const email = process.env.ACCEPTANCE_EMAIL!;
const password = process.env.ACCEPTANCE_PASSWORD!;
if (!email || !password) throw new Error('Set ACCEPTANCE_EMAIL and ACCEPTANCE_PASSWORD.');

/** The scene alone may take four minutes on a runner without a GPU. */
const SCENE_TIMEOUT = 240_000;

let page: Page;
let player: Player;
let stoppedRuns = 0;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  player = createPlayer(page);
  // A run without debug mode would reach a real model, so it never leaves this browser.
  await page.context().route('**/api/codex/v1/runs', async (route) => {
    if (route.request().method() !== 'POST' || route.request().postDataJSON().debug === true) return route.continue();
    stoppedRuns += 1;
    await route.abort();
  });
});
test.afterAll(async () => { await page.close(); });
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await page.screenshot({ path: testInfo.outputPath('failure.png'), mask: [page.locator('input'), page.getByText(email.split('@')[0]!)] });
  }
  expect(stoppedRuns, 'runs without debug mode').toBe(0);
});

test('the account signs in and begins a new save', async () => {
  await player.signIn(email, password);
  await page.waitForURL((url) => ['/', '/landing'].includes(url.pathname));
  // The home page sends an account without a save away only after it has looked.
  await expect(page.locator('#dock-explore').or(page.locator('form input')).or(player.button(/中文/)).first()).toBeVisible();
  // The previous run left a save, unless it stopped before naming the player.
  if (path('/')(new URL(page.url()))) await player.resetSave();
  await player.createSave();
});

test('debug mode is on before anything is sent, and a character answers', async () => {
  // Signing out turned it off.
  await page.goto('/settings');
  await player.button(/开发/).click();
  await page.getByTestId('debug-mode-switch').click();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
  await page.goto('/');
  await player.menu('对话').click();
  await player.chat('你好，今天过得怎么样？');
  await player.menu('关闭').click();
});

// Before the apartment, whose service worker would answer in place of the stand-in for the scene.
let draft: string | undefined;
// Here and not in the test, so that it also runs after a failure or a timeout.
test.afterEach(async ({ baseURL }) => {
  if (!draft) return;
  const own = draft;
  draft = undefined;
  await withoutKeys(() => deleteRooms(page, new URL(baseURL!).origin, own));
});
test('a program signs in, changes a room on the page of a phone and gets its photo, and the draft stands at the door', async ({ baseURL }) => {
  const web = new URL(baseURL!).origin;
  await withoutKeys(async () => {
    const call = await connectStudio(page, web);
    // What an earlier run could not delete would fill the 20 drafts of the account.
    await deleteRooms(page, web);
    const room = await beginRoom(call);
    draft = room.draft;
    await buildRoom(call, room);
    await expectDoor(page, web, draft);
  });
});

test('the apartment opens, and its painting leads through the pictures of the opening into the adventure, which takes a step', async () => {
  test.setTimeout(SCENE_TIMEOUT + 90_000);
  await player.apartment(() => page.locator('#dock-explore').click(), SCENE_TIMEOUT);
  await player.button('绘画冒险').click();
  await player.button('开始序章').click();
  await player.watchOpening();
  await player.turn();
});

test('the account signs out', async () => {
  await player.signOut();
  await page.goto('/settings');
  await page.waitForURL(path('/login'));
});
