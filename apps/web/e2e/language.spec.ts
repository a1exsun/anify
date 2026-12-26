import { expect, test } from '@playwright/test';

import { installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

for (const language of ['en', 'zh'] as const) {
  test(`the gallery describes its pictures in ${language}`, async ({ page }) => {
    const wrong = language === 'zh' ? /AI-generated|^Video$|^Close$/ : /\p{Script=Han}/u;
    await page.addInitScript((value) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 })), language);
    await installGameApiMock(page, { initialSave: createBaseSave({ language }) });
    await page.goto('/gallery');
    const pictures = page.locator('section img');
    await expect(pictures).toHaveCount(12);
    for (const picture of await pictures.all()) await expect(picture).toHaveAccessibleName(/^AI[- ]/);
    await pictures.first().click();
    await expect(page.getByRole('button', { name: language === 'zh' ? '关闭' : 'Close', exact: true })).toBeVisible();
    await expect(page.getByText(language === 'zh' ? '视频' : 'Video', { exact: true })).toBeVisible();
    await expect(page.getByAltText(wrong).or(page.getByLabel(wrong)).or(page.locator('main').getByText(wrong))).toHaveCount(0);
  });
}

test('English of the prologue fits a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, {
    codexOutput: `The forest trail opens again.\n[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: 'Wisdom (Perception)', description: '15 vs DC 12 — success.' })}]\n[CHOICES: ["Advance","Observe","Wait"]]`,
    initialSave: createBaseSave({ currentAreaId: 'town' }), introCompleted: false,
    prologue: createAdventureSession({ campaignZero: true, gmThreadId: null }),
  });
  await page.route('**/prologue/*.webp', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>' }));
  await page.goto('/explore');
  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();

  const music = page.getByRole('button', { name: /(Play|Mute) music/ });
  await expectNoLocatorOverlap(page.getByText('1 / 9', { exact: true }), music, 'page and music');
  for (let picture = 1; picture <= 9; picture += 1) await page.getByRole('img', { name: `Anify intro ${picture}`, exact: true }).click();

  // The message comes and goes, so it is measured in one step.
  const [left, right] = await page.getByTestId('adventure-status-overlay').locator('p').first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    return [box.left, box.right];
  });
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(320);
  await page.getByRole('textbox').fill('inspect_tracks');
  await page.getByRole('textbox').press('Enter');
  expect((await page.getByText('D20 Check', { exact: true }).boundingBox())!.height, 'one row').toBeLessThan(40);
});

test('a card of the contacts shows the whole name of a character on a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, { world: { ...e2eWorld, characters: e2eWorld.characters.map((character) => ({ ...character, name: 'Lyra Oravia' })) } });
  await page.goto('/');
  await page.getByText('Contacts', { exact: true }).locator('..').click();
  const name = page.getByTestId('game-overlay-panel').getByText('Lyra Oravia', { exact: true }).first();
  await expect(name).toBeVisible();
  expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});

const AUTHORIZE = `/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'client', redirect_uri: 'http://127.0.0.1:1/callback' })}`;

for (const [locale, stored, title, message, action] of [
  ['zh-CN', null, '授权 Codex', '请先登录 Anify。', '去登录'],
  ['zh-CN', 'en', 'Authorize Codex', 'Sign in to Anify to continue.', 'Sign in to continue'],
  ['en-US', 'zh', '授权 Codex', '请先登录 Anify。', '去登录'],
  ['fr-FR', null, 'Authorize Codex', 'Sign in to Anify to continue.', 'Sign in to continue'],
] as const) {
  test.describe(`a ${locale} browser with ${stored ?? 'no'} stored language`, () => {
    test.use({ locale });

    test('reads the authorization of the Codex plugin in its language', async ({ page }) => {
      if (stored) await page.addInitScript((language) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language } }, version: 0 })), stored);
      await page.goto(AUTHORIZE);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: action, exact: true })).toBeVisible();
      await page.goto('/authorize');
      await expect(page.getByText(title === '授权 Codex' ? '请回到 Codex，重新发起 Anify 授权。' : 'Return to Codex and start a fresh Anify authorization request.', { exact: true })).toBeVisible();
    });
  });
}

for (const [name, emailVerified, status, answer, message] of [
  ['an unverified email', false, 0, {}, '请先验证邮箱，再授权 Codex。'],
  ['an email the server finds unverified', true, 403, { error: 'access_denied', error_description: 'Email verification is required.' }, '请先验证邮箱，再授权 Codex。'],
  ['a busy sign-in service', true, 503, { error: 'temporarily_unavailable', error_description: 'Firebase token refresh is temporarily unavailable.' }, '登录服务繁忙，请稍后再试。'],
  ['any other refusal', true, 400, { error: 'invalid_grant', error_description: 'Firebase refresh token is invalid.' }, '授权 Codex 使用 Anify 失败。'],
] as const) {
  test(`the authorization of the Codex plugin explains ${name} in Chinese`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'zh' } }, version: 0 })));
    await page.route((url) => url.pathname === '/src/firebase.ts', (route) => route.fulfill({ contentType: 'text/javascript', body: `
      const user = { uid: 'synthetic', emailVerified: ${emailVerified}, refreshToken: 'synthetic', getIdToken: async () => 'synthetic' };
      export const auth = { currentUser: user, authStateReady: async () => {}, onAuthStateChanged: (next) => { queueMicrotask(() => next(user)); return () => {}; }, onIdTokenChanged: () => () => {} };
      export const appleProvider = {}, firestore = {}, googleProvider = {}, storage = {};
    ` }));
    const sent: string[] = [];
    await page.route('**/oauth/authorize/complete*', (route) => { sent.push(route.request().method()); return route.fulfill({ status, json: answer }); });
    await page.goto(AUTHORIZE);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(page.getByText('请回到 Codex，重新发起 Anify 授权。', { exact: true })).toBeVisible();
    expect(sent).toEqual(emailVerified ? ['POST'] : []);
  });
}

for (const [language, title, hide, show, reload] of [['en', 'Something went wrong', 'Hide Error', 'Show Error', 'Reload'], ['zh', '出错了', '隐藏错误', '显示错误', '重新加载']] as const) {
  test(`a page that crashes says so in ${language}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 })), language);
    await installGameApiMock(page, { initialSave: createBaseSave({ language }) });
    await page.route('**/src/components/gallery/Gallery.tsx*', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export function Gallery() { throw new Error("Synthetic crash"); }' }));
    await page.goto('/gallery');
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toHaveCSS('color', 'rgb(238, 242, 255)');
    await expect(page.getByText('Synthetic crash', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: hide, exact: true }).click();
    await expect(page.getByText('Synthetic crash', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: show, exact: true })).toBeVisible();
    await page.unroute('**/src/components/gallery/Gallery.tsx*');
    await page.getByRole('button', { name: reload, exact: true }).click();
    await expect(page.locator('section img')).toHaveCount(12);
  });
}

for (const [stored, language, word, wrong] of [['en', 'zh', '通讯录', 'Contacts'], ['zh', 'en', 'Contacts', '通讯录']] as const) {
  test(`a phone that stored ${stored} shows a save in ${language} without a word of ${stored} before it`, async ({ page }) => {
    await page.addInitScript(({ value, text }) => {
      if (!localStorage.getItem('anify-settings')) localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 }));
      new MutationObserver(() => { if (document.body?.innerText.includes(text)) document.documentElement.dataset.flashed = 'true'; })
        .observe(document, { childList: true, characterData: true, subtree: true });
    }, { value: stored, text: wrong });
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language }) });
    // The names of the world come in the language that is asked for.
    const area = (value: string | null) => `Town in ${value}`;
    await page.route('**/api/v1/worlds/*/metadata*', (route) => route.fulfill({ json: {
      ...e2eWorld, realms: [{ ...e2eWorld.realms[0], name: area(new URL(route.request().url()).searchParams.get('language')) }],
    } }));
    let answer = () => {};
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    await page.route('**/api/v1/player/save', async (route) => { await answered; await route.fallback(); });
    const early = page.waitForResponse(/metadata/);
    await page.goto('/');
    // The world has already come in the stored language.
    await early;
    expect((await page.locator('body').innerText()).trim()).toBe('');
    answer();
    await expect(page.getByText(word, { exact: true })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-flashed');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anify-settings')!).state.display.language)).toBe(language);

    await page.evaluate(() => { history.pushState(null, '', '/explore'); });
    await page.getByRole('button', { name: /^(Map|地图)$/ }).click();
    await expect(page.getByTestId('map-panel')).toContainText(area(language));
  });
}

test('a save that never answers does not keep the page away, and its language still comes with a late answer', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: 'zh' }) });
  let answer = () => {};
  const answered = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/v1/player/save', async (route) => { await answered; await route.fallback(); });
  await page.goto('/');
  await expect(page.getByText('Contacts', { exact: true })).toBeVisible();
  answer();
  await expect(page.getByText('通讯录', { exact: true })).toBeVisible();
});
