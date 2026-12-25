import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';

test.use({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true, launchOptions: { args: ['--mute-audio'] } });

test('a world reset names what it deletes and waits for the confirmation', async ({ page }) => {
  await installGameApiMock(page);
  const deletes: string[] = [];
  page.on('request', (request) => { if (request.method() === 'DELETE') deletes.push(new URL(request.url()).pathname); });
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/u }).tap();
  const reset = page.getByRole('button', { name: 'Reset World', exact: true });
  await reset.tap();
  await expect(page.getByText(/deletes your character, inventory, .*This cannot be undone/u)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
  expect(deletes).toEqual([]);

  await reset.tap();
  await page.getByRole('button', { name: 'Confirm', exact: true }).tap();
  await expect(page).toHaveURL(/\/landing$/u);
  expect(deletes).toEqual(['/api/codex/v1/user-data', '/api/v1/player/save']);
});
