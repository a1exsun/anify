import { expect, type Page } from '@playwright/test';

/** Clicks the enemy inside the 3D scene, as a player does. Its body is drawn below its name and bars. */
export async function clickEnemy(page: Page): Promise<void> {
  const status = page.getByTestId('battle-enemy-status');
  // The browser draws the scene without a graphics card, and its first frame can take seconds.
  await expect(status).toBeInViewport({ ratio: 1, timeout: 30_000 });
  const { x, y, width, height } = (await status.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2 + page.viewportSize()!.height * 0.085);
}
