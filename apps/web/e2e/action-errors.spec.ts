import { expect, test, type Page } from '@playwright/test';
import { clickEnemy } from './fixtures/battle';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { storeLanguage } from './fixtures/page';
import { createBaseSave, createBattleSave } from './fixtures/save';
import type { Refusal } from '@/types/engine';

const EQUIPMENT = '/me?cat=character&tab=equipment';
const town = () => createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] });

/** Engine refuses every command that `refused` matches and leaves the save as it is. Its message is for the model only. */
async function refuse(page: Page, refusal: Refusal, save = town(), refused = /./u) {
  const record = createRemoteRecord(save);
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => refused.test(route.request().postDataJSON().command) ? route.fulfill({
    status: 409, json: { success: false, refusal, message: 'For the model.', stateChanged: false, data: { record, save: record.game } },
  }) : route.fallback());
}

async function refuseEquip(page: Page) {
  await refuse(page, { code: 'levelTooLow', itemId: 'iron-sword', required: 5, level: 1 });
  await page.goto(EQUIPMENT);
  const answered = page.waitForResponse('**/api/v1/player/action');
  await page.getByTestId('equipment-equip-iron-sword').click();
  await (await answered).finished();
}

test('an expected rejection keeps the save and tells the player why, without a global error', async ({ page }) => {
  await refuseEquip(page);
  await expect(page.getByText('“Iron Sword” requires level 5. You are level 1.')).toBeVisible();
  await expect(page.getByTestId('equipment-equip-iron-sword')).toBeEnabled();
  await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);

  // The reason leaves once the player acts again.
  await page.unroute('**/api/v1/player/action');
  await installGameApiMock(page, { initialSave: town() });
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');
  await expect(page.getByText('“Iron Sword” requires level 5. You are level 1.')).toHaveCount(0);
});

test('a rejected unequip tells the player why in Chinese, by the name of the item', async ({ page }) => {
  await storeLanguage(page, 'zh');
  await refuse(page, { code: 'notEquipped', itemId: 'iron-sword' }, createBaseSave({ equippedItems: ['iron-sword'], language: 'zh' }));
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-card-iron-sword').click();
  await page.getByTestId('equipment-unequip-iron-sword').click();
  await expect(page.getByText('“Iron Sword”没有装备着，可能已在其他页面或设备上卸下。')).toBeVisible();
});

test('a drop cannot be sent twice before its answer, and a rejected drop or claim of waiting items tells the player why', async ({ page }) => {
  const answer = Promise.withResolvers<void>();
  const save = { ...town(), pendingInventory: [town().inventory[0]!] };
  await refuse(page, { code: 'notInInventory', itemId: 'healing-potion' }, save);
  await page.route('**/api/v1/player/action', async route => { await answer.promise; await route.fallback(); });
  await page.goto('/me?cat=inventory&tab=consumable');
  const drop = page.getByTestId('inventory-drop-healing-potion');
  await drop.click();
  await expect(drop).toBeDisabled();
  answer.resolve();
  await expect(page.getByText('“Healing Potion” is no longer in your inventory.')).toBeVisible();
  await expect(drop).toBeEnabled();

  await refuse(page, { code: 'inventoryFull' }, save);
  await page.getByTestId('inventory-claim').click();
  await expect(page.getByText('Your inventory is full. Make some room before claiming.')).toBeVisible();
});

test('an empty slot offers what fits it, the backpack marks what is worn and shows the gold', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-slot-helm').getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Nothing in your backpack fits this slot.');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('equipment-slot-weapon').getByRole('button').click();
  await dialog.getByTestId('equipment-equip-iron-sword').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');

  await page.getByTestId('me-category-inventory').click();
  await expect(page.getByTestId('inventory-item-iron-sword')).toContainText('Equipped');
  await expect(page.getByTestId('inventory-gold')).toHaveText(/Gold 100$/u);
});

test('a rejected battle command tells the player why', async ({ page }) => {
  await refuse(page, { code: 'targetGone' }, createBattleSave(), /^battle\.attack/u);
  await page.goto('/battle');
  // The browser draws the 3D scene without a graphics card, and its first frame can hold the page for seconds.
  await page.getByTestId('battle-action-attack').click({ timeout: 30000 });
  const hint = page.getByText('Tap an enemy or its name');
  await expect(hint).toBeVisible();
  await clickEnemy(page);
  await expect(page.getByText('This target can no longer be attacked. Choose another one.')).toBeVisible();
  await expect(page.getByTestId('battle-action-attack')).toBeEnabled();
  // The attack is over, so a click that only looks at an enemy does not start another.
  await expect(hint).toHaveCount(0);
});

test('an unexpected HTTP status remains a global error', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  let status = 0;
  await page.route('**/api/v1/player/action', route => route.fulfill({ status, json: { error: 'Unexpected failure' } }));
  await page.goto(EQUIPMENT);
  for (status of [401, 409, 500]) {
    await page.getByTestId('equipment-equip-iron-sword').click();
    await expect(page.getByText(`HTTP ${status}`, { exact: true })).toBeVisible();
    await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
    await page.getByRole('button', { name: 'Dismiss request error' }).click();
  }
});

for (const lost of ['command', 'renewal of the sign-in'] as const) {
  test(`a ${lost} that cannot reach the server says so in the words of the game`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: town() });
    // Engine has done what the command says before its answer is lost.
    await page.route('**/api/v1/player/action', async route => {
      const record = createRemoteRecord({ ...town(), equippedItems: ['iron-sword'] });
      await page.route('**/api/v1/player/save', read => read.fulfill({ json: { initialized: true, record, pending: false, prologue: 'completed' } }));
      await route.abort('failed');
    });
    await page.goto(EQUIPMENT);
    const equip = page.getByTestId('equipment-equip-iron-sword');
    await expect(equip).toBeVisible();
    if (lost !== 'command') await page.evaluate(async (module) => {
      const { e2eUser } = await import(module) as typeof import('@/lib/auth/current-user');
      e2eUser.getIdToken = () => Promise.reject(Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), { code: 'auth/network-request-failed' }));
    }, '/src/lib/auth/current-user.ts');
    await equip.click();
    const error = page.getByTestId('global-request-error');
    await expect(error).toContainText('The app could not reach the server.');
    await expect(error).not.toContainText(/Failed to fetch|Firebase|\/player\/action/u);
    if (lost === 'command') await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');
  });
}

test('rejected action cannot replace the save with another owner', async ({ page }) => {
  const save = town();
  const record = { ...createRemoteRecord(save), uid: 'different-owner' };
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/action', route => route.fulfill({
    status: 409, json: { success: false, message: 'Rejected', stateChanged: false, data: { record, save: { ...save, equippedItems: ['iron-sword'] } } },
  }));
  await page.goto(EQUIPMENT);
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByText('Engine action response contains an invalid save owner.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
});

test('the late answer of an action does not bring back the save of the account that has left', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/api/v1/player/action', async (route) => { await held; await route.fallback(); });
  await page.goto(EQUIPMENT);
  const sent = page.waitForRequest('**/api/v1/player/action');
  await page.getByTestId('equipment-equip-iron-sword').click();
  const action = await sent;
  const cancelled = page.waitForEvent('requestfailed', { predicate: (request) => request === action, timeout: 5000 });
  await page.evaluate(async ([module, record]) => (await import(module)).setRemoteSaveRecord(record),
    ['/src/lib/remote-save-v2.ts', { ...createRemoteRecord(town()), uid: 'next-player' }] as const);
  await cancelled;
  release();
  // Longer than the answer takes.
  await page.waitForTimeout(300);
  expect(await page.evaluate(async (module) => (await import(module)).getRemoteSaveRecord().uid, '/src/lib/remote-save-v2.ts')).toBe('next-player');
  await expect(page.getByTestId('equipment-slot-weapon')).not.toContainText('Iron Sword');
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);
});

test('manual retry after a pre-commit failure equips once and survives reload', async ({ page }) => {
  await installGameApiMock(page, { initialSave: town() });
  const keys: Array<string | undefined> = [];
  await page.route('**/api/v1/player/action', route => (keys.push(route.request().headers()['idempotency-key']) === 1 ? route.fulfill({ status: 503, json: { error: 'Temporarily unavailable' } }) : route.fallback()));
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
  expect(keys).toEqual([expect.any(String), expect.any(String)]);
});

for (const [language, text] of [['en', 'Please verify your email, then sign in again.'], ['zh', '请先验证邮箱，再重新登录。']]) {
  test(`a player without a verified email is told to verify it, in ${language}`, async ({ page }) => {
    const unverified = { status: 403, json: { error: 'EMAIL_NOT_VERIFIED' } };
    await storeLanguage(page, language);
    await installGameApiMock(page, { initialSave: createBaseSave({ language: language as 'en' | 'zh' }) });
    await page.route('**/api/codex/v1/runs', (route) => route.fulfill(unverified));
    await page.goto('/adventure');
    await page.getByTestId('adventure-choice-0').click();
    await expect(page.getByText(text).first()).toBeVisible();

    await page.route('**/api/v1/**', (route) => route.fulfill(unverified));
    await page.goto('/settings');
    await expect(page.getByText(text).first()).toBeVisible();
    await expect(page.getByText('EMAIL_NOT_VERIFIED')).toHaveCount(0);
  });
}
