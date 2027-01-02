import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

const HOME_WORLD = /\/api\/v1\/worlds\/home\/metadata/u;

const notice = (page: Page) => page.getByTestId('global-request-error');
const retry = (page: Page) => notice(page).getByRole('button', { name: 'Retry', exact: true });
const words = (page: Page) => page.getByTestId('chat-input-root').getByRole('textbox');

async function expectHome(page: Page) {
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator('.character-wrapper img')).toBeVisible();
  await expect(words(page)).toBeEnabled();
}

test('the home page gets its character and its chat back after the world could not be read', async ({ page }) => {
  await installGameApiMock(page);
  let failures = 2;
  await page.route(HOME_WORLD, (route) => failures-- > 0 ? route.abort() : route.fallback());
  await page.goto('/?mode=chat');
  await expect(retry(page)).toBeVisible({ timeout: 30_000 });
  await expect(words(page)).toBeDisabled();
  // The first retry fails as well and leaves the button.
  const failed = page.waitForEvent('requestfailed', (request) => HOME_WORLD.test(request.url()));
  await retry(page).click();
  await failed;
  await retry(page).click();
  await expectHome(page);
});

test('the home page comes back with one press after the whole network was away', async ({ page }) => {
  await installGameApiMock(page);
  let away = true;
  await page.route('**/api/**', (route) => away ? route.abort() : route.fallback());
  await page.goto('/?mode=chat');
  await expect(retry(page)).toBeVisible({ timeout: 30_000 });
  // Other requests fail later than the world and offer nothing to press.
  await page.evaluate(async (path) => {
    const { useGlobalRequestErrorStore } = await import(path) as typeof import('../src/stores/globalRequestErrorStore');
    useGlobalRequestErrorStore.getState().report({ detail: 'later', endpoint: '/other' });
  }, '/src/stores/globalRequestErrorStore.ts');
  away = false;
  await retry(page).click();
  await expectHome(page);
});

test('the next page reads the world again after the notice was closed', async ({ page }) => {
  await installGameApiMock(page);
  let failures = 1;
  await page.route(HOME_WORLD, (route) => failures-- > 0 ? route.abort() : route.fallback());
  await page.goto('/');
  await notice(page).getByRole('button', { name: 'Dismiss request error', exact: true }).click({ timeout: 30_000 });
  await page.getByTestId('bottom-nav-root').locator('a[href="/memories"]').click();
  await expect(page).toHaveURL(/\/memories/u);
  await page.goBack();
  await expect(page.locator('.character-wrapper img')).toBeVisible();
});

for (const left of [false, true]) {
  test(left ? 'a retry for the world of a battle that was left keeps the home page in its own world' : 'a battle goes on after its world could not be read', async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBattleSave() });
    // Only the world of the save knows the enemy.
    await page.route(HOME_WORLD, (route) => route.fulfill({ json: { ...e2eWorld, world: { ...e2eWorld.world, id: 'home-world' }, enemies: [] } }));
    let away = true;
    await page.route('**/api/v1/worlds/e2e-world/metadata*', (route) => away ? route.abort() : route.fallback());
    await page.goto('/?mode=chat');
    await expect(words(page)).toBeEnabled({ timeout: 30_000 });
    await page.evaluate(() => history.pushState({}, '', '/battle'));
    await expect(retry(page)).toBeVisible({ timeout: 30_000 });
    if (left) {
      await page.goBack();
      await expect(words(page)).toBeVisible();
    }
    away = false;
    const answered = page.waitForResponse('**/api/v1/worlds/e2e-world/metadata*');
    await retry(page).click();
    await answered;
    if (left) return expectHome(page);
    await expect(page.getByTestId('battle-enemy-status')).toContainText('Training Wolf');
    await expect(notice(page)).toHaveCount(0);
  });
}
