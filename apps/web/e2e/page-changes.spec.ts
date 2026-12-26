import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';

test('the story leads back to the battle after the save could not be read', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  let failures = 1;
  await page.route('**/api/v1/player/save', (route) => route.request().method() === 'GET' && failures-- > 0 ? route.abort() : route.fallback());
  await page.goto('/battle');
  await page.getByTestId('battle-return-adventure').click({ timeout: 30_000 });
  await page.getByTestId('adventure-start-retry').click({ timeout: 30_000 });
  await expect(page.getByTestId('battle-enemy-status')).toContainText('Training Wolf');
  await expect(page).toHaveURL(/\/battle/u);
});

test('a battle outside an adventure area opens instead of the map', async ({ page }) => {
  await installGameApiMock(page, { initialSave: { ...createBattleSave(), currentAreaId: 'town' } });
  await page.goto('/?mode=chat');
  await expect(page.getByTestId('chat-input-root').getByRole('textbox')).toBeEnabled({ timeout: 30_000 });
  await page.evaluate(() => history.pushState({}, '', '/adventure'));
  await expect(page.getByTestId('battle-enemy-status')).toContainText('Training Wolf');
  await expect(page).toHaveURL(/\/battle/u);
});
