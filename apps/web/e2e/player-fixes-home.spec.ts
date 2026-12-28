import { expect, test, type Locator } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeSettings, useFirebaseUser } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

test.use({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, launchOptions: { args: ['--mute-audio'] } });

test('a switch keeps its size beside a long description', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/u }).tap();
  const switches = page.getByRole('button', { name: /^Toggle /u });
  await expect(switches.first()).toBeVisible();
  for (const control of await switches.all()) expect(await control.evaluate((element) => (element as HTMLElement).offsetWidth)).toBe(48);
});

test('the language that is already chosen does nothing when it is pressed', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: /Display/u }).tap();
  const languages = page.getByRole('group', { name: 'Language', exact: true });
  await languages.getByRole('button', { name: 'English', exact: true }).tap();
  // The dialog of the other one shows that a press does arrive.
  await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
  await languages.getByRole('button', { name: '中文', exact: true }).tap();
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

test('an empty chat with somebody who has no greeting invites the player to write, until there is a message', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }), world: { ...e2eWorld, characters: e2eWorld.characters.map((character) => ({ ...character, greeting: '' })) } });
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/codex/v1/messages?**', async (route) => {
    await held;
    await route.fulfill({ json: { messages: [], nextCursor: null } });
  });
  await page.goto('/?mode=chat');
  const hint = page.getByText('Nothing here yet. Say something below to start the chat.');
  await expect(page.getByText('Syncing conversation')).toBeVisible();
  await expect(hint).toHaveCount(0);
  release();
  await expect(hint).toBeVisible();
  await page.getByRole('textbox').fill('Good morning.');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Good morning.', { exact: true })).toBeVisible();
  await expect(hint).toHaveCount(0);
});

test('a screen reader hears what the waveform and the microphone of a voice call do', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.goto('/?mode=voice');
  const input = page.getByTestId('chat-input-root');
  await input.getByRole('button', { name: 'Mute microphone', exact: true }).tap();
  await expect(input.getByRole('button', { name: 'Unmute microphone', exact: true })).toBeVisible();
  await input.getByRole('button', { name: 'Voice Call', exact: true }).tap();
  await expect(page.getByTestId('game-overlay-panel')).toContainText('Feature in Development');
});

test('the cross of a panel and of the map can be tapped 44 pixels wide and high', async ({ page }) => {
  await installGameApiMock(page);
  const tappable = (cross: Locator) => cross.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const [left, top] = [x + width / 2 - 22, y + height / 2 - 22];
    return [[1, 22], [43, 22], [22, 1], [22, 43]].every(([right, down]) => element.parentElement!.contains(document.elementFromPoint(left + right!, top + down!)));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Contacts', exact: true }).tap();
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

// language.spec.ts opens the authorization page in the other combinations.
for (const [locale, stored, title] of [
  ['zh-CN', null, '登录'],
  ['zh-CN', 'en', 'Sign in'],
] as const) {
  test.describe(`a ${locale} phone with ${stored ?? 'no'} stored language`, () => {
    test.use({ locale });

    test('opens the login in its language and keeps it after a reload', async ({ page }) => {
      // What the last account left in the browser: its language stays, its debug mode does not.
      await storeSettings(page, { debugMode: true, ...(stored && { display: { language: stored } }) });
      await useFirebaseUser(page, null);
      await page.route((url) => url.pathname === '/src/lib/e2e-mode.ts', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const isE2EMode = () => false;' }));
      await page.goto('/');
      const submit = page.locator('form button[type=submit]');
      await expect(submit).toHaveText(new RegExp(title, 'iu'));
      await expect(page).toHaveURL(/\/login$/u);
      await expect(page.getByTestId('debug-mode-badge')).toHaveCount(0);
      await page.reload();
      await expect(submit).toHaveText(new RegExp(title, 'iu'));
    });
  });
}
