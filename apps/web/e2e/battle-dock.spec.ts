import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';

test('the battle dock is visible while the portraits load and after they arrive', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  let releasePortraits = () => {};
  const released = new Promise<void>((resolve) => { releasePortraits = resolve; });
  let heldPortraits = 0;
  await page.route('**/assets/characters/**', async (route) => {
    heldPortraits += 1;
    await released;
    await route.continue();
  });

  await page.goto('/battle');
  const dock = page.getByTestId('battle-top-nav-root');
  await expect(dock).toBeAttached();
  await expect.poll(() => heldPortraits).toBeGreaterThan(0);
  await expect(page.locator('canvas')).toBeAttached();
  // The scene needs a moment to ask for its portraits. Without a boundary it then hides the page, dock included.
  await page.waitForTimeout(1_000);
  await expect(dock).toBeVisible();

  releasePortraits();
  await expect(dock).toHaveCSS('opacity', '1');
  await expect(dock).toBeInViewport({ ratio: 1 });
});
