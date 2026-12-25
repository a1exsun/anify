import { expect, test, type Page } from '@playwright/test';

import { clickEnemy } from '../../e2e/fixtures/battle.ts';

// One player walks through Preview from sign-in to sign-out. The tests share the page and stop at the first failure.
test.describe.configure({ mode: 'serial' });

const email = process.env.ACCEPTANCE_EMAIL!;
const password = process.env.ACCEPTANCE_PASSWORD!;
if (!email || !password) throw new Error('Set ACCEPTANCE_EMAIL and ACCEPTANCE_PASSWORD.');

/** The scene alone may take four minutes on a runner without a GPU. */
const SCENE_TIMEOUT = 240_000;

let page: Page;
let stoppedRuns = 0;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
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

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
const menu = (name: string) => page.locator('.home-container').getByText(name, { exact: true }).locator('xpath=..');
const panel = () => page.getByTestId('game-overlay-panel');
const path = (pathname: string) => (url: URL) => url.pathname === pathname;

async function signIn(secret: string) {
  await page.goto('/login');
  await button('中文').click();
  await page.getByLabel('邮箱', { exact: true }).fill(email);
  await page.getByLabel('密码', { exact: true }).fill(secret);
  await page.locator('form button[type=submit]').click();
}

async function signOut() {
  await page.goto('/settings');
  await button('登出').click();
  await page.waitForURL(path('/login'));
  // The address changes before the page is loaded anew.
  await expect(button('中文')).toBeVisible();
}

/** Signing out turns debug mode off, so this follows every sign-in. */
async function turnOnDebugMode() {
  await page.goto('/settings');
  await button(/开发/).click();
  await page.getByTestId('debug-mode-switch').click();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible({ timeout: 5_000 });
}

test('a wrong password is explained', async () => {
  await signIn('not-the-password');
  await expect(page.locator('form [aria-live]').getByText(/密码/)).toBeVisible();
  await expect(page).toHaveURL(path('/login'));
});

test('the account signs in', async () => {
  await signIn(password);
  await page.waitForURL((url) => ['/', '/landing'].includes(url.pathname));
  await expect(page.locator('#dock-explore').or(page.locator('form input')).or(button(/中文/)).first()).toBeVisible();
});

test('a new save begins', async () => {
  // The previous run left a save, unless it stopped before naming the player.
  if (path('/')(new URL(page.url()))) {
    await page.goto('/settings');
    await button(/开发/).click();
    await button('重置世界').click();
    await button('确认').click();
    await page.waitForURL(path('/landing'));
  }
  const name = page.locator('form input');
  const chinese = button(/中文/);
  await expect(name.or(chinese)).toBeVisible();
  if (await chinese.isVisible()) {
    await chinese.click();
    await button('确认').click();
  }
  await name.fill('旅人');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(path('/'));
  await expect(page.locator('#dock-explore')).toBeVisible();
});

test('debug mode is on and marked before anything is sent', async () => {
  await turnOnDebugMode();
  await page.goto('/');
  await expect(page.locator('#dock-explore')).toBeVisible();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
});

test('another character can be chosen on the home page, answers in chat and remembers it after a reload', async () => {
  await menu('通讯录').click();
  const card = panel().locator('[data-ui-feedback=glass]').last();
  const name = (await card.innerText()).trim();
  await card.click();
  await expect(page.locator('.home-container').getByText(name, { exact: true })).toBeVisible();

  await menu('对话').click();
  const input = page.locator('#anify-chat-message');
  const replies = page.locator('p.text-slate-900');
  await expect(input).toBeEnabled();
  const before = await replies.count();
  await input.fill('你好，今天过得怎么样？');
  await input.press('Enter');
  await expect.poll(() => replies.count()).toBeGreaterThan(before);
  await expect(input).toBeEnabled();
  await expect(page.getByText(/^AI .*(请重试|已取消)/)).toHaveCount(0);
  const answer = await replies.last().innerText();
  // Anything else came from a real model, so nothing more is sent.
  expect(answer).toContain('调试回复：');

  // The open chat is still open after the reload.
  await page.reload();
  await expect(page.getByText('你好，今天过得怎么样？', { exact: true })).toBeVisible();
  await expect(replies.last()).toHaveText(answer);
  await menu('关闭').click();
  await expect(page.locator('#dock-explore')).toBeVisible();
});

/** The scene shows one code for several causes. This names what its page reported, without names, ids or addresses. */
function sceneError(line: string) {
  const pipeline = /^PAGE PIPELINE_FAILED (render|compute) /.exec(line);
  if (pipeline) return `${pipeline[1]} pipeline ${line.includes('Instance dropped') ? 'lost with the WebGPU connection' : 'rejected'}`;
  if (line.startsWith('PAGE DEVICE_LOST ')) return 'device lost';
  const stop = /^UE_RUN ERROR .*"stop":"(browser|gpu|device|site|file)"/.exec(line);
  return stop ? `stopped for the ${stop[1]}` : null;
}

async function apartment(open: () => Promise<void>) {
  const errors = new Set<string>();
  page.on('console', (message) => {
    const error = sceneError(message.text());
    if (error) errors.add(error);
  });
  await open();
  const playable = page.locator('[data-testid=explore-ue][data-state=playable]');
  const failure = page.getByTestId('explore-ue-failed');
  await expect(playable.or(failure)).toBeVisible({ timeout: SCENE_TIMEOUT });
  expect(await failure.count() ? [await failure.getAttribute('data-code'), ...errors].join(', ') : 'playable').toBe('playable');
}

test('the apartment opens and its four panels work', async () => {
  test.setTimeout(SCENE_TIMEOUT + 90_000);
  await apartment(() => page.locator('#dock-explore').click());
  for (const name of ['角色', '背包', '任务', '地图']) {
    await button(name).click();
    const opened = name === '地图' ? page.getByTestId('map-panel') : panel();
    await expect(opened).toBeVisible();
    await opened.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(opened).toHaveCount(0);
  }
});

const story = () => page.getByTestId('adventure-message');
const response = () => page.getByTestId('adventure-response');
const choices = () => page.getByTestId(/^adventure-choice-/);
const words = () => page.getByTestId('adventure-chat-input').locator('input');
const FAILED = /AI (服务|响应).*(请重试|已取消)/;

async function canChoose() {
  await expect(choices()).toHaveCount(3);
  await expect(choices().first()).toBeEnabled();
  await expect(page.getByTestId('adventure-start-error')).toHaveCount(0);
}

/** Says something, or takes the first choice. The player's line appears once the run is accepted. */
async function act(said?: string) {
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
  const line = said ?? await choices().first().innerText();
  const before = await story().count();
  if (said) {
    await words().fill(said);
    await words().press('Enter');
  } else await choices().first().click();
  await expect.poll(() => story().count()).toBeGreaterThan(before);
  return line;
}

/** One whole turn: the check and the story follow the player's line, and three choices come back. */
async function turn(said?: string) {
  await act(said);
  await expect(response().getByText('D20', { exact: false })).toBeVisible();
  await expect(response().getByText(FAILED)).toHaveCount(0);
  await canChoose();
}

test('the painting opens the prologue through its nine pictures', async () => {
  await button('绘画冒险').click();
  await button('开始序章').click();
  await page.waitForURL(path('/intro'));
  for (let picture = 1; picture <= 9; picture++) await page.getByRole('img', { name: `Anify 开场 ${picture}`, exact: true }).click();
  await page.waitForURL(path('/adventure'));
  await expect(story().first()).toBeVisible();
  await canChoose();
});

async function openPanel(name: string) {
  await page.getByTestId('game-top-nav-root').getByRole('button', { name, exact: true }).click();
  await expect(panel()).toBeVisible();
}

async function closePanel() {
  await panel().getByRole('button', { name: '关闭', exact: true }).click();
  await expect(panel()).toHaveCount(0);
}

async function acceptQuest() {
  await openPanel('任务');
  const accept = panel().getByRole('button', { name: '领取', exact: true });
  await expect(accept.last()).toBeVisible();
  // The newest offer comes last. The companion never answered the one of its prologue.
  const offers = await accept.count();
  await accept.last().click();
  await expect(accept).toHaveCount(offers - 1);
  await expect(panel().getByText('进行中', { exact: true }).first()).toBeVisible();
  await closePanel();
}

test('prologue step 1 offers a quest that can be accepted', async () => {
  await turn();
  await acceptQuest();
});

test('prologue steps 2 and 3 give an item and lead to the door', async () => {
  for (let step = 2; step <= 3; step++) await turn();
  await expect(story().getByText('获得道具', { exact: true })).toHaveCount(1);
});

async function openActions() {
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await expect(page.getByTestId('adventure-quick-actions')).toBeVisible();
}

test('prologue steps 4 to 6 each paint the door behind the story', async () => {
  for (let door = 1; door <= 3; door++) {
    await turn();
    await openActions();
    await page.getByTestId('adventure-immersive-mode-toggle').click();
    const painting = page.locator(`[style*="immersive-${door}.png"]`);
    await expect(painting).toBeVisible();
    expect(await painting.evaluate(async (element) => {
      const image = new Image();
      image.src = /url\("(.+?)"\)/.exec(getComputedStyle(element).backgroundImage)![1]!;
      await image.decode();
      return image.naturalWidth;
    })).toBeGreaterThan(0);
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await canChoose();
  }
});

/** Asks for a picture or a video of the story and waits until its card plays or shows it. */
async function remember(kind: 'image' | 'video') {
  await openActions();
  await page.getByTestId(kind === 'image' ? 'adventure-summary-button' : 'adventure-video-button').click();
  const card = response().locator(kind === 'image' ? 'button img' : 'button video').last();
  await expect(card).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => card.evaluate((element) => element instanceof HTMLVideoElement ? element.videoWidth : (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await canChoose();
}

test('prologue step 7 unlocks the video of the story', async () => {
  await turn();
  await remember('video');
});

test('prologue step 8 unlocks the album of the story', async () => {
  await turn();
  await remember('image');
});

async function winBattle() {
  await page.waitForURL(path('/battle'));
  const hint = page.getByTestId('battle-target-hint');
  // Pressing it does nothing while a round is played.
  const attack = page.locator('[data-testid=battle-action-attack]:not(.pointer-events-none)');
  await attack.click();
  await expect(hint).toBeVisible();
  await clickEnemy(page);
  await expect(hint).toHaveCount(0);
  // The enemy stays selected, so every further round is one press.
  const victory = page.getByTestId('battle-victory');
  while (true) {
    await expect(attack).toHaveCount(0);
    await expect(attack.or(victory)).toBeVisible();
    if (await victory.isVisible()) break;
    await attack.click();
  }
  await expect(victory).toContainText(/获得 \d+ 经验、\d+ 金币/);
  await victory.getByTestId('battle-return-adventure').click();
  await page.waitForURL(path('/adventure'));
  // The story waits for the player, who gets one way on.
  await expect(choices()).toHaveText(['继续前进']);
  await expect(choices()).toBeEnabled();
}

test('prologue step 9 is a battle that the player wins', async () => {
  await act();
  await winBattle();
});

test('prologue step 10 ends the story, which stays until the player returns to the apartment', async () => {
  test.setTimeout(SCENE_TIMEOUT + 60_000);
  await apartment(async () => {
    await act();
    const leave = button('回到公寓');
    await expect(leave).toBeVisible();
    await expect(response().getByText('调试回复：', { exact: false })).toBeVisible();
    await leave.click();
    await page.waitForURL(path('/explore'));
  });
});

test('a companion enters the world through the painting and finds its own prologue', async () => {
  await button('绘画冒险').click();
  const entry = page.getByTestId('adventure-entry');
  await expect(entry.getByTestId(/^adventure-entry-world-/).first()).toBeVisible();
  // The story of the player is over, so it can neither go on nor start again.
  await expect(entry.getByTestId(/^adventure-entry-(continue|prologue)$/)).toHaveCount(0);
  await entry.getByTestId('adventure-entry-create').getByRole('textbox').first().fill('小满');
  await entry.getByTestId('adventure-entry-create').getByRole('textbox').last().fill('冷静的向导，说话简短。');
  await page.getByTestId('adventure-entry-create-submit').click();
  await entry.getByTestId(/^adventure-entry-companion-/).filter({ hasText: '小满' }).click();
  await entry.getByTestId(/^adventure-entry-world-/).first().click();
  await page.getByTestId('adventure-entry-enter').click();
  await page.waitForURL(path('/adventure'));
  await expect(page.getByTestId('adventure-companion')).toContainText('小满');
  await canChoose();
});

test('the prologue of the companion can be played as far as its battle', async () => {
  test.setTimeout(150_000);
  for (let step = 1; step <= 8; step++) await turn();
  await act();
  await winBattle();
});

test('a prologue that ends while the player is away leads to the next area', async () => {
  const ended = page.waitForResponse(async (answer) => (
    /\/runs\/[^/]+$/.test(new URL(answer.url()).pathname) && (await answer.json()).status === 'completed'
  ), { timeout: 60_000 });
  // The slow reply leaves time to go. A player who stays reads the ending first, as after the first prologue.
  await act('模拟慢回复');
  await page.goto('/');
  await ended;
  await page.goto('/adventure');
  await page.getByTestId('adventure-destination').getByTestId(/^adventure-destination-(?!leave|empty)/).first().click();
  await expect(story().first()).toBeVisible();
  await canChoose();
});

test('an item of the story lands in the bag', async () => {
  await turn('给我道具');
  const name = await response().getByRole('heading').last().innerText();
  const item = panel().getByTestId(/^inventory-item-/).filter({ hasText: name });
  await openPanel('背包');
  for (const kind of await panel().getByTestId(/^inventory-panel-subtab-/).all()) {
    await kind.click();
    if (await item.count()) break;
  }
  // The companion's prologue may have given the same one before.
  await expect(item.first()).toBeVisible();
  await closePanel();
});

test('a quest of the story can be accepted', async () => {
  await turn('给我任务');
  await acceptQuest();
});

test('the story can be illustrated', async () => { await remember('image'); });

test('a turn that is still running continues after a reload and counts once', async () => {
  await act('模拟慢回复');
  await page.reload();
  await expect(story().getByText('模拟慢回复', { exact: true })).toHaveCount(1);
  // The page waits for the run it finds instead of offering the turn again.
  await expect(words()).toBeDisabled();
  await expect(choices().and(page.locator(':enabled'))).toHaveCount(0);
  await expect(response().getByText('D20', { exact: false })).toBeVisible({ timeout: 45_000 });
  await canChoose();
  await expect(story().getByText('模拟慢回复', { exact: true })).toHaveCount(1);
});

test('a failed turn is explained and the next one works', async () => {
  await act('模拟失败');
  await expect(response().getByText(FAILED)).toBeVisible();
  await expect(words()).toBeEnabled();
  await turn('继续向前');
});

test('the adventure is still there after signing out and in again', async () => {
  const last = await story().last().innerText();
  await signOut();
  await signIn(password);
  await page.waitForURL(path('/'));
  await expect(page.locator('#dock-explore')).toBeVisible();
  await turnOnDebugMode();
  await page.goto('/adventure');
  await expect(story().last()).toHaveText(last);
  await canChoose();
  await turn('继续向前');
});

test('the account signs out', async () => {
  await signOut();
  await page.goto('/settings');
  await page.waitForURL(path('/login'));
});
