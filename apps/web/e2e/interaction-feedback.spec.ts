import { expect, test, type Page } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';

const feedback = (page: Page) => page.getByTestId('ui-interaction-feedback');
const frame = (page: Page) => feedback(page).locator(':scope > div');
const opacity = (page: Page) => frame(page).evaluate(element => Number(getComputedStyle(element).opacity));

/** The animation lasts half a second, so stop the clock of the page inside it: a slow machine could miss it otherwise. */
async function expectGlow(page: Page, act: () => Promise<void>) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await act();
  await page.clock.runFor(150);
  expect(await opacity(page)).toBeGreaterThan(0);
}

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await installGameApiMock(page);
  await page.route('**/api/v1/home/scenes?*', route => route.fulfill({ json: { scenes: [] } }));
});

test('native buttons and keyboard activation share feedback without changing tab actions or hit targets', async ({ page }) => {
  await page.goto('/me');
  const inventory = page.getByTestId('me-category-inventory');
  await expectGlow(page, () => inventory.click());
  await expect(page.getByTestId('inventory-tab')).toBeVisible();
  await expect(feedback(page)).toHaveCSS('pointer-events', 'none');
  const controlBox = await inventory.boundingBox();
  const effectBox = await feedback(page).boundingBox();
  expect(Math.abs(controlBox!.width - effectBox!.width)).toBeLessThan(1);
  expect(Math.abs(controlBox!.height - effectBox!.height)).toBeLessThan(1);
  await page.clock.resume();
  await expect(frame(page)).toHaveCSS('opacity', '0');
  await expectGlow(page, () => page.getByTestId('me-category-character').press('Enter'));
  await expect(page.getByTestId('me-subtab-character-equipment')).toBeVisible();
});

test('portal controls animate once while dedicated dock and chat animations stay independent', async ({ page }) => {
  await page.goto('/adventure');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await expect(frame(page)).toHaveCSS('opacity', '0');
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-backpack').click();
  // The panel grows while it opens, and with it the tab that is measured below.
  await expect(page.getByTestId('game-overlay-panel')).toHaveCSS('transform', 'none');
  await expect(frame(page)).toHaveCSS('opacity', '0');
  const tab = page.getByTestId('inventory-panel-subtab-consumable');
  await expectGlow(page, () => tab.locator('span').last().click());
  await expect(page.getByTestId('inventory-use-healing-potion')).toBeVisible();
  expect(await feedback(page).count()).toBe(1);
  expect(Math.abs((await tab.boundingBox())!.width - (await feedback(page).boundingBox())!.width)).toBeLessThan(1);
});

test('disabled controls and text inputs do not animate; scrolling, resizing and route changes cancel feedback', async ({ page }) => {
  await page.goto('/me');
  const inventory = page.getByTestId('me-category-inventory');
  await inventory.evaluate((element: HTMLButtonElement) => { element.disabled = true; });
  await inventory.dispatchEvent('click');
  await expect(frame(page)).toHaveCSS('opacity', '0');
  await inventory.evaluate((element: HTMLButtonElement) => { element.disabled = false; });
  await expectGlow(page, () => inventory.click());
  await inventory.evaluate(element => element.dispatchEvent(new Event('scroll')));
  await expect(frame(page)).toHaveCSS('opacity', '0');
  await expectGlow(page, () => page.getByTestId('me-category-character').click());
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(feedback(page)).toHaveCSS('display', 'none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectGlow(page, () => page.getByTestId('me-category-inventory').click());
  await page.clock.resume();
  await page.getByTestId('bottom-nav-root').locator('a[href="/settings"]').click();
  await expect(page).toHaveURL(/\/settings$/u);
  await expect(frame(page)).toHaveCSS('opacity', '0');
  await page.goto('/adventure');
  await page.getByRole('textbox').click();
  await expect(frame(page)).toHaveCSS('opacity', '0');
});

test('reduced motion uses a stationary glow and disables the sweep, including after a preference change', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/me');
  await expectGlow(page, () => page.getByTestId('me-category-inventory').click());
  await expect(feedback(page)).toHaveAttribute('data-feedback-style', 'subtle');
  await expect(frame(page).locator(':scope > div')).toHaveCSS('visibility', 'hidden');
  expect(await frame(page).evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a)).toBe(1);
  await page.clock.resume();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByTestId('me-category-character').click();
  await expect(feedback(page)).toHaveAttribute('data-feedback-style', 'glass');
  await expect(frame(page).locator(':scope > div')).toHaveCSS('visibility', 'visible');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(frame(page)).toHaveCSS('opacity', '0');
});
