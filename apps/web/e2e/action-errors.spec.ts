import { expect, test, type Page } from '@playwright/test';
import { clickEnemy } from './fixtures/battle';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave, createBattleSave } from './fixtures/save';
import type { Refusal } from '@/types/engine';

const EQUIPMENT = '/me?cat=character&tab=equipment';
const town = () => createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] });

/** Engine refuses every command that `refused` matches and leaves the save as it is. Its message is for the model only. */
async function refuse(page: Page, refusal: Refusal, save = town(), refused = /./u) {
  const record = createRemoteRecord(save);
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => refused.test(route.request().postDataJSON().command) ? route.fulfill({
    status: 409, contentType: 'application/json',
    body: JSON.stringify({ success: false, refusal, message: 'For the model.', stateChanged: false, data: { record, save: record.game } }),
  }) : route.fallback());
}

async function refuseEquip(page: Page) {
  await refuse(page, { code: 'levelTooLow', itemId: 'iron-sword', required: 5, level: 1 });
  await page.goto(EQUIPMENT);
  const answered = page.waitForResponse('**/api/v1/player/action');
  await page.getByTestId('equipment-equip-iron-sword').click();
  await (await answered).finished();
}

test('an expected rejection keeps the save and is not a global error', async ({ page }) => {
  await refuseEquip(page);
  await expect(page.getByTestId('equipment-equip-iron-sword')).toBeEnabled();
  await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);
});

test('an expected rejection tells the player why', async ({ page }) => {
  await refuseEquip(page);
  await expect(page.getByText('“Iron Sword” requires level 5. You are level 1.')).toBeVisible();

  // The reason leaves once the player acts again.
  await page.unroute('**/api/v1/player/action');
  await installGameApiMock(page, { initialSave: town() });
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');
  await expect(page.getByText('“Iron Sword” requires level 5. You are level 1.')).toHaveCount(0);
});

test('a rejected unequip tells the player why in Chinese, by the name of the item', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'zh' } }, version: 0 })));
  await refuse(page, { code: 'notEquipped', itemId: 'iron-sword' }, createBaseSave({ equippedItems: ['iron-sword'], language: 'zh' }));
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-card-iron-sword').click();
  await page.getByTestId('equipment-unequip-iron-sword').click();
  await expect(page.getByText('“Iron Sword”没有装备着，可能已在其他页面或设备上卸下。')).toBeVisible();
});

test('a rejected drop tells the player why', async ({ page }) => {
  await refuse(page, { code: 'notInInventory', itemId: 'healing-potion' });
  await page.goto('/me?cat=inventory&tab=consumable');
  await page.getByTestId('inventory-drop-healing-potion').click();
  await expect(page.getByText('“Healing Potion” is no longer in your inventory.')).toBeVisible();
});

test('a rejected claim of waiting items tells the player why', async ({ page }) => {
  const save = town();
  await refuse(page, { code: 'inventoryFull' }, { ...save, pendingInventory: [save.inventory[0]!] });
  await page.goto('/me?cat=inventory&tab=consumable');
  await page.getByTestId('inventory-claim').click();
  await expect(page.getByText('Your inventory is full. Make some room before claiming.')).toBeVisible();
});

test('a rejected battle command tells the player why', async ({ page }) => {
  await refuse(page, { code: 'targetGone' }, createBattleSave(), /^battle\.attack/u);
  await page.goto('/battle');
  // The browser draws the 3D scene without a graphics card, and its first frame can hold the page for seconds.
  await page.getByTestId('battle-action-attack').click({ timeout: 30000 });
  await clickEnemy(page);
  await expect(page.getByText('This target can no longer be attacked. Choose another one.')).toBeVisible();
  await expect(page.getByTestId('battle-action-attack')).toBeEnabled();
});

for (const status of [401, 409, 500]) {
  test(`unexpected HTTP ${status} remains a global error`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: town() });
    await page.route('**/api/v1/player/action', route => route.fulfill({
      status, contentType: 'application/json', body: JSON.stringify({ error: 'Unexpected failure' }),
    }));
    await page.goto(EQUIPMENT);
    await page.getByTestId('equipment-equip-iron-sword').click();
    await expect(page.getByText(`HTTP ${status}`, { exact: true })).toBeVisible();
    await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
  });
}

test('action transport failure remains visible', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  await page.route('**/api/v1/player/action', route => route.abort('failed'));
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-equip-iron-sword').click();
  const error = page.getByTestId('global-request-error');
  await expect(error).toContainText('The app could not reach the server.');
  await expect(error).not.toContainText(/Failed to fetch|\/player\/action/u);
});

test('rejected action cannot replace the save with another owner', async ({ page }) => {
  const save = town();
  const record = { ...createRemoteRecord(save), uid: 'different-owner' };
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => route.fulfill({
    status: 409, contentType: 'application/json',
    body: JSON.stringify({ success: false, message: 'Rejected', stateChanged: false, data: { record, save: { ...save, equippedItems: ['iron-sword'] } } }),
  }));
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByText('Engine action response contains an invalid save owner.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
});

test('manual retry after a pre-commit failure equips once and survives reload', async ({ page }) => {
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
  await page.goto(EQUIPMENT);
  const slot = page.getByTestId('equipment-slot-weapon');
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByText('HTTP 503', { exact: true })).toBeVisible();
  await expect(slot).not.toContainText('Iron Sword');
  await page.getByRole('button', { name: 'Dismiss request error' }).click();
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(slot).toContainText('Iron Sword');
  await page.reload();
  await expect(slot).toContainText('Iron Sword');
  expect(attempts).toBe(2);
});
