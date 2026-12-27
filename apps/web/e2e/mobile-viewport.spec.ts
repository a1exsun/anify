import { devices, expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

test.use({ viewport: { width: 402, height: 812 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: null, currentAreaId: 'town' }) });
  await page.route(/^http:\/\/localhost:\d+\/index\.html$/u, (route) => route.abort());
});

/** A real keyboard shrinks and moves only the visual viewport. */
const setVisualViewport = (page: Page, event: 'resize' | 'scroll', height: number, offsetTop = 0) => page.evaluate(([type, values]) => {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(visualViewport!, key, { configurable: true, value });
  visualViewport!.dispatchEvent(new Event(type));
}, [event, { height, offsetTop }] as const);

test('the controls at the bottom stay above the phone keyboard', async ({ page }) => {
  await page.goto('/');
  const dock = page.getByTestId('bottom-nav-root').getByRole('link').first();
  const top = async () => Math.round((await dock.boundingBox())!.y);
  await expect(dock).toBeVisible();
  // The Dock slides in.
  let before = NaN;
  await expect.poll(async () => { const last = before; before = await top(); return before === last; }).toBe(true);

  await setVisualViewport(page, 'resize', 416);
  await expect.poll(top).toBe(before - 396);
  await setVisualViewport(page, 'scroll', 416, 100);
  await expect.poll(top).toBe(before - 296);
  await setVisualViewport(page, 'resize', 812);
  await expect.poll(top).toBe(before);
});

test.describe('in Safari on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent });

  test('the page scrolls the address bar away before it is locked, and again after the keyboard closes', async ({ page }) => {
    await page.addInitScript(() => {
      const scrolls: boolean[] = [];
      Object.assign(window, { lockedAtScroll: scrolls });
      const scrollTo = window.scrollTo;
      window.scrollTo = (...args: unknown[]) => {
        scrolls.push(document.documentElement.classList.contains('scroll-locked'));
        Reflect.apply(scrollTo, window, args);
      };
    });
    await page.goto('/');
    const root = page.locator('html');
    await expect(root).toHaveClass(/is-iphone-safari.*scroll-locked/u);
    await expect(root).toHaveCSS('overflow-y', 'hidden');
    expect(await page.evaluate(() => (window as unknown as { lockedAtScroll: boolean[] }).lockedAtScroll[0])).toBe(false);
    const scrollY = () => page.evaluate(() => window.scrollY);
    await expect.poll(scrollY).toBe(62);

    await setVisualViewport(page, 'resize', 416);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(scrollY).toBe(0);
    await setVisualViewport(page, 'resize', 812);
    await expect.poll(scrollY).toBe(62);
  });
});
