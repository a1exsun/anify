import { expect, test } from '@playwright/test';

import { installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { storeLanguage, useFirebaseUser } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

test('English of the prologue fits a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, {
    codexOutput: `The forest trail opens again.\n[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: 'Wisdom (Perception)', description: '15 vs DC 12 — success.' })}]\n[CHOICES: ["Advance","Observe","Wait"]]`,
    initialSave: createBaseSave({ currentAreaId: 'town' }),
    prologue: createAdventureSession({ prologueStep: 0, gmThreadId: null }),
  });
  await page.route('**/opening/*.webp', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>' }));
  await page.goto('/explore');
  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();

  const music = page.getByRole('button', { name: 'Turn on sound' });
  await expectNoLocatorOverlap(page.getByText('1 / 2', { exact: true }), music, 'page and music');
  for (const [index, { text }] of e2eWorld.world.prologue.pictures.entries()) {
    await expect(page.getByText(`${index + 1} / 2`, { exact: true })).toBeVisible();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
    // A player need not wait until a picture has faded in, and each click still goes on by one.
    await page.mouse.click(160, 200);
  }

  // The message comes and goes, so it is measured in one step.
  const [left, right] = await page.getByTestId('adventure-status-overlay').locator('p').first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    return [box.left, box.right];
  });
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(320);
  await page.getByRole('textbox').fill('inspect_tracks');
  await page.getByRole('textbox').press('Enter');
  // The card of the running turn gives way to the one of the message when the turn ends, so only that one stays to be measured.
  expect((await page.getByTestId('adventure-message').getByText('D20 Check', { exact: true }).boundingBox())!.height, 'one row').toBeLessThan(40);
});

test('a card of the contacts shows the whole name of a character on a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, { world: { ...e2eWorld, characters: e2eWorld.characters.map((character) => ({ ...character, name: 'Lyra Oravia' })) } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Contacts', exact: true }).click();
  const name = page.getByTestId('game-overlay-panel').getByText('Lyra Oravia', { exact: true }).first();
  await expect(name).toBeVisible();
  expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});

const AUTHORIZE = `/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'client', redirect_uri: 'http://127.0.0.1:1/callback' })}`;

for (const [locale, stored, title, message, action] of [
  ['zh-CN', null, '授权访问 Anify', '请先登录 Anify。', '去登录'],
  ['zh-CN', 'en', 'Allow access to Anify', 'Sign in to Anify to continue.', 'Sign in to continue'],
  ['fr-FR', null, 'Allow access to Anify', 'Sign in to Anify to continue.', 'Sign in to continue'],
] as const) {
  test.describe(`a ${locale} browser with ${stored ?? 'no'} stored language`, () => {
    test.use({ locale });

    test('reads the authorization of the Codex plugin in its language', async ({ page }) => {
      if (stored) await storeLanguage(page, stored);
      await page.goto(AUTHORIZE);
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: action, exact: true })).toBeVisible();
      await page.goto('/authorize');
      await expect(page.getByText(title === '授权访问 Anify' ? '请回到刚才的程序，重新发起 Anify 授权。' : 'Return to the program you came from and start a fresh Anify authorization request.', { exact: true })).toBeVisible();
    });
  });
}

for (const emailVerified of [false, true]) {
  test(`the authorization of the Codex plugin explains ${emailVerified ? 'each refusal of the server' : 'an unverified email'} in Chinese`, async ({ page }) => {
    await storeLanguage(page, 'zh');
    await useFirebaseUser(page, { emailVerified });
    let sent: string[] = [];
    let answer = { status: 0, json: {} };
    await page.route('**/oauth/authorize/complete*', (route) => { sent.push(route.request().method()); return route.fulfill(answer); });
    await page.route('**/oauth/authorize/client*', (route) => route.fulfill({ json: { name: 'Codex' } }));
    for (const [status, error, error_description, message] of emailVerified ? [
      [403, 'access_denied', 'Email verification is required.', '请先验证邮箱，再授权。'],
      [503, 'temporarily_unavailable', 'Firebase token refresh is temporarily unavailable.', '登录服务繁忙，请稍后再试。'],
      [400, 'invalid_grant', 'Firebase refresh token is invalid.', '授权失败。'],
    ] as const : [[0, '', '', '请先验证邮箱，再授权。']] as const) {
      answer = { status, json: { error, error_description } };
      sent = [];
      await page.goto(AUTHORIZE);
      if (emailVerified) await page.getByRole('button', { name: '允许', exact: true }).click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(page.getByText('请回到刚才的程序，重新发起 Anify 授权。', { exact: true })).toBeVisible();
      expect(sent).toEqual(emailVerified ? ['POST'] : []);
    }
  });
}

for (const [language, allow, cancel, read] of [
  ['en', 'Allow', 'Cancel', 'Read your save, adventures and character memories'], ['zh', '允许', '取消', '读取你的存档、冒险和角色记忆'],
] as const) {
  test(`a program gets access only after the player has read who asks for what and allows it, in ${language}`, async ({ page }) => {
    const name = `Codex <b>${'x'.repeat(74)}`;
    const callback = 'http://127.0.0.1:1/callback';
    const address = `/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'client', redirect_uri: callback, state: 's&1' })}`;
    await page.setViewportSize({ width: 320, height: 568 });
    await storeLanguage(page, language);
    await useFirebaseUser(page, { email: 'a.player.with.a.long.address@example.test', emailVerified: true });
    await page.route('**/oauth/authorize/client*', (route) => route.fulfill({ json: { name } }));
    let granted = 0;
    await page.route('**/oauth/authorize/complete*', (route) => { granted += 1; return route.fulfill({ json: { redirectTo: `${callback}?code=synthetic` } }); });
    await page.route(`${callback}*`, (route) => route.fulfill({ contentType: 'text/html', body: 'done' }));

    await page.goto(address);
    for (const text of [name, 'a.player.with.a.long.address@example.test', read, callback]) await expect(page.getByText(text)).toBeVisible();
    for (const button of [allow, cancel]) {
      const locator = page.getByRole('button', { name: button, exact: true });
      await locator.scrollIntoViewIfNeeded();
      const box = (await locator.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(granted).toBe(0);
    await page.getByRole('button', { name: cancel, exact: true }).click();
    await expect(page).toHaveURL(`${callback}?error=access_denied&state=s%261`);
    expect(granted).toBe(0);

    await page.goto(address);
    await page.getByRole('button', { name: allow, exact: true }).click();
    await expect(page).toHaveURL(`${callback}?code=synthetic`);
    expect(granted).toBe(1);
  });
}

test('the authorization page says whether a program wants to play, to build or both', async ({ page }) => {
  await storeLanguage(page, 'zh');
  await useFirebaseUser(page, { emailVerified: true });
  await page.route('**/oauth/authorize/client*', (route) => route.fulfill({ json: { name: 'Codex' } }));
  const [play, build] = ['替你进行游戏，并修改存档和记忆', '替你造房间和世界，并修改你的草稿'];
  // The path alone decides, as it does for the token.
  for (const [resource, shown, hidden] of [['/studio/mcp', build, play], ['/mcp', play, build], ['/mcp?/studio/mcp', play, build]]) {
    await page.goto(`${AUTHORIZE}&resource=${encodeURIComponent(`https://anify.test${resource}`)}`);
    await expect(page.getByText(shown, { exact: true })).toBeVisible();
    await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);
  }
  // Its token opens both.
  for (const resource of ['', '&resource=https%3A%2F%2Fanify.test', '&resource=https%3A%2F%2Fanify.test%2Fmcp&resource=https%3A%2F%2Fanify.test%2Fstudio%2Fmcp']) {
    await page.goto(AUTHORIZE + resource);
    for (const text of [play, build]) await expect(page.getByText(text, { exact: true })).toBeVisible();
    await expect(page.getByText('允许后 30 天内有效', { exact: true })).toHaveCount(1);
  }
});

test('a program gets its state back exactly as it was, also after the login', async ({ page }) => {
  const callback = 'http://127.0.0.1:1/callback';
  await page.route('**/oauth/authorize/client*', (route) => route.fulfill({ json: { name: 'Codex' } }));
  await page.route(`${callback}*`, (route) => route.fulfill({ contentType: 'text/html', body: 'done' }));
  const states = ['123', '1e5', '007', 'true', '{"a": 1}', '"x"', 'a+b/c==', ' é&=#'];
  for (const state of states) {
    await page.goto(`${AUTHORIZE}&${new URLSearchParams({ state })}`);
    const login = new URL((await page.getByRole('link', { name: 'Sign in to continue' }).getAttribute('href'))!, page.url());
    expect(new URL(login.searchParams.get('oauthCallback')!, page.url()).searchParams.get('state')).toBe(state);
  }
  await useFirebaseUser(page, { emailVerified: true });
  for (const state of states) {
    await page.goto(`${AUTHORIZE}&${new URLSearchParams({ state })}`);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page).toHaveURL((url) => url.href.startsWith(callback) && url.searchParams.get('state') === state);
  }
});

test('the authorization page asks nothing inside a page of another site', async ({ page }) => {
  await useFirebaseUser(page, { emailVerified: true });
  await page.route('**/frame', (route) => route.fulfill({ contentType: 'text/html', body: `<iframe src="${AUTHORIZE.replaceAll('&', '&amp;')}"></iframe>` }));
  // The browser refuses the frame because of this header. The page also protects itself without it.
  await page.route('**/authorize?**', async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    delete headers['content-security-policy'];
    await route.fulfill({ response, headers });
  });
  await page.goto('/frame');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByText('This Anify authorization request is invalid.')).toBeVisible();
  await expect(frame.getByRole('button', { name: 'Allow' })).toHaveCount(0);
});

for (const [language, title, hide, show, reload] of [['en', 'Something went wrong', 'Hide Error', 'Show Error', 'Reload'], ['zh', '出错了', '隐藏错误', '显示错误', '重新加载']] as const) {
  test(`a page that crashes says so in ${language}`, async ({ page }) => {
    await storeLanguage(page, language);
    await installGameApiMock(page, { initialSave: createBaseSave({ language }) });
    await page.route('**/src/components/account/BillingPlans.tsx*', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export function BillingPlans() { throw new Error("Synthetic crash"); }' }));
    // The status bar and the camera of a phone, over a page as narrow as the smallest one.
    await page.setViewportSize({ width: 320, height: 640 });
    await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59 } });
    await page.goto('/subscription-plans');
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    expect((await page.getByText(title, { exact: true }).boundingBox())!.y).toBeGreaterThanOrEqual(59);
    for (const name of [hide, reload]) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(59);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    await expect(page.getByText(title, { exact: true })).toHaveCSS('color', 'rgb(238, 242, 255)');
    await expect(page.getByText('Synthetic crash', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: hide, exact: true }).click();
    await expect(page.getByText('Synthetic crash', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: show, exact: true })).toBeVisible();
    await page.unroute('**/src/components/account/BillingPlans.tsx*');
    await page.getByRole('button', { name: reload, exact: true }).click();
    await expect(page.locator('h1')).toBeVisible();
  });
}

for (const [stored, language, word, wrong] of [['en', 'zh', '通讯录', 'Contacts'], ['zh', 'en', 'Contacts', '通讯录']] as const) {
  test(`a phone that stored ${stored} shows a save in ${language} without a word of ${stored} before it`, async ({ page }) => {
    await storeLanguage(page, stored);
    await page.addInitScript((text) => {
      new MutationObserver(() => { if (document.querySelector(`[aria-label="${text}"]`)) document.documentElement.dataset.flashed = 'true'; })
        .observe(document, { attributeFilter: ['aria-label'], childList: true, subtree: true });
    }, wrong);
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language }) });
    // The names of the world come in the language that is asked for.
    const area = (value: string | null) => `Town in ${value}`;
    await page.route('**/api/v1/worlds/*/metadata*', (route) => route.fulfill({ json: {
      ...e2eWorld, realms: [], world: { ...e2eWorld.world, name: area(new URL(route.request().url()).searchParams.get('language')) },
    } }));
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    await page.route('**/api/v1/player/save', async (route) => { await answered; await route.fallback(); });
    const early = page.waitForResponse(/metadata/);
    await page.goto('/');
    // The world has already come in the stored language.
    await early;
    expect((await page.locator('body').innerText()).trim()).toBe('');
    answer();
    await expect(page.getByRole('button', { name: word, exact: true })).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-flashed');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anify-settings')!).state.display.language)).toBe(language);

    await page.evaluate(() => { history.pushState(null, '', '/explore'); });
    await page.getByRole('button', { name: /^(Map|地图)$/ }).click();
    await expect(page.getByTestId('map-panel')).toContainText(area(language));
  });
}

test('a save that never answers does not keep the page away, and its language still comes with a late answer', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: 'zh' }) });
  const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
  await page.route('**/api/v1/player/save', async (route) => { await answered; await route.fallback(); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Contacts', exact: true })).toBeVisible();
  answer();
  await expect(page.getByRole('button', { name: '通讯录', exact: true })).toBeVisible();
});
