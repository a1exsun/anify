import { expect, test, type Page } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { deletesOf, storeSettings } from './fixtures/page';
import { createBaseSave } from './fixtures/save';

const enableMode = (page: Page) => storeSettings(page, { game: { nsfwEnabled: true } });

async function readMode(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('anify-settings') ?? '{}').state?.game?.nsfwEnabled ?? false);
}

test('turning R18 mode on and off again waits each time for the confirmed world reset and persists after a reload', async ({ page }) => {
  await installGameApiMock(page);
  const deletes = deletesOf(page);
  for (const enabled of [false, true]) {
    const { promise: resetGate, resolve: releaseReset } = Promise.withResolvers<void>();
    await page.route('**/api/v1/player/save', async (route) => {
      if (route.request().method() === 'DELETE') await resetGate;
      await route.fallback();
    });

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Developer' }).click();
    const toggle = page.getByRole('button', { name: 'Toggle Enable R18 Mode', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', String(enabled));
    await toggle.click();
    await expect(page.getByText(/R18 mode resets the world\. This immediately deletes your character, inventory, .*page where you create a new character\. This cannot be undone/u)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(toggle).toHaveAttribute('aria-pressed', String(enabled));
    expect(deletes).toEqual([]);

    await toggle.click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(() => deletes).toEqual(['/api/codex/v1/user-data', '/api/v1/player/save']);
    expect(await readMode(page)).toBe(enabled);
    await expect(toggle).toHaveAttribute('aria-pressed', String(enabled));
    const reloaded = page.waitForEvent('domcontentloaded');
    releaseReset();
    await reloaded;
    await expect(page).toHaveURL(/\/landing/u);
    expect(await readMode(page)).toBe(!enabled);
    await page.reload();
    // Closing a page that still loads takes the browser five seconds.
    await expect(page.getByPlaceholder('Enter your name...')).toBeVisible();
    expect(await readMode(page)).toBe(!enabled);
    if (enabled) break;
    deletes.length = 0;
    await page.getByPlaceholder('Enter your name...').fill('Second life');
    await page.getByRole('button', { name: 'Begin Adventure' }).click();
    await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  }
});

for (const failurePath of ['/api/codex/v1/user-data', '/api/v1/player/save']) {
  test(`R18 mode remains unchanged when resetting ${failurePath} fails`, async ({ page }) => {
    await installGameApiMock(page);
    await enableMode(page);
    await page.route(`**${failurePath}`, async (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback();
      await route.fulfill({ status: 400, json: { error: 'Reset test failure' } });
    });
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Developer' }).click();
    const toggle = page.getByRole('button', { name: 'Toggle Enable R18 Mode', exact: true });
    await toggle.click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Close', exact: true }).last()).toBeVisible();
    expect(await readMode(page)).toBe(true);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/\/settings$/u);
  });
}

test('resetting all settings keeps the language, R18 mode and the world', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ language: 'zh' }) });
  await storeSettings(page, { game: { nsfwEnabled: true }, display: { theme: 'dark', language: 'zh' } });
  const deletes = deletesOf(page);
  await page.goto('/settings');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: /关于$/u }).click();
  await page.getByRole('button', { name: '重置所有设置', exact: true }).click();
  await expect(page.getByText('语言、R18模式和游戏进度保持不变。')).toBeVisible();
  await page.getByRole('button', { name: '确认', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: '重置所有设置', exact: true })).toBeVisible();
  expect(await readMode(page)).toBe(true);
  await expect(page).toHaveURL(/\/settings$/u);
  expect(deletes).toEqual([]);
});

for (const [kind, enabled] of [['gm', true], ['character', false]] as const) {
  test(`${kind} conversation sends its initial R18 preference (${enabled}) with unchanged user input`, async ({ page }) => {
    await installGameApiMock(page, {
      initialSave: createBaseSave(kind === 'character' ? { currentAreaId: 'town', adventure: null } : {}),
    });
    if (enabled) await enableMode(page);
    await page.goto(kind === 'gm' ? '/adventure?world=e2e-world&area=forest' : '/?mode=chat');
    const input = page.getByRole('textbox');
    await expect(input).toBeEnabled();
    const requestPromise = page.waitForRequest((request) => request.method() === 'POST'
      && new URL(request.url()).pathname === '/api/codex/v1/runs');
    await input.fill('Continue our story');
    await input.press('Enter');
    const body = (await requestPromise).postDataJSON();
    expect(body.input).toBe('Continue our story');
    expect(body.nsfwEnabled).toBe(enabled);
    expect(body.plugins.includes('anify-gm')).toBe(kind === 'gm');
  });
}
