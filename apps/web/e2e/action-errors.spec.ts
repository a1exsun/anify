import { expect, test } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

const town = () => createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] });

test('expected purchase rejection stays in the shop and preserves balance', async ({ page }) => {
  const save = town();
  const record = createRemoteRecord(save);
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => route.fulfill({
    status: 409, contentType: 'application/json',
    body: JSON.stringify({ success: false, message: 'Inventory has insufficient space.', stateChanged: false, data: { record, save: record.game } }),
  }));
  await page.goto('/explore?world=e2e-world&area=town');
  await page.getByTestId('explore-interact-town-shop').click();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByTestId('shop-panel').getByRole('alert')).toHaveText('Inventory has insufficient space.');
  await expect(page.getByTestId('shop-gold')).toHaveText(String(save.player.gold));
  await expect(page.getByText('HTTP 409', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('shop-buy-healing-potion')).toBeEnabled();
});

for (const status of [401, 409, 500]) {
  test(`unexpected HTTP ${status} remains a global error`, async ({ page }) => {
    const save = town();
    await installGameApiMock(page, { initialSave: save });
    await page.route('**/api/v1/player/action', route => route.fulfill({
      status, contentType: 'application/json', body: JSON.stringify({ error: 'Unexpected failure' }),
    }));
    await page.goto('/explore?world=e2e-world&area=town');
    await page.getByTestId('explore-interact-town-shop').click();
    await page.getByTestId('shop-buy-healing-potion').click();
    await expect(page.getByText(`HTTP ${status}`, { exact: true })).toBeVisible();
    await expect(page.getByTestId('shop-gold')).toHaveText(String(save.player.gold));
  });
}

test('action transport failure remains visible', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  await page.route('**/api/v1/player/action', route => route.abort('failed'));
  await page.goto('/explore?world=e2e-world&area=town');
  await page.getByTestId('explore-interact-town-shop').click();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByText('Failed to fetch', { exact: true })).toBeVisible();
});

test('rejected action cannot replace the save with another owner', async ({ page }) => {
  const save = town();
  const record = { ...createRemoteRecord(save), uid: 'different-owner' };
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => route.fulfill({
    status: 409, contentType: 'application/json',
    body: JSON.stringify({ success: false, message: 'Rejected', stateChanged: false, data: { record, save: { ...save, player: { ...save.player, gold: 999 } } } }),
  }));
  await page.goto('/explore?world=e2e-world&area=town');
  await page.getByTestId('explore-interact-town-shop').click();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByText('Engine action response contains an invalid save owner.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('shop-gold')).toHaveText(String(save.player.gold));
});

test('manual retry after a pre-commit failure purchases once and survives reload', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  let attempts = 0;
  await page.route('**/api/v1/player/action', async route => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporarily unavailable' }) });
      return;
    }
    await route.fallback();
  });
  await page.goto('/explore?world=e2e-world&area=town');
  await page.getByTestId('explore-interact-town-shop').click();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByText('HTTP 503', { exact: true })).toBeVisible();
  await expect(page.getByTestId('shop-gold')).toHaveText('100');
  await page.getByRole('button', { name: 'Dismiss request error' }).click();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByTestId('shop-gold')).toHaveText('90');
  await page.reload();
  await page.getByTestId('explore-interact-town-shop').click();
  await expect(page.getByTestId('shop-gold')).toHaveText('90');
  expect(attempts).toBe(2);
});
