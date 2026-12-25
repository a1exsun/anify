import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { createRemoteRecord, installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';

const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = (uid: string) => {
  const now = Math.floor(Date.now() / 1000);
  return `${segment({ alg: 'none' })}.${segment({ sub: uid, user_id: uid, iat: now, exp: now + 3600 })}.synthetic`;
};
const uidOf = (token: string) => (JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { sub: string }).sub;

/** Synthetic accounts named by the local part of their email. The Firebase SDK and its session are the real ones. */
async function installAccounts(context: BrowserContext) {
  await context.addInitScript(() => {
    for (const uid of ['player-a', 'player-b']) localStorage.setItem(`anify.intro-completed:${uid}`, '1');
  });
  await context.route('https://identitytoolkit.googleapis.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const body = route.request().postDataJSON() as { email?: string; password?: string; idToken?: string };
    if (pathname.endsWith(':signInWithPassword') && body.password !== 'synthetic') {
      return route.fulfill({ status: 400, json: { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } } });
    }
    if (/:(signInWithPassword|signUp)$/.test(pathname)) {
      const uid = body.email!.split('@')[0];
      return route.fulfill({ json: { localId: uid, email: body.email, idToken: idToken(uid), refreshToken: 'synthetic-refresh', expiresIn: '3600' } });
    }
    if (pathname.endsWith(':lookup')) {
      const uid = uidOf(body.idToken!);
      return route.fulfill({ json: { users: [{ localId: uid, email: `${uid}@example.test`, emailVerified: uid !== 'unverified', providerUserInfo: [] }] } });
    }
    if (pathname.endsWith(':sendOobCode')) return route.fulfill({ json: { email: 'unverified@example.test' } });
    return route.abort();
  });
}

async function openPage(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await installGameApiMock(page);
  const uid = (headers: Record<string, string>) => uidOf(headers.authorization.slice('Bearer '.length));
  await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: {
    initialized: true, record: { ...createRemoteRecord(createBaseSave()), uid: uid(route.request().headers()) },
  } }));
  await page.route(/\/api\/codex\/v1\/messages/, (route) => route.fulfill({ json: {
    messages: [{ id: 'm', runId: 'r', threadId: 'gm:e2e-adventure', role: 'assistant', content: `Story of ${uid(route.request().headers())}.`, createdAt: new Date(0).toISOString() }],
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

test('an unverified email is explained and the form keeps its input', async ({ context }) => {
  const page = await openPage(context, '/login');
  await submit(page, 'unverified@example.test');
  await expect(page.getByText('Please verify your email before signing in.')).toBeVisible();
  await expect(page.locator('input[name="email"]')).toHaveValue('unverified@example.test');
  await expect(page).toHaveURL(/\/login$/);
});

test('a missing page is explained to a signed-out visitor instead of asking for a login', async ({ context }) => {
  const page = await openPage(context, '/missing');
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  await page.getByRole('button', { name: 'Return home' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('a wrong password is explained and the form keeps its input', async ({ context }) => {
  const page = await openPage(context, '/login');
  await submit(page, 'player-a@example.test', 'wrong');
  await expect(page.getByText('Login failed. Please check your email and password.')).toBeVisible();
  await expect(page.locator('input[name="email"]')).toHaveValue('player-a@example.test');
});

test('another account signed in from a second tab gets a fresh session in the first one', async ({ context }) => {
  const page = await openPage(context, '/login');
  await signIn(page, 'player-a@example.test');
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-history')).toContainText('Story of player-a.');
  const draft = page.getByTestId('adventure-chat-input').getByRole('textbox');
  await draft.fill('A draft of player-a');

  const second = await openPage(context, '/login');
  await submit(second, 'player-b@example.test');
  await expect(second).toHaveURL(/:\d+\/$/);

  await expect(page.getByTestId('adventure-history')).toContainText('Story of player-b.');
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
  await second.getByRole('button', { name: 'Log out' }).click();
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
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('input[name="email"]')).toBeVisible();
  await expect(page.getByTestId('debug-mode-badge')).toHaveCount(0);
});
