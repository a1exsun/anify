import type { Page } from '@playwright/test';

import { expect, test } from './local.ts';
import { createPlayer, path } from './player.ts';

// The whole way of a player from the first sentence to the door, with the real pages of Studio and the fixed replies of the
// local start in place of an AI. The scene is the stand-in.
const KEY = 'synthetic-key-0001';
const shots = process.env.ANIFY_CREATE_SCREENSHOTS;

const doors = (page: Page) => page.frameLocator('[data-testid=explore-ue] iframe');
async function visit(page: Page, name: string) {
  await doors(page).getByRole('button', { name, exact: true }).click();
  await expect(doors(page).getByRole('status')).toHaveText('在房间里');
}

/** From the page for creating to the settings, where the fixed replies become the AI of the player. */
async function connect(page: Page, origin: string) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/create');
  await expect(page.getByText('先选好由谁来帮你做')).toBeVisible();
  await button('去设置').click();
  await button('自定义地址').click();
  await page.getByLabel('地址', { exact: true }).fill(`${new URL(origin).origin}/__local/models/v1`);
  await page.getByLabel('密钥（没有就空着）').fill(KEY);
  await button('读取模型').click();
  await page.getByRole('combobox', { name: '模型' }).selectOption('fixed-reply');
  await button('保存并使用').click();
}

// Without WebGPU the page of the apartment refuses, and the stand-in needs none.
test.beforeEach(({ page }) => page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); }));

test('a player builds a room by talking, walks in, comes back, shares it and finds it at the door', async ({ page, go, origin, request, browserName }) => {
  if (browserName === 'webkit') await page.setViewportSize({ width: 320, height: 568 });
  const leaks: string[] = [];
  const said: string[] = [];
  page.on('request', (sent) => {
    if ((sent.url() + (sent.postData() ?? '')).includes(KEY) || (!sent.url().includes('/__local/models/') && JSON.stringify(sent.headers()).includes(KEY))) leaks.push(new URL(sent.url()).pathname);
  });
  page.on('console', (message) => said.push(message.text()));
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${browserName}.png` }); };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const words = page.getByPlaceholder('想改哪里，直接说');
  const steps = page.locator('p:has(.lucide-check)');
  const say = async (text: string) => { await words.fill(text); await words.press('Enter'); };

  await go('home');
  await connect(page, origin);
  await page.getByRole('link', { name: '回到创作' }).click();

  await page.getByRole('button', { name: /做一间新房间/ }).click();
  await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));
  const draft = new URL(page.url()).pathname.split('/').pop()!;
  await expect(page.getByText('想要一间什么样的房间？')).toBeVisible();
  await expect(button('交给大家用')).toHaveCount(0);

  await test.step('the first sentence, with a reload in the middle', async () => {
    await say('做一间粉色的卧室');
    await expect(steps).toHaveCount(2);
    await shot('1-working');
    await page.reload();
    await expect(page.getByText(/做好了。/)).toBeVisible({ timeout: 60_000 });
    await expect(steps).toHaveCount(4);
    await expect(page.getByText('做一间粉色的卧室')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: '暖暖的卧室' })).toBeVisible();
    await shot('2-built');
  });
  await test.step('the second sentence', async () => {
    await say('灯光再暖一点');
    await expect(steps).toHaveCount(5);
    await expect(page.getByText(/做好了。/)).toHaveCount(2);
  });
  await test.step('into the room and back to the same conversation', async () => {
    await page.getByRole('link', { name: '走进去' }).click();
    await createPlayer(page).apartment(() => page.waitForURL(path('/explore')));
    await expect(doors(page).getByRole('status')).toHaveText('在房间里');
    await doors(page).getByRole('button', { name: '回公寓' }).click();
    await visit(page, '草稿：暖暖的卧室');
    await page.getByTestId('game-top-nav-root').locator('.lucide-gamepad-2').click();
    await page.waitForURL(path(`/create/${draft}`));
    await expect(steps).toHaveCount(5);
  });
  await test.step('sharing', async () => {
    await button('交给大家用').click();
    const panel = createPlayer(page).panel();
    await expect(panel.getByRole('button', { name: '提交', exact: true })).toBeDisabled();
    await panel.getByLabel('署名').fill('旅人');
    await panel.getByRole('switch').or(panel.getByRole('button', { name: /CC BY 4.0/ })).first().click();
    await shot('3-sharing');
    await panel.getByRole('button', { name: '提交', exact: true }).click();
    const review = panel.getByRole('link', { name: '看审核进度' });
    await expect(review).toHaveAttribute('href', /\/pull\/\d+$/);
    await shot('4-shared');
    await expect(await request.get(`/__local/merge/${/\d+$/.exec((await review.getAttribute('href'))!)![0]}`, { maxRetries: 1 })).toBeOK();
    await panel.getByRole('button', { name: '关闭' }).last().click();
  });
  await expect(async () => {
    await page.goto('/create');
    await expect(page.getByText('已上线')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect.poll(() => page.locator('img[src*="preview.jpg"]').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(100);
  await shot('5-list');
  await createPlayer(page).apartment(() => page.goto('/explore'));
  await visit(page, '暖暖的卧室');
  await doors(page).getByRole('button', { name: '回公寓' }).click();
  await doors(page).getByRole('button', { name: '做一间自己的房间' }).click();
  await page.waitForURL(path('/create'));

  expect(leaks, 'the key goes only to the service, and only in a header').toEqual([]);
  expect(said.filter((line) => line.includes(KEY))).toEqual([]);
  // The link that changes the draft ends with a key of its own.
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/\/room\/[\w-]{43}/);
});

test('a player makes a character by talking, chats with it, shares it, and finds it in the contacts and beside a world that still plays', async ({ page, go, origin, request }) => {
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const player = createPlayer(page);
  const panel = player.panel();
  const steps = page.locator('p:has(.lucide-check)');
  const say = async (text: string) => { const words = page.getByPlaceholder('想改哪里，直接说'); await words.fill(text); await words.press('Enter'); };

  await go('home');
  await connect(page, origin);
  await button(new URL(origin).host).click();
  await page.getByLabel('画图的模型').fill('fixed-figure');
  await page.getByRole('link', { name: '回到创作' }).click();
  await page.getByRole('button', { name: /做一个人物/ }).click();
  await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));

  await test.step('the first sentence makes a card and a portrait', async () => {
    await say('做一个灯塔看守');
    await expect(page.getByText(/做好了。/)).toBeVisible();
    await expect(steps).toHaveText(['改了名片', '画立绘']);
    await expect.poll(() => page.getByAltText('立绘').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBe(1024);
    await shot('character-1-made');
  });
  await test.step('by hand and with another sentence', async () => {
    await button('打开名片').click();
    await panel.getByLabel('名字（中文）').fill('沈小灯');
    await panel.getByRole('button', { name: '关闭' }).click();
    await expect(page.getByRole('heading', { name: '沈小灯' })).toBeVisible();
    await say('见面第一句冷淡一点');
    await expect(steps).toHaveCount(3);
    await expect(page.getByText(/做好了。/)).toHaveCount(2);
  });
  await test.step('a chat with the draft, and a new one after the card has changed', async () => {
    await button('和 TA 聊聊').click();
    await page.waitForURL(path('/'));
    await expect(page.getByTestId('home-draft')).toBeVisible();
    await expect(page.locator('.home-container').getByText('沈小灯', { exact: true }).first()).toBeVisible();
    await expect.poll(() => page.locator('.character-stage img').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBe(1024);
    await expect(page.getByText('灯九点亮，不等人。')).toBeVisible();
    await expect(await player.chat('记住我喜欢热可可')).toContainText('这件事我记住了');
    await shot('character-3-chat');
    await page.getByTestId('home-draft').getByRole('link').click();
    await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));
    await button('打开名片').click();
    await panel.getByLabel('一句话身份（中文）').fill('不肯下班的灯塔看守');
    await panel.getByRole('button', { name: '关闭' }).click();
    await button('和 TA 聊聊').click();
    await page.waitForURL(path('/'));
    await expect(page.getByText('灯九点亮，不等人。')).toBeVisible();
    await player.chat('换了身份还在吗');
    await page.getByTestId('home-draft').getByRole('link').click();
    await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));
  });
  await test.step('sharing', async () => {
    await page.reload();
    await expect(steps).toHaveCount(3);
    await button('交给大家用').click();
    await expect(panel.getByText('灯九点亮，不等人。')).toBeAttached();
    await panel.getByLabel('署名').fill('旅人');
    await panel.getByRole('switch').or(panel.getByRole('button', { name: /CC BY 4.0/ })).first().click();
    await shot('character-2-sharing');
    await panel.getByRole('button', { name: '提交', exact: true }).click();
    const review = panel.getByRole('link', { name: '看审核进度' });
    await expect(review).toHaveAttribute('href', /\/pull\/\d+$/);
    await expect(await request.get(`/__local/merge/${/\d+$/.exec((await review.getAttribute('href'))!)![0]}`, { maxRetries: 1 })).toBeOK();
  });
  await expect(async () => {
    await page.goto('/create');
    await expect(page.getByText('已上线')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(page.getByRole('link', { name: /沈小灯/ })).toBeVisible();
  await expect.poll(() => page.locator('img[src*="portrait.webp"]').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBe(1024);

  await test.step('published, it stands in the contacts and talks', async () => {
    await page.goto('/');
    await player.menu('通讯录').click();
    const card = panel.locator('[data-ui-feedback=glass]').filter({ hasText: '沈小灯' });
    // Waits until the panel stands still.
    await card.click({ trial: true });
    await shot('character-4-contacts');
    await card.click();
    await expect(page.getByTestId('home-draft')).toHaveCount(0);
    await expect(page.locator('.home-container').getByText('沈小灯', { exact: true }).first()).toBeVisible();
    // The chat with the draft was open, and stays open for whoever is chosen.
    await player.chat('你好');
    await shot('character-5-published');
    await player.menu('关闭').click();
  });
  await test.step('the adventure of the world goes on as ever', async () => {
    await page.goto('/explore');
    await button('绘画冒险').click();
    await button('开始序章').click();
    await player.watchOpening();
    await player.turn();
  });
});
