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

test('a player builds a room by talking, walks in, comes back, shares it and finds it at the door', async ({ page, go, origin, request, browserName }) => {
  // Without it the page of the apartment refuses, and the stand-in needs none.
  await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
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
  await page.goto('/create');
  await expect(page.getByText('先选好由谁来帮你做')).toBeVisible();
  await button('去设置').click();
  await button('自定义地址').click();
  await page.getByLabel('地址', { exact: true }).fill(`${new URL(origin).origin}/__local/models/v1`);
  await page.getByLabel('密钥（没有就空着）').fill(KEY);
  await button('读取模型').click();
  await page.getByRole('combobox', { name: '模型' }).selectOption('fixed-reply');
  await button('保存并使用').click();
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
