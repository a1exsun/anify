import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { expectLocatorInViewport } from './mobile-layout-assertions';

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('every tab of the inventory and of the character is in view', async ({ page }) => {
      await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
      for (const [category, tabs] of [['inventory', ['equipment', 'consumable', 'material', 'other']], ['character', ['stats', 'equipment', 'grimoire']]] as const) {
        await page.goto(`/me?cat=${category}&tab=${tabs.at(-1)}`);
        for (const tab of tabs) await expectLocatorInViewport(page.getByTestId(`me-subtab-${category}-${tab}`), tab);
      }
    });

    test('every tab of the inventory panel is in view', async ({ page }) => {
      await installGameApiMock(page);
      await page.goto('/adventure');
      await page.getByRole('button', { name: 'Inventory' }).click();
      const panel = page.getByTestId('game-overlay-panel');
      for (const tab of ['equipment', 'consumable', 'material', 'other']) {
        await expect(panel.getByTestId(`inventory-panel-subtab-${tab}`)).toBeInViewport({ ratio: 1 });
      }
    });
  });
}

test('a new player sees how long a name can be once it is reached', async ({ page }) => {
  await installGameApiMock(page, { initialized: false });
  await page.goto('/landing');
  await page.getByRole('button', { name: /English/ }).press('Enter');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  const name = page.getByPlaceholder('Enter your name...');
  await name.pressSequentially('Maximiliana Thunder');
  const limit = page.getByText('A name can have up to 20 characters.');
  await expect(limit).toHaveCount(0);
  await name.pressSequentially('bottom');
  await expect(limit).toBeVisible();
});
