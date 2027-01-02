import type { APIRequestContext, Page } from '@playwright/test';

import { expect, test } from './local.ts';
import { createPlayer, path } from './player.ts';

// The whole way of a player from the first sentence to the door or the painting, with the real pages of Studio and the fixed replies of the
// local start in place of an AI. The scene is the stand-in.
const KEY = 'synthetic-key-0001';
const shots = process.env.ANIFY_CREATE_SCREENSHOTS;

const doors = (page: Page) => page.frameLocator('[data-testid=explore-ue] iframe');
async function visit(page: Page, name: string) {
  await doors(page).getByRole('button', { name, exact: true }).click();
  await expect(doors(page).getByRole('status')).toHaveText('在房间里');
}

const words = (page: Page) => page.getByPlaceholder('想改哪里，直接说');
const steps = (page: Page) => page.locator('p:has(.lucide-check)');
const say = async (page: Page, text: string) => { await words(page).fill(text); await words(page).press('Enter'); };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** From the page for creating to the settings, where the fixed replies become the AI of the player. */
async function connect(page: Page, origin: string) {
  // Without it the page of the apartment refuses, and the stand-in needs none.
  await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
  await page.goto('/create');
  await expect(page.getByText('先选好由谁来帮你做')).toBeVisible();
  await button(page, '去设置').click();
  await button(page, '自定义地址').click();
  await page.getByLabel('地址', { exact: true }).fill(`${new URL(origin).origin}/__local/models/v1`);
  await page.getByLabel('密钥（没有就空着）').fill(KEY);
  await button(page, '读取模型').click();
  await page.getByRole('combobox', { name: '模型' }).selectOption('fixed-reply');
  await button(page, '保存并使用').click();
}

/** Hands the draft over, and merges it as a maintainer does. */
async function share(page: Page, request: APIRequestContext, shot: (name: string) => Promise<void>) {
  await button(page, '发布').click();
  const panel = createPlayer(page).panel();
  // The names come from Studio and push the switch down.
  await expect(panel.locator('dl')).toBeVisible();
  await expect(panel.getByRole('button', { name: '提交审核', exact: true })).toBeDisabled();
  await panel.getByLabel('署名').fill('旅人');
  await panel.getByRole('switch').or(panel.getByRole('button', { name: /CC BY 4.0/ })).first().click();
  await shot('3-sharing');
  await panel.getByRole('button', { name: '提交审核', exact: true }).click();
  const review = panel.getByRole('link', { name: '看审核进度' });
  await expect(review).toHaveAttribute('href', /\/pull\/\d+$/);
  await shot('4-shared');
  await expect(await request.get(`/__local/merge/${/\d+$/.exec((await review.getAttribute('href'))!)![0]}`, { maxRetries: 1 })).toBeOK();
  await panel.getByRole('button', { name: '关闭' }).last().click();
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

  await go('home');
  await connect(page, origin);
  await page.getByRole('link', { name: '回到创作' }).click();

  await page.getByRole('link', { name: /创作场景/ }).click();
  await page.getByText('街道、广场和小店').click();
  await page.getByRole('button', { name: '开始做场景' }).click();
  await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));
  const draft = new URL(page.url()).pathname.split('/').pop()!;
  await expect(page.getByText('想要一个什么样的场景？')).toBeVisible();
  await expect(button(page, '发布')).toHaveCount(0);

  await test.step('the first sentence, with a reload in the middle', async () => {
    await say(page, '做一间粉色的卧室');
    await expect(steps(page)).toHaveCount(2);
    await shot('1-working');
    await page.reload();
    await expect(page.getByText(/做好了。/)).toBeVisible({ timeout: 60_000 });
    await expect(steps(page)).toHaveCount(4);
    await expect(page.getByText('做一间粉色的卧室')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: '暖暖的卧室' })).toBeVisible();
    await shot('2-built');
  });
  await test.step('the second sentence', async () => {
    await say(page, '灯光再暖一点');
    await expect(steps(page)).toHaveCount(5);
    await expect(page.getByText(/做好了。/)).toHaveCount(2);
  });
  await test.step('into the room and back to the same conversation', async () => {
    await page.getByRole('link', { name: '走进去' }).click();
    await createPlayer(page).apartment(() => page.waitForURL(path('/explore')));
    await expect(doors(page).getByRole('status')).toHaveText('在房间里');
    await doors(page).getByRole('button', { name: '回公寓' }).click();
    await visit(page, '草稿：暖暖的卧室');
    await page.getByTestId('game-top-nav-root').getByRole('button', { name: '返回创作' }).click();
    await page.waitForURL(path(`/create/${draft}`));
    await expect(steps(page)).toHaveCount(5);
  });
  await test.step('sharing', async () => {
    await share(page, request, shot);
  });
  await expect(async () => {
    await page.goto('/create');
    await expect(page.getByText('已发布')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect.poll(() => page.locator('img[src*="preview.jpg"]').evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(100);
  await shot('5-list');
  await createPlayer(page).apartment(() => page.goto('/explore'));
  await visit(page, '暖暖的卧室');
  await doors(page).getByRole('button', { name: '回公寓' }).click();
  await doors(page).getByRole('button', { name: '创作场景' }).click();
  await page.waitForURL(path('/create/scene'));

  expect(leaks, 'the key goes only to the service, and only in a header').toEqual([]);
  expect(said.filter((line) => line.includes(KEY))).toEqual([]);
  // The link that changes the draft ends with a key of its own.
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/\/room\/[\w-]{43}/);
});

/** Chooses the plan in the settings and stays there. */
async function connectChatGPT(page: Page) {
  await page.goto('/settings?section=connection');
  await button(page, 'ChatGPT').click();
  await button(page, '用 ChatGPT 继续').click();
  await button(page, '知道了').click();
  await expect(page.getByText('first@example.com')).toBeVisible();
  await page.getByRole('combobox', { name: '模型' }).selectOption('Fixed Reply');
  await button(page, '测试连接').click();
  await expect(page.getByText('可以用。')).toBeVisible();
  await button(page, '保存并使用').click();
}

/** It ends the plan too, so that the next test finds nobody signed in. */
async function leaveChatGPT(page: Page) {
  await page.goto('/settings?section=connection');
  await button(page, '退出登录').click();
  await expect(button(page, '用 ChatGPT 继续')).toBeVisible();
  await expect(page.getByText('还没有连接')).toBeVisible();
}

test('a player signs in with ChatGPT, builds a room with the plan, and signs out again', async ({ page, go }) => {
  await go('home');
  await connectChatGPT(page);
  await page.goto('/create');
  await page.getByRole('link', { name: /创作场景/ }).click();
  await page.getByText('街道、广场和小店').click();
  await page.getByRole('button', { name: '开始做场景' }).click();
  await expect(page.getByText('正在用 ChatGPT 套餐')).toBeVisible();
  await say(page, '做一间粉色的卧室');
  await expect(page.getByText(/做好了。/)).toBeVisible({ timeout: 60_000 });
  await expect(steps(page)).toHaveCount(4);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/access-|refresh-/);
  await leaveChatGPT(page);
});

test('beside the debug tools the whole window goes to ChatGPT, and the page in the frame shows who is signed in', async ({ page, go, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright waits without end for a page in a frame to come to rest there.');
  await page.setViewportSize({ width: 1280, height: 800 });
  await go('home');
  await page.goto('/settings?section=connection');
  const app = page.frameLocator('iframe[name="anify-page"]');
  await app.getByRole('button', { name: 'ChatGPT', exact: true }).click();
  await app.getByRole('button', { name: '用 ChatGPT 继续' }).click();
  await app.getByRole('button', { name: '知道了' }).click();
  await expect(app.getByText('first@example.com')).toBeInViewport();
  await expect(page.getByTestId('dev-panel')).toBeVisible();
  await app.getByRole('button', { name: '退出登录' }).click();
  await expect(app.getByRole('button', { name: '用 ChatGPT 继续' })).toBeVisible();
});

test('a ChatGPT plan also speaks for a companion, who remembers with a tool, and plays a turn of the adventure', async ({ page, go }) => {
  const runs: { ownModel?: boolean }[] = [];
  const asked: number[] = [];
  page.on('response', (answer) => {
    if (answer.url().endsWith('/v1/runs') && answer.request().method() === 'POST') runs.push(answer.request().postDataJSON());
    if (answer.url().endsWith('/__local/chatgpt/v1/responses')) asked.push(answer.status());
  });
  const player = createPlayer(page, { ownAi: true });
  await go('adventure');
  await connectChatGPT(page);
  await page.getByRole('button', { name: '聊天和冒险也用这个连接' }).click();
  await player.button(/开发/).click();
  await page.getByTestId('debug-mode-switch').click();

  await page.goto('/?mode=chat');
  await expect(page.getByText('正在用 ChatGPT 套餐')).toBeVisible();
  await player.chat('请记住我喜欢雨天');
  expect(await (await player.chat('我喜欢雨天吗？')).innerText()).toContain('我还记得：我喜欢雨天');
  await page.goto('/adventure');
  await player.canChoose();
  await expect(page.getByText('正在用 ChatGPT 套餐')).toBeVisible();
  await player.turn();
  expect(runs).toHaveLength(3);
  for (const run of runs) expect(run).toMatchObject({ ownModel: true });
  // One answer of the plan more than its tools need, and none refused.
  expect(asked.length).toBeGreaterThan(8);
  expect(new Set(asked)).toEqual(new Set([200]));
  await leaveChatGPT(page);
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
    await button('发布').click();
    await expect(panel.getByText('灯九点亮，不等人。')).toBeAttached();
    await panel.getByLabel('署名').fill('旅人');
    await panel.getByRole('switch').or(panel.getByRole('button', { name: /CC BY 4.0/ })).first().click();
    await shot('character-2-sharing');
    await panel.getByRole('button', { name: '提交审核', exact: true }).click();
    const review = panel.getByRole('link', { name: '看审核进度' });
    await expect(review).toHaveAttribute('href', /\/pull\/\d+$/);
    await expect(await request.get(`/__local/merge/${/\d+$/.exec((await review.getAttribute('href'))!)![0]}`, { maxRetries: 1 })).toBeOK();
  });
  await expect(async () => {
    await page.goto('/create');
    await expect(page.getByText('已发布')).toBeVisible({ timeout: 2000 });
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

test('a player writes a world by talking, adds a photo, plays it, comes back, shares it and finds it in the painting', async ({ page, go, origin, request, browserName }) => {
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/world-${name}-${browserName}.png` }); };
  const entry = page.getByTestId('adventure-entry');
  const trial = page.getByRole('link', { name: '试玩' });

  await go('home');
  await connect(page, origin);
  await page.getByRole('link', { name: '回到创作' }).click();
  await page.getByRole('button', { name: /写一个冒险世界/ }).click();
  await page.waitForURL(({ pathname }) => /^\/create\/[\w-]{32}$/.test(pathname));
  const draft = new URL(page.url()).pathname.split('/').pop()!;
  await expect(page.getByText('想要一个什么样的冒险？')).toBeVisible();
  await shot('0-empty');

  await test.step('the first sentence', async () => {
    await say(page, '写一个风停了的山谷');
    await expect(steps(page)).toHaveCount(4);
    await expect(page.getByText(/做好了。/)).toBeVisible();
    await expect(page.getByRole('heading', { name: '风车谷' })).toBeVisible();
    await expect(page.frameLocator('iframe').getByText('老磨').first()).toBeAttached();
    await expect(trial).toBeVisible();
    await shot('1-written');
  });
  await test.step('a photo', async () => {
    await button(page, '加照片').click();
    await shot('2-photos');
    const chooser = page.waitForEvent('filechooser');
    await button(page, '我有权使用，选照片').click();
    await (await chooser).setFiles('public/background.webp');
    await expect(page.getByText('我加了 1 张照片，把它们用到世界里。')).toBeVisible();
    await expect(steps(page)).toHaveCount(5);
    await expect(page.getByText(/做好了。/)).toHaveCount(2);
  });
  await test.step('into the world and back to the same conversation', async () => {
    await trial.click();
    await entry.getByTestId('adventure-entry-character-thera').click();
    await entry.getByTestId('adventure-entry-enter').click();
    await page.waitForURL(path('/adventure'));
    await expect(page.getByRole('button', { name: '无风岭' })).toBeVisible();
    await page.getByTestId('game-top-nav-root').getByRole('button', { name: '返回创作' }).click();
    await page.waitForURL(path(`/create/${draft}`));
    await expect(steps(page)).toHaveCount(5);
    // Leaving the adventure for good leads here too.
    await trial.click();
    await entry.getByTestId('adventure-entry-continue').click();
    await page.waitForURL(path('/adventure'));
    await page.getByTestId('adventure-destination-leave').click();
    await page.waitForURL(path(`/create/${draft}`));
    await expect(steps(page)).toHaveCount(5);
  });
  await test.step('sharing', () => share(page, request, shot));
  await expect(async () => {
    await page.goto('/create');
    await expect(page.getByText('已发布')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await shot('5-list');
  await expect(async () => {
    await page.goto('/explore');
    await button(page, '绘画冒险').click();
    await expect(entry.getByTestId('adventure-entry-world-windmill-valley')).toBeVisible({ timeout: 3000 });
  }).toPass();
});

test('the AI of the player speaks for a companion, at home and in the adventure, and tells the story, also after a reload, until it is switched off', async ({ page, go, origin }) => {
  const leaks: string[] = [];
  const runs: { debug?: boolean; ownModel?: boolean; thread?: { id?: string } }[] = [];
  page.on('request', (sent) => {
    if (!sent.url().includes('/__local/models/') && (sent.url() + (sent.postData() ?? '') + JSON.stringify(sent.headers())).includes(KEY)) leaks.push(new URL(sent.url()).pathname);
    if (sent.method() === 'POST' && sent.url().endsWith('/v1/runs')) runs.push(sent.postDataJSON());
  });
  const player = createPlayer(page, { ownAi: true });
  const own = page.getByRole('button', { name: '聊天和冒险也用这个连接' });
  const talk = async (line: string) => {
    await page.goto('/?mode=chat');
    return (await player.chat(line)).innerText();
  };

  await go('companion');
  await connect(page, origin);
  await own.click();
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await player.button(/开发/).click();
  await page.getByTestId('debug-mode-switch').click();
  await expect(page.getByTestId('debug-mode-badge')).toHaveCount(0);

  await test.step('a companion, who remembers with a tool', async () => { await talk('请记住我喜欢雨天'); });
  await test.step('a turn of the adventure, with a reload in the middle', async () => {
    await page.goto('/adventure');
    await player.canChoose();
    await player.turn();
    await player.act('模拟慢回复');
    await page.reload();
    await expect(player.words()).toBeDisabled();
    await player.answered(60_000);
    await expect(player.story().getByText('模拟慢回复', { exact: true })).toHaveCount(1);
  });
  await test.step('alone with the companion in the adventure, with a reload in the middle and a stop', async () => {
    const open = () => page.locator('span.sr-only').filter({ hasText: /^塞拉$/u }).locator('..').click();
    const said = (line: string) => page.getByText(line, { exact: true });
    const reply = page.getByText('你的话我收到了。');
    await open();
    await player.words().fill('模拟慢回复');
    await player.words().press('Enter');
    await expect(player.button('停止回复')).toBeVisible();
    await page.reload();
    await open();
    await expect(reply).toBeVisible({ timeout: 60_000 });
    await expect(said('模拟慢回复')).toHaveCount(1);
    await expect(player.words()).toBeEnabled();
    await player.words().fill('模拟慢回复');
    await player.words().press('Enter');
    await player.button('停止回复').click();
    await expect(player.words()).toBeEnabled();
    await player.words().fill('你在吗');
    await player.words().press('Enter');
    await expect(reply).toHaveCount(2);
    await page.reload();
    await open();
    await expect(said('你在吗')).toBeVisible();
    await expect(reply).toHaveCount(2);
  });
  expect(runs).toHaveLength(6);
  for (const run of runs) expect(run).toMatchObject({ ownModel: true });
  for (const run of runs.slice(3)) expect(run.thread?.id).toMatch(/^character:thera:[a-z0-9-]+$/);

  await page.goto('/settings');
  await player.button(/创作 AI/).click();
  await own.click();
  await expect(own).toHaveAttribute('aria-pressed', 'false');
  // The local start turns debug mode on again by itself, because no other AI is here.
  expect(await talk('我喜欢雨天吗？')).toContain('我还记得：我喜欢雨天');
  await expect(page.getByText('请记住我喜欢雨天', { exact: true })).toBeVisible();
  await expect(page.getByText('你在吗', { exact: true })).toHaveCount(0);
  expect(runs[6]).toMatchObject({ debug: true });
  expect(runs[6]).not.toHaveProperty('ownModel');
  expect(leaks).toEqual([]);
});
