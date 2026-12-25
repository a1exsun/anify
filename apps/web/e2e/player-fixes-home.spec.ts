import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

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

for (const height of [874, 568]) {
  test(`one tap closes the expanded chat on a screen ${height} pixels high`, async ({ page }) => {
    await page.setViewportSize({ width: 402, height });
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
    await page.goto('/?mode=chat');
    const input = page.getByTestId('chat-input-root');
    await expect(input).toBeVisible();
    await page.locator('[data-ui-surface]:has(> * svg.lucide-chevron-up)').tap();
    const close = page.locator('[data-ui-surface]:has(> * svg.lucide-chevron-down) + [data-ui-surface]', { hasText: 'Close' });
    const box = (await close.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await close.tap();
    await expect(input).toHaveCount(0);
    await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  });
}
