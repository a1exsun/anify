import { devices, expect, test, type Locator } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { expectLocatorInViewport, expectNoLocatorOverlap } from './mobile-layout-assertions';
import { answerSceneSession } from './fixtures/sceneSession.ts';

const landscape = { width: 874, height: 402 };
const portrait = { width: 402, height: 874 };

test.use({ ...devices['iPhone 15'], defaultBrowserType: 'chromium', viewport: landscape });

/** Measured on the simulator of an iPhone 16 Pro: iOS keeps every touch on the notch, which is on the left or on the right. */
async function expectClearOfNotch(control: Locator, label: string) {
  await expectLocatorInViewport(control, label);
  const { x, y, width, height } = (await control.boundingBox())!;
  expect(y + height <= 138 || y >= 264 || (x >= 51 && x + width <= landscape.width - 51), `${label} at ${x},${y}`).toBe(true);
}

test('the notch of a phone on its side covers no button of the home page and its chat', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.goto('/');
  const menu = page.getByTestId('home-action-menu').locator('..').getByRole('button');
  const chat = page.getByTestId('chat-input-root');
  // The one before the last opens the chat, and there the last one closes it.
  for (const [open, at] of [[0, -2], [1, -1]]) {
    await expect(chat).toHaveCount(open);
    await expect(menu).toHaveCount(4);
    for (const button of await menu.all()) await expectClearOfNotch(button, (await button.getAttribute('aria-label'))!);
    await menu.nth(at).tap();
    await expect(chat).toHaveCount(1 - open);
  }
});

test('the notch of a phone on its side does not cover the music button of the apartment', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'crossOriginIsolated', { value: true });
    Object.defineProperty(navigator, 'gpu', { value: {} });
  });
  await page.route(`${test.info().config.metadata.sceneOrigin}/**`, (route) => route.abort());
  await answerSceneSession(page);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.goto('/explore');
  const music = page.getByTestId('background-music-button');
  await expectClearOfNotch(music, 'music button');
  await expectNoLocatorOverlap(music, page.getByTestId('game-top-nav-root').locator(':scope > div'), 'music button and top dock');
});

test('the music button of a phone on its side stands beside the Dock', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.goto('/me?cat=character&tab=stats');
  const music = page.getByTestId('background-music-button');
  const dock = page.getByTestId('bottom-nav-root').locator(':scope > div');
  for (const size of [landscape, { width: 667, height: 375 }, { width: 1024, height: 480 }, { width: 1280, height: 500 }]) {
    await page.setViewportSize(size);
    // The Dock slides in first.
    await expect(async () => {
      const [button, bar] = [(await music.boundingBox())!, (await dock.boundingBox())!];
      expect(bar.x - button.x - button.width, `gap at ${size.width}px`).toBeCloseTo(8, 0);
      expect(button.y + button.height / 2, `middle at ${size.width}px`).toBeCloseTo(bar.y + bar.height / 2, 0);
    }).toPass({ timeout: 30_000 });
  }
});

test('the request for a target hides neither the enemy nor a button on phones of three sizes', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.goto('/battle');
  await page.evaluate(() => document.documentElement.style.setProperty('--mobile-safe-bottom', '20px'));
  const status = page.getByTestId('battle-enemy-status');
  const hint = page.getByTestId('battle-target-hint').locator('span');
  await expect(status).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
  await page.getByTestId('battle-action-attack').tap();
  for (const size of [landscape, { width: 844, height: 390 }, { width: 812, height: 375 }]) {
    await page.setViewportSize(size);
    // The scene moves the status with its next frame.
    await expect(status).toBeInViewport({ ratio: 0.9 });
    await expectNoLocatorOverlap(hint, status, `hint and enemy at ${size.width}px`);
    await expectNoLocatorOverlap(hint, page.getByTestId('battle-top-nav-root').locator(':scope > div'), `hint and top dock at ${size.width}px`);
    await expectNoLocatorOverlap(hint, page.getByTestId('battle-action-grid'), `hint and actions at ${size.width}px`);
  }
});

test('the page fills the screen again after the phone was turned', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.goto('/');
  await expect(page.locator('html.scroll-locked')).toHaveCount(1);
  for (const size of [portrait, landscape]) {
    await page.setViewportSize(size);
    // iOS moves the page by the height of the status bar, up to a black bar at the top, and does it again when the turn ends.
    await page.evaluate(async () => {
      window.dispatchEvent(new Event('orientationchange'));
      await new Promise((resolve) => setTimeout(resolve, 400));
      window.scrollTo(0, 0);
    });
    await expect.poll(() => page.evaluate(() => window.scrollY), `scroll position at ${size.width}px`).toBe(62);
    const { top, bottom } = await page.locator('.app-viewport').evaluate((element) => element.getBoundingClientRect().toJSON());
    expect(top).toBeLessThanOrEqual(0);
    expect(bottom).toBeGreaterThanOrEqual(size.height);
  }
});
