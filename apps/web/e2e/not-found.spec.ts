import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';

// The last three lie below a layout or a public page and must still show the same page.
for (const path of ['/explore-test', '/admin/missing', '/me/missing', '/login/missing']) {
  test(`${path} says that the page does not exist and leads home`, async ({ page }) => {
    await installGameApiMock(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
    await expect(page.getByTestId('bottom-nav-root')).toHaveCount(0);
    await page.getByRole('button', { name: 'Return home' }).click();
    await expect(page).toHaveURL(/:\d+\/$/u);
    await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  });
}
