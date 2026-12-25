import { expect, test, type Page } from '@playwright/test';

// One player walks through Preview from sign-in to sign-out. The tests share the page and stop at the first failure.
// Compare what a model wrote as booleans: a failed comparison of text would print it to a public log.
test.describe.configure({ mode: 'serial' });

const email = process.env.ACCEPTANCE_EMAIL!;
const password = process.env.ACCEPTANCE_PASSWORD!;
if (!email || !password) throw new Error('Set ACCEPTANCE_EMAIL and ACCEPTANCE_PASSWORD.');

let page: Page;
test.beforeAll(async ({ browser }) => { page = await browser.newPage(); });
test.afterAll(async () => { await page.close(); });
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  await page.screenshot({ path: testInfo.outputPath('failure.png'), mask: [page.locator('input'), page.getByText(email.split('@')[0]!)] });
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

test('another character can be chosen on the home page and answers in chat', async () => {
  await menu('通讯录').click();
  const card = panel().locator('[data-ui-feedback=glass]').last();
  const name = (await card.innerText()).trim();
  await card.click();
  await expect(page.locator('.home-container').getByText(name, { exact: true })).toBeVisible();

  await menu('对话').click();
  const input = page.locator('#anify-chat-message');
  await expect(input).toBeEnabled({ timeout: 60_000 });
  const replies = page.locator('p.text-slate-900');
  const before = await replies.count();
  await input.fill('你好，今天过得怎么样？用一句话回答就好。');
  await input.press('Enter');
  await expect.poll(() => replies.count(), { timeout: 180_000 }).toBeGreaterThan(before);
  await expect(input).toBeEnabled({ timeout: 180_000 });
  await expect(page.getByText(/^AI .*(请重试|已取消)/)).toHaveCount(0);
  await menu('关闭').click();
});

/** The scene shows one code for several causes. This names what its page reported, without names, ids or addresses. */
function sceneError(line: string) {
  const pipeline = /^PAGE PIPELINE_FAILED (render|compute) /.exec(line);
  if (pipeline) return `${pipeline[1]} pipeline ${line.includes('Instance dropped') ? 'lost with the WebGPU connection' : 'rejected'}`;
  if (line.startsWith('PAGE DEVICE_LOST ')) return 'device lost';
  const stop = /^UE_RUN ERROR .*"stop":"(browser|gpu|device|site|file)"/.exec(line);
  return stop ? `stopped for the ${stop[1]}` : null;
}

test('the scene opens and its four panels work', async () => {
  const errors = new Set<string>();
  page.on('console', (message) => {
    const error = sceneError(message.text());
    if (error) errors.add(error);
  });
  await page.locator('#dock-explore').click();
  const playable = page.locator('[data-testid=explore-ue][data-state=playable]');
  const failure = page.getByTestId('explore-ue-failed');
  await expect(playable.or(failure)).toBeVisible({ timeout: 240_000 });
  expect(await failure.count() ? [await failure.getAttribute('data-code'), ...errors].join(', ') : 'playable').toBe('playable');
  for (const name of ['角色', '背包', '任务', '地图']) {
    await button(name).click();
    const opened = name === '地图' ? page.getByTestId('map-panel') : panel();
    await expect(opened).toBeVisible();
    await opened.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(opened).toHaveCount(0);
  }
});

const choices = () => page.getByTestId(/^adventure-choice-/);
const story = () => page.getByTestId('adventure-message');
const failed = () => page.getByTestId('adventure-start-error').or(story().filter({ hasText: /AI (服务|响应).*(请重试|已取消)/ }));

/** Waits until the player can choose again; a failed turn ends the wait. */
async function nextChoices(previous?: string) {
  await expect.poll(async () => {
    if (await failed().count()) return 'the model run failed';
    if (await choices().count() !== 3 || !await choices().first().isEnabled()) return 'waiting';
    return (await choices().allInnerTexts()).join() === previous ? 'waiting' : 'ready';
  }, { timeout: 280_000 }).not.toBe('waiting');
  expect(await failed().count(), 'the model run failed').toBe(0);
  return (await choices().allInnerTexts()).join();
}

async function choose() {
  const previous = await nextChoices();
  await choices().first().click();
  await nextChoices(previous);
}

test('the painting opens a new adventure', async () => {
  await button('绘画冒险').click();
  await button('开始序章').click();
  await page.waitForURL(path('/intro'));
  // Nine pictures, each left by one tap.
  await expect(async () => {
    if (path('/intro')(new URL(page.url()))) await page.mouse.click(195, 422);
    expect(new URL(page.url()).pathname).toBe('/adventure');
  }).toPass({ intervals: [1_000], timeout: 60_000 });
  await nextChoices();
});

test('the first choice continues the story', async () => { await choose(); });

test('the adventure continues after a reload', async () => {
  const before = { choices: await nextChoices(), last: await story().last().innerText() };
  await page.reload();
  expect(await nextChoices() === before.choices, 'the same choices').toBe(true);
  expect(await story().last().innerText() === before.last, 'the same last message').toBe(true);
  await choose();
});

test('the account signs out', async () => {
  await page.goto('/settings');
  await button('登出').click();
  await page.waitForURL(path('/login'));
  await page.goto('/settings');
  await page.waitForURL(path('/login'));
});
