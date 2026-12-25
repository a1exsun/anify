import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';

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
