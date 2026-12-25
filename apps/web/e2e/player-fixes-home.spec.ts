import { expect, test, type Locator } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

test.use({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, launchOptions: { args: ['--mute-audio'] } });

test('a world reset names what it deletes and waits for the confirmation', async ({ page }) => {
  await installGameApiMock(page);
  const deletes: string[] = [];
  page.on('request', (request) => { if (request.method() === 'DELETE') deletes.push(new URL(request.url()).pathname); });
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/u }).tap();
  const reset = page.getByRole('button', { name: 'Reset World', exact: true });
  await reset.tap();
  await expect(page.getByText(/^This immediately deletes your character, inventory, .*page where you create a new character\. This cannot be undone/u)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
  expect(deletes).toEqual([]);

  await reset.tap();
  await page.getByRole('button', { name: 'Confirm', exact: true }).tap();
  await expect(page).toHaveURL(/\/landing$/u);
  expect(deletes).toEqual(['/api/codex/v1/user-data', '/api/v1/player/save']);
});

test('a switch keeps its size beside a long description', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page);
  await page.goto('/settings');
  for (const section of [/Notifications/u, /Developer/u]) {
    await page.getByRole('button', { name: section }).tap();
    const switches = page.getByRole('button', { name: /^Toggle /u });
    await expect(switches.first()).toBeVisible();
    for (const control of await switches.all()) expect(await control.evaluate((element) => (element as HTMLElement).offsetWidth)).toBe(48);
  }
});

test('the language that is already chosen does nothing when it is pressed', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: /Display/u }).tap();
  const languages = page.getByRole('group', { name: 'Language', exact: true });
  await languages.getByRole('button', { name: 'English', exact: true }).tap();
  // The dialog of the other one shows that a press does arrive.
  await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
  await languages.getByRole('button', { name: 'Chinese', exact: true }).tap();
  await expect(page.getByText('Switch Language', { exact: true })).toBeVisible();
  await expect(page.getByText(/resets the world\. This immediately deletes your character, inventory, .*page where you create a new character\. This cannot be undone/u)).toBeVisible();
});

for (const height of [874, 568]) {
  test(`one tap closes the expanded chat on a screen ${height} pixels high`, async ({ page }) => {
    await page.setViewportSize({ width: 402, height });
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
    await page.goto('/?mode=chat');
    const input = page.getByTestId('chat-input-root');
    await expect(input).toBeVisible();
    await page.locator('[data-ui-surface]:has(> * svg.lucide-chevron-up)').tap();
    const close = page.locator('[data-ui-surface]:has(> * svg.lucide-chevron-down) + [data-ui-surface]', { hasText: 'Close' });
    const box = (await close.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await close.tap();
    await expect(input).toHaveCount(0);
    await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  });
}

test('the cross of a panel and of the map can be tapped 44 pixels wide and high', async ({ page }) => {
  await installGameApiMock(page);
  const tappable = (cross: Locator) => cross.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const [left, top] = [x + width / 2 - 22, y + height / 2 - 22];
    return [[1, 22], [43, 22], [22, 1], [22, 43]].every(([right, down]) => element.parentElement!.contains(document.elementFromPoint(left + right!, top + down!)));
  });
  await page.goto('/');
  await page.getByText('Contacts', { exact: true }).locator('..').tap();
  const panel = page.getByTestId('game-overlay-panel');
  const cross = panel.getByRole('button', { name: 'Close', exact: true }).locator('svg');
  await expect.poll(() => tappable(cross)).toBe(true);
  expect((await cross.boundingBox())!.width, 'the drawing keeps its size').toBeCloseTo(14, 0);
  await cross.tap();
  await expect(panel).toHaveCount(0);

  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByTestId('game-top-nav-root').getByRole('button', { name: 'Map' }).tap();
  await expect.poll(() => tappable(page.getByTestId('map-panel-close').locator('svg'))).toBe(true);
});

for (const [locale, stored, title] of [
  ['zh-CN', null, '登录'],
  ['zh-CN', 'en', 'Sign in'],
  ['en-US', 'zh', '登录'],
  ['fr-FR', null, 'Sign in'],
] as const) {
  test.describe(`a ${locale} phone with ${stored ?? 'no'} stored language`, () => {
    test.use({ locale });

    test('opens the login in its language and keeps it after a reload', async ({ page }) => {
      if (stored) await page.addInitScript((language) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language } }, version: 0 })), stored);
      await page.route((url) => url.pathname === '/src/firebase.ts', (route) => route.fulfill({ contentType: 'text/javascript', body: `
        export const auth = { currentUser: null, authStateReady: async () => {}, onAuthStateChanged: (next) => { queueMicrotask(() => next(null)); return () => {}; }, onIdTokenChanged: () => () => {} };
        export const appleProvider = {}, firestore = {}, googleProvider = {}, storage = {};
      ` }));
      await page.goto('/login');
      const submit = page.locator('form button[type=submit]');
      await expect(submit).toHaveText(new RegExp(title, 'iu'));
      await page.reload();
      await expect(submit).toHaveText(new RegExp(title, 'iu'));
    });
  });
}
