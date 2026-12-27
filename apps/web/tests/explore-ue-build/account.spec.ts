import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';

import { createRemoteRecord, installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';
import { claimsOf, idToken, installAccounts } from './accounts.ts';

const uidOf = (token: string) => claimsOf(token).sub;
const bearer = (request: Request) => request.headers().authorization.slice('Bearer '.length);

async function openPage(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await installGameApiMock(page);
  await page.route('**/api/v1/player/save', (route) => {
    const uid = uidOf(bearer(route.request()));
    const save = createBaseSave();
    save.adventure!.choices[0] = `Choice of ${uid}`;
    return route.fulfill({ json: { initialized: true, record: { ...createRemoteRecord(save), uid } } });
  });
  await page.route(/\/api\/codex\/v1\/messages/, (route) => route.fulfill({ json: {
    messages: [{ id: 'm', runId: 'r', threadId: 'gm:e2e-adventure', role: 'assistant', content: `Story of ${uidOf(bearer(route.request()))}.`, createdAt: new Date(0).toISOString() }],
    nextCursor: null,
  } }));
  await page.goto(path);
  return page;
}

async function submit(page: Page, email: string, password = 'synthetic') {
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="password"]').press('Enter');
}

/** Signing in ends with a page load of its own, which gives the page its isolation and would interrupt the next one. */
async function signIn(page: Page, email: string) {
  await submit(page, email);
  await page.waitForFunction(() => crossOriginIsolated);
}

test.beforeEach(async ({ context, request }) => {
  expect((await request.post('/__build', { data: 'new' })).ok()).toBe(true);
  await installAccounts(context);
});

test('the verification email is sent again on request, asking too often is explained, and a verified email then signs in', async ({ context }) => {
  const page = await openPage(context, '/login');
  const resend = page.getByRole('button', { name: 'Resend verification email' });
  await submit(page, 'player-a@example.test', 'INVALID_PASSWORD');
  await expect(page.getByText('Login failed.')).toBeVisible();
  await expect(resend).toHaveCount(0);

  await submit(page, 'unverified@example.test');
  await expect(page.getByText('Please verify your email before signing in.')).toBeVisible();
  await expect(page.locator('input[name="email"]')).toHaveValue('unverified@example.test');
  await expect(page).toHaveURL(/\/login$/);
  const mail = page.waitForRequest(/:sendOobCode/);
  await resend.click();
  expect((await mail).postDataJSON()).toMatchObject({ requestType: 'VERIFY_EMAIL', idToken: expect.any(String), continueUrl: `${new URL(page.url()).origin}/login` });
  await expect(page.getByText('sent to unverified@example.test')).toBeVisible();

  await context.route('**/accounts:sendOobCode?**', (route) => route.fulfill({ status: 400, json: { error: { code: 400, message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } } }));
  await resend.click();
  await expect(page.getByText('Too many attempts. Please try again later.')).toBeVisible();
  await expect(page.getByText('sent to unverified@example.test')).toHaveCount(0);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login$/);

  await submit(page, 'unverified@example.test');
  await expect(resend).toBeVisible();
  await context.route('**/accounts:lookup?**', (route) => route.fulfill({ json: { users: [{ localId: 'unverified', email: 'unverified@example.test', emailVerified: true, providerUserInfo: [] }] } }));
  await resend.click();
  await expect(page).toHaveURL(/\/$/);
});

test('a refused sign-in says why, but never whether the account exists', async ({ context }) => {
  const page = await openPage(context, '/login');
  // The synthetic service answers with the error that is sent as the password.
  for (const [error, message] of [
    ['TOO_MANY_ATTEMPTS_TRY_LATER', 'Too many attempts. Please try again later.'],
    ['EMAIL_NOT_FOUND', 'Login failed. Please check your email and password.'],
    ['USER_DISABLED', 'This account has been disabled.'],
    ['INVALID_PASSWORD', 'Login failed. Please check your email and password.'],
  ]) {
    await submit(page, 'player-a@example.test', error);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(page.locator('input[name="email"]')).toHaveValue('player-a@example.test');
  }
});

test('registration sends the verification email and signs nobody in', async ({ context }) => {
  const page = await openPage(context, '/register');
  const mail = page.waitForRequest(/:sendOobCode/);
  await submit(page, 'unverified@example.test');
  expect((await mail).postDataJSON()).toMatchObject({ requestType: 'VERIFY_EMAIL', idToken: expect.any(String), continueUrl: `${new URL(page.url()).origin}/login` });
  await expect(page.getByText('sent to unverified@example.test')).toBeVisible();
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login$/);
});

test('a forgotten password is reset through the link in the email', async ({ context }) => {
  const page = await openPage(context, '/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  const mail = page.waitForRequest(/:sendOobCode/);
  await page.locator('input[name="email"]').fill(' player-a@example.test ');
  await page.getByRole('button', { name: 'Send reset email' }).click();
  expect((await mail).postDataJSON()).toMatchObject({
    requestType: 'PASSWORD_RESET', email: 'player-a@example.test', continueUrl: `${new URL(page.url()).origin}/login`,
  });
  await expect(page.getByText('Password reset email sent to player-a@example.test.')).toBeVisible();

  const changes: unknown[] = [];
  await page.route(/:resetPassword/, (route) => {
    const body = route.request().postDataJSON() as { oobCode: string; newPassword?: string };
    if (body.newPassword) changes.push(body);
    return body.oobCode === 'good'
      ? route.fulfill({ json: { email: 'player-a@example.test', requestType: 'PASSWORD_RESET' } })
      : route.fulfill({ status: 400, json: { error: { code: 400, message: 'EXPIRED_OOB_CODE' } } });
  });
  await page.goto('/login?oobCode=old');
  await expect(page.getByText('Reset link is invalid or has expired.')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  await page.goto('/login?oobCode=good');
  const reset = async (password: string, repeated: string) => {
    await page.locator('input[name="newPassword"]').fill(password);
    await page.locator('input[name="confirmPassword"]').fill(repeated);
    await page.getByRole('button', { name: 'Reset password' }).click();
  };
  await reset('short', 'short');
  await expect(page.getByText('Password must be at least 6 characters.')).toBeVisible();
  await reset('new-password', 'other-password');
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  expect(changes).toEqual([]);
  await reset('new-password', 'new-password');
  await expect(page).toHaveURL(/\/login$/);
  expect(changes).toEqual([expect.objectContaining({ oobCode: 'good', newPassword: 'new-password' })]);
});

const DRAFT = 'Ab-_'.repeat(8);

for (const [callback, destination] of [['/authorize?state=synthetic', /\/authorize\?state=synthetic$/], ['https://evil.example/authorize', /127\.0\.0\.1:\d+\/$/], [`//evil.example/explore?room=${DRAFT}`, /127\.0\.0\.1:\d+\/$/], [`https://evil.example/explore?room=${DRAFT}`, /127\.0\.0\.1:\d+\/$/]] as const) {
  test(`signing in for ${callback} leads to ${callback.startsWith('/authorize') ? 'it' : 'the home page instead'}`, async ({ context }) => {
    const page = await openPage(context, `/login?oauthCallback=${encodeURIComponent(callback)}`);
    await submit(page, 'player-a@example.test');
    await expect(page).toHaveURL(destination);
  });
}

for (const kind of ['room', 'world']) test(`the link of a ${kind} draft survives the login, and any other ${kind} does not`, async ({ context }) => {
  const page = await openPage(context, `/explore?${kind}=${DRAFT}`);
  await expect(page).toHaveURL(/\/login\?oauthCallback=/);
  await submit(page, 'player-a@example.test');
  await expect(page).toHaveURL((url) => url.pathname + url.search === `/explore?${kind}=${DRAFT}`);

  const other = await (await context.browser()!.newContext()).newPage();
  await installAccounts(other.context());
  await other.goto(new URL(`/explore?${kind}=${DRAFT}x`, page.url()).href);
  await expect(other).toHaveURL(/\/login$/);
  await other.context().close();
});

for (const kind of ['room', 'world']) test(`a new player who opens the link of a ${kind} draft finds the ${kind} after registration, language and name`, async ({ context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, value: {} }));
  const page = await openPage(context, '/login');
  await installGameApiMock(page, { initialized: false });
  await page.route('**/games.json', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { games: [] } }));
  await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [] } }));
  const draft = `https://studio.test/room/${DRAFT}`;
  await page.route(`${draft}/room.json`, (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    schemaVersion: 1, id: 'pink', name: { zh: '粉色房间', en: 'Pink room' }, description: { zh: '粉色', en: 'Pink' }, author: 'Test',
    spawn: { position: [0, 0, 1], yaw: 0 }, model: `${draft}/room.glb`, preview: `${draft}/preview.jpg`,
  } }));

  await page.route(`https://studio.test/world/${DRAFT}/trial`, (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    worldId: 'draft-lamp-1', name: { zh: '灯之世界', en: 'Lamp world' }, description: { zh: '测试', en: 'Test' },
  } }));
  await page.route('**/api/v1/worlds?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/player/companions', (route) => route.fulfill({ json: { companions: [], active: null } }));

  await page.goto(`/explore?${kind}=${DRAFT}`);
  await page.getByRole('link', { name: 'Create one' }).click();
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  const mails: string[] = [];
  page.on('request', (request) => { if (request.url().includes(':sendOobCode')) mails.push((request.postDataJSON() as { continueUrl: string }).continueUrl); });
  await submit(page, 'unverified@example.test');
  await page.getByRole('button', { name: 'I have verified it' }).click();
  await page.reload();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await submit(page, 'unverified@example.test');
  await page.getByRole('button', { name: 'Resend verification email' }).click();
  await expect(page.getByText('sent to unverified@example.test')).toBeVisible();
  const loginUrl = `${new URL(page.url()).origin}/login?oauthCallback=${encodeURIComponent(`/explore?${kind}=${DRAFT}`)}`;
  expect(mails).toEqual([loginUrl, loginUrl]);

  await context.route('**/accounts:lookup?**', (route) => route.fulfill({ json: { users: [{ localId: 'unverified', email: 'unverified@example.test', emailVerified: true, providerUserInfo: [] }] } }));
  await page.goto(mails[0]);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await submit(page, 'unverified@example.test');
  await expect(page).toHaveURL(/\/landing/);

  await page.getByRole('button', { name: /^English/ }).click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByRole('textbox').fill('Tester');
  await page.getByRole('textbox').press('Enter');
  await expect(page).toHaveURL((url) => url.pathname + url.search === `/explore?${kind}=${DRAFT}`);
  if (kind === 'world') await expect(page.getByRole('radio', { name: 'Draft: Lamp world' })).toBeChecked();
  else await expect(page.frameLocator('[data-testid="explore-ue"] iframe').getByRole('button', { name: 'Draft: Pink room' })).toBeVisible();
});

test('a monthly card code is redeemed once for the signed-in player, and a used one is explained', async ({ context }) => {
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  const redeemed: unknown[] = [];
  const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
  await page.route('**/api/account/billing/redeem-code', async (route) => {
    redeemed.push([uidOf(bearer(route.request())), route.request().postDataJSON()]);
    if (redeemed.length > 1) return route.fulfill({ status: 409, json: { code: 'code-used' } });
    await answered;
    return route.fulfill({ json: {} });
  });
  await page.goto('/subscription-plans');
  const code = page.locator('#monthly-card-code');
  await code.fill(' CARD ');
  await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(code).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Redeeming...' })).toBeDisabled();
  answer();
  await expect(page.getByText('Monthly card redeemed.')).toBeVisible();
  expect(redeemed).toEqual([['player-a', { code: 'CARD' }]]);

  await code.fill('CARD');
  await code.press('Enter');
  await expect(page.getByText('This redemption code has already been used.')).toBeVisible();
});

test('the usage table fits a phone, and use without a named feature does not show the model', async ({ context }) => {
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  const event = { costUsd: 0.1, createdAt: '2026-12-25T07:47:07.000Z', direction: 'debit', inputTokens: 1, model: 'internal-model-name', outputTokens: 1, totalTokens: 987_654_321, userId: 'player-a' };
  const spaced = ['adventure_turn_with_a_long_name', 'Adventure story with a picture'];
  const features = [undefined, ...spaced, '冒险故事配图与长篇旁白的生成以及角色对话和战斗结算的完整记录', 'a'.repeat(30)];
  await page.route('**/api/account/usage/events**', (route) => route.fulfill({ json: { items: features.map((feature, id) => ({ ...event, id: String(id), meta: { feature } })), total: features.length } }));
  await page.route('**/api/account/usage/summary**', (route) => route.fulfill({ json: {
    entitlement: { activePeriod: null, monthlyQuotaTokens: 0, monthlyRemainingTokens: 0, monthlyUsedTokens: 0, nextEntitlementStart: null, periods: [], topupRemainingTokens: 0, userId: 'player-a' },
    lifetimeUsedTokens: 2, lifetimeUsedUsd: 0.2, remainingUsd: null, userId: 'player-a',
  } }));
  for (const [language, other] of [['en', 'Other'], ['zh', '其他']] as const) {
    await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: { ...createRemoteRecord(createBaseSave({ language })), uid: 'player-a' } } }));
    for (const width of [320, 390]) {
      const at = `${language} at ${width}px`;
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/token-usage');
      await expect(page.getByRole('cell', { name: other, exact: true })).toBeVisible();
      await expect(page.getByText('internal-model-name')).toHaveCount(0);
      // Nothing leads to a purchase of tokens, which has no payment.
      expect(await page.locator('main a, .app-content a').evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href')))]), at).toEqual(['/adventure', '/subscription-plans']);
      const table = page.getByRole('table');
      expect(await table.evaluate((element) => element.scrollWidth - element.parentElement!.clientWidth), at).toBeLessThanOrEqual(0);
      const broken = await table.evaluate((element, names) => [...element.querySelectorAll('td')]
        .filter((cell) => /^[\d,]+$/.test(cell.innerText) || names.includes(cell.innerText.replaceAll('\u200b', '')))
        .flatMap((cell) => [...cell.firstChild!.textContent!.matchAll(/[a-z]+|[\d,]+/gi)].filter((word) => {
          const range = document.createRange();
          range.setStart(cell.firstChild!, word.index);
          range.setEnd(cell.firstChild!, word.index + word[0].length);
          return new Set([...range.getClientRects()].map(({ top }) => top)).size > 1;
        }).map(String)), spaced);
      expect(broken, `${at}: numbers and words that break in the middle`).toEqual([]);
    }
  }
});

test('a turn starts with a token that outlives it', async ({ context }) => {
  // The longest turn takes 14 minutes, and Engine refuses the writes of an expired token.
  await context.route('https://identitytoolkit.googleapis.com/**/accounts:signInWithPassword?**', (route) => route.fulfill({
    json: { localId: 'player-a', email: 'player-a@example.test', idToken: idToken('player-a', 600), refreshToken: 'synthetic-refresh', expiresIn: '600' },
  }));
  await context.route('https://securetoken.googleapis.com/**', (route) => route.fulfill({
    json: { access_token: idToken('player-a'), refresh_token: 'synthetic-refresh', expires_in: '3600' },
  }));
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  await page.goto('/adventure');
  const run = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/codex/v1/runs'));
  await page.getByTestId('adventure-choice-0').click();
  expect(claimsOf(bearer(await run)).exp - Date.now() / 1000).toBeGreaterThan(15 * 60);
});

test('a missing page is explained to a signed-out visitor instead of asking for a login', async ({ context }) => {
  const page = await openPage(context, '/missing');
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  await page.getByRole('button', { name: 'Return home' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

for (const build of ['old', 'new']) {
  test(`pictures and videos load from our own places only, in the ${build === 'new' ? 'build with' : 'build without'} a scene`, async ({ context, request }) => {
    await request.post('/__build', { data: build });
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const avatar = 'https://firebasestorage.googleapis.com/v0/b/placeholder/o/avatar.png?alt=media';
    const [google, engine, foreign] = ['https://lh3.googleusercontent.com/a/avatar', 'https://assets.test/generated.png', 'https://pictures.test/icon.png'];
    const asked = new Set<string>();
    for (const url of [avatar, google, engine, foreign, 'https://firebasestorage.googleapis.com/v0/b/foreign/o/icon.png']) {
      await context.route(url, (route) => { asked.add(url); return route.fulfill({ contentType: 'image/png', headers: { 'cross-origin-resource-policy': 'cross-origin' }, body: pixel }); });
    }
    await context.route('https://identitytoolkit.googleapis.com/**/accounts:lookup?**', (route) => route.fulfill({
      json: { users: [{ localId: 'player-a', email: 'player-a@example.test', emailVerified: true, photoUrl: avatar, providerUserInfo: [] }] },
    }));
    const page = await openPage(context, '/login');
    const load = (urls: string[]) => page.evaluate((sources) => Promise.all(sources.map((src) => new Promise<boolean>((resolve) => {
      Object.assign(new Image(), { onload: () => resolve(true), onerror: () => resolve(false), src });
    }))), urls);
    const videos = (urls: string[]) => page.evaluate(async (sources) => {
      const refused: string[] = [];
      document.addEventListener('securitypolicyviolation', ({ blockedURI }) => refused.push(blockedURI));
      await Promise.all(sources.map((src) => new Promise((resolve) => { Object.assign(document.createElement('video'), { onerror: resolve, src }); })));
      return refused;
    }, urls);
    const local = ['/background.webp', `data:image/png;base64,${pixel.toString('base64')}`];
    const check = async () => {
      expect(await load([...local, avatar, google, engine])).toEqual([true, true, true, true, true]);
      expect(await load([foreign, 'https://firebasestorage.googleapis.com/v0/b/foreign/o/icon.png'])).toEqual([false, false]);
      expect(await videos(['blob:gone', 'data:video/mp4,', '/r2/gone.mp4', 'https://assets.test/gone.mp4', 'https://pictures.test/gone.mp4'])).toEqual(['https://pictures.test/gone.mp4']);
      expect([...asked].sort()).toEqual([avatar, engine, google].sort());
    };
    await check();

    if (build === 'new') await signIn(page, 'player-a@example.test');
    else {
      await submit(page, 'player-a@example.test');
      await expect(page).toHaveURL(/:\d+\/$/);
    }
    const save = createBaseSave();
    save.inventory = save.inventory.map((entry) => ({ ...entry, icon: foreign }));
    await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: { ...createRemoteRecord(save), uid: 'player-a' } } }));
    await page.goto('/me?cat=inventory&tab=equipment');
    await expect(page.getByText('🧩', { exact: true })).toBeVisible();
    await expect.poll(() => page.locator(`img[src="${avatar}"]`).first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
    await check();
  });
}

test('another account signed in from a second tab gets a fresh session in the first one', async ({ context }) => {
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-history')).toContainText('Story of player-a.');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Choice of player-a');
  const draft = page.getByTestId('adventure-chat-input').getByRole('textbox');
  await draft.fill('A draft of player-a');

  const second = await openPage(context, '/login');
  await submit(second, 'player-b@example.test');
  await expect(second).toHaveURL(/:\d+\/$/);

  await expect(page.getByTestId('adventure-history')).toContainText('Story of player-b.');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Choice of player-b');
  await expect(page.getByText('Story of player-a.')).toHaveCount(0);
  await expect(draft).toHaveValue('');
  await expect(page).toHaveURL(/\/adventure/);
});

test('signing out while the inventory is open leads to a working login page', async ({ context, request }) => {
  // Without a scene the login page stays in the same document, so the open panel is still in memory there.
  await request.post('/__build', { data: 'old' });
  const page = await openPage(context, '/login');
  await submit(page, 'player-a@example.test');
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.goto('/adventure');
  await page.getByRole('button', { name: 'Inventory' }).click();
  await expect(page.getByText('Iron Sword').first()).toBeVisible();

  const second = await openPage(context, '/settings');
  await second.getByRole('button', { name: 'Sign out' }).click();
  await expect(second).toHaveURL(/\/login$/);

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.getByText('Iron Sword')).toHaveCount(0);
});

test('signing out turns debug mode off', async ({ context }) => {
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/ }).click();
  await page.getByTestId('debug-mode-switch').click();
  await page.reload();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.getByTestId('debug-mode-badge')).toHaveCount(0);
});
