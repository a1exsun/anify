import { expect, type Locator, type Page } from '@playwright/test';

async function boundsOf(locator: Locator, label: string) {
  await expect(locator, `${label} is visible`).toBeVisible();
  return (await locator.boundingBox())!;
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    bodyScrollWidth: document.body?.scrollWidth ?? 0,
    clientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
  }));

  expect(widths.bodyScrollWidth, 'body scroll width').toBeLessThanOrEqual(widths.clientWidth + 1);
  expect(widths.documentScrollWidth, 'document scroll width').toBeLessThanOrEqual(widths.clientWidth + 1);
}

export async function expectLocatorInViewport(locator: Locator, label: string): Promise<void> {
  await expect(async () => {
    const box = await boundsOf(locator, label);
    const viewport = locator.page().viewportSize()!;
    expect(box.x, `${label} left edge`).toBeGreaterThanOrEqual(-1);
    expect(box.y, `${label} top edge`).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, `${label} right edge`).toBeLessThanOrEqual(viewport.width + 1);
    expect(box.y + box.height, `${label} bottom edge`).toBeLessThanOrEqual(viewport.height + 1);
    // Also the first page on a cold, slow machine has to show and come to rest in this time.
  }).toPass({ timeout: 30_000 });
}

export async function expectNoLocatorOverlap(first: Locator, second: Locator, label: string): Promise<void> {
  const firstBox = await boundsOf(first, `${label} first locator`);
  const secondBox = await boundsOf(second, `${label} second locator`);

  const overlapsHorizontally = Math.max(firstBox.x, secondBox.x) < Math.min(firstBox.x + firstBox.width, secondBox.x + secondBox.width);
  const overlapsVertically = Math.max(firstBox.y, secondBox.y) < Math.min(firstBox.y + firstBox.height, secondBox.y + secondBox.height);

  expect(overlapsHorizontally && overlapsVertically, `${label} should not overlap`).toBe(false);
}
