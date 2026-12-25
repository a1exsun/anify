import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  expectLocatorInViewport,
  expectNoHorizontalOverflow,
  expectNoLocatorOverlap,
} from './mobile-layout-assertions';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave, createBattleSave } from './fixtures/save';

async function focusFirstTextInput(label: string, locator: Locator): Promise<void> {
  const textInput = locator.locator('input, textarea, [contenteditable="true"]').first();
  await textInput.focus({ timeout: 10_000 });
  await expectLocatorInViewport(textInput, `${label} focused input`);
}

async function expectMobileOverlaySafePadding(locator: Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const padding = await locator.evaluate((element) => {
    const styles = getComputedStyle(element);
    const probe = document.createElement('div');
    probe.style.paddingTop = 'var(--mobile-overlay-top)';
    probe.style.paddingBottom = 'var(--mobile-overlay-bottom)';
    document.body.appendChild(probe);
    const probeStyles = getComputedStyle(probe);

    const result = {
      bottom: parseFloat(styles.paddingBottom),
      expectedBottom: parseFloat(probeStyles.paddingBottom),
      expectedTop: parseFloat(probeStyles.paddingTop),
      top: parseFloat(styles.paddingTop),
    };
    probe.remove();

    return result;
  });

  expect(padding.top).toBeGreaterThanOrEqual(padding.expectedTop);
  expect(padding.bottom).toBeGreaterThanOrEqual(padding.expectedBottom);
}

/** This server has no scene address, so name one that never answers: the page then waits in its loading state. */
async function openExplore(page: Page, webGpu: boolean): Promise<void> {
  await page.addInitScript((gpu) => {
    Object.defineProperty(window, 'crossOriginIsolated', { value: true });
    Object.defineProperty(navigator, 'gpu', { value: gpu });
  }, webGpu ? {} : undefined);
  await page.route('**/src/explore-ue/scenes.ts*', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: "export const apartmentUrl = 'http://localhost:9/'; export const isolationConfigured = false;",
  }));
  await page.route('http://localhost:9/', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/explore');
}

test.describe('mobile layout launch checks', () => {
  test.beforeEach(async ({ page }) => {
    await installGameApiMock(page);
  });

  test('home keeps chat input and action menu inside the mobile viewport', async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
    await page.goto('/?mode=chat');

    const chatInput = page.getByTestId('chat-input-root');
    const actionMenu = page.getByTestId('home-action-menu');
    const bottomDock = page.getByTestId('bottom-nav-root');

    await expectNoHorizontalOverflow(page);
    await expectLocatorInViewport(chatInput, 'home chat input');
    await expectLocatorInViewport(actionMenu, 'home action menu');
    await expect(bottomDock).toHaveCount(0);
    await expectNoLocatorOverlap(chatInput, actionMenu, 'home chat input and action menu');

    await expect(page.getByRole('textbox')).toBeEnabled();
    await page.getByRole('textbox').focus();
    await expectLocatorInViewport(chatInput, 'focused home chat input');
    await expectLocatorInViewport(actionMenu, 'focused home action menu');
    await expectNoHorizontalOverflow(page);

    await page.locator('[data-ui-surface]', { hasText: 'Close' }).tap();
    await expect(chatInput).toHaveCount(0);
    await expect(bottomDock).toBeVisible();
  });

  test('explore keeps the scene status, top dock and music button apart, and every panel fits and closes', async ({ page }) => {
    await openExplore(page, true);
    const topDock = page.getByTestId('game-top-nav-root');
    const parts = {
      status: page.getByTestId('scene-status'),
      dock: topDock,
      music: page.getByTestId('background-music-button'),
    };
    for (const [name, part] of Object.entries(parts)) await expectLocatorInViewport(part, `explore ${name}`);
    await parts.music.click({ trial: true });
    await expectNoLocatorOverlap(parts.status, parts.dock, 'scene status and top dock');
    await expectNoLocatorOverlap(parts.status, parts.music, 'scene status and music button');
    await expectNoLocatorOverlap(parts.dock, parts.music, 'top dock and music button');
    await page.evaluate(() => document.documentElement.style.setProperty('--mobile-safe-bottom', '34px'));
    await expectNoLocatorOverlap(parts.status, parts.music, 'scene status and music button above a home indicator');
    await page.evaluate(() => document.documentElement.style.removeProperty('--mobile-safe-bottom'));
    await expectNoHorizontalOverflow(page);

    const panel = page.getByTestId('game-overlay-panel');
    for (const name of ['Character', 'Inventory', 'Tasks']) {
      await topDock.getByRole('button', { name }).tap();
      await expectLocatorInViewport(panel, `${name} panel`);
      if (name === 'Character') {
        await panel.getByRole('button', { name: 'Stats' }).tap();
        await expectLocatorInViewport(page.getByTestId('character-panel'), 'character panel');
      }
      await expectNoHorizontalOverflow(page);
      await panel.getByRole('button', { name: 'Close' }).tap();
      await expect(panel).toHaveCount(0);
    }

    const mapPanel = page.getByTestId('map-panel');
    await topDock.getByRole('button', { name: 'Map' }).tap();
    await expectMobileOverlaySafePadding(mapPanel);
    await expectLocatorInViewport(mapPanel, 'map overlay');
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('map-panel-close').tap();
    await expect(mapPanel).toBeHidden();
  });

  test('a phone without WebGPU gets a notice that fits and a way home', async ({ page }) => {
    await openExplore(page, false);
    const notice = page.getByTestId('explore-ue-failed');
    await expect(notice).toHaveAttribute('data-code', 'unsupported');
    const home = notice.getByRole('button', { name: 'Return home' });
    await expectLocatorInViewport(home, 'way home');
    await expectNoLocatorOverlap(notice.locator('> div'), page.getByTestId('background-music-button'), 'notice and music button');
    await expectNoHorizontalOverflow(page);
    await home.tap();
    await expect(page).toHaveURL(/\/$/u);
  });

  test('the music button never covers the dock, the battle input or the end of a page', async ({ page }) => {
    const musicButton = page.getByTestId('background-music-button');
    const dock = page.getByTestId('bottom-nav-root');
    const pageContent = page.locator('.dock-page-room');

    for (const path of ['/', '/memories', '/me', '/settings']) {
      await page.goto(path);
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 640 });
        for (const safeBottom of ['0px', '34px']) {
          await page.evaluate((inset) => document.documentElement.style.setProperty('--mobile-safe-bottom', inset), safeBottom);
          const label = `${path} at ${width}px with ${safeBottom} below`;
          await dock.locator('a[href="/"]').click({ trial: true, timeout: 10_000 });
          await expectNoLocatorOverlap(dock.locator(':scope > div'), musicButton, `${label}: dock`);
          await expectLocatorInViewport(musicButton, `${label}: music button`);
          if (path === '/me' || path === '/settings') {
            await pageContent.evaluate((element) => element.scrollTo(0, element.scrollHeight));
            await expectNoLocatorOverlap(pageContent.locator('a, button').last(), musicButton, `${label}: last control`);
          }
        }
      }
    }

    await installGameApiMock(page, { initialSave: createBattleSave() });
    await page.goto('/battle');
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 640 });
      await expectNoLocatorOverlap(page.getByTestId('battle-chat-input').getByRole('textbox'), musicButton, `battle input at ${width}px`);
    }
  });

  test('adventure and battle bottom bars remain visible after input focus', async ({ page }) => {
    await page.goto('/adventure?world=e2e-world&area=forest');

    const adventurePage = page.getByTestId('adventure-page');
    const adventureChatInput = page.getByTestId('adventure-chat-input');

    await expectLocatorInViewport(adventurePage, 'adventure page');
    await expectLocatorInViewport(adventureChatInput, 'adventure chat input');
    await focusFirstTextInput('adventure chat input', adventureChatInput);
    await expectLocatorInViewport(adventureChatInput, 'focused adventure chat input');
    await expectNoHorizontalOverflow(page);

    await installGameApiMock(page, { initialSave: createBattleSave() });
    await page.goto('/battle');

    const battlePage = page.getByTestId('battle-page');
    const battleActionGrid = page.getByTestId('battle-action-grid');
    const battleChatInput = page.getByTestId('battle-chat-input');

    await expect(battlePage).toBeVisible();
    await expectLocatorInViewport(battleActionGrid, 'battle action grid');
    await expectLocatorInViewport(battleChatInput, 'battle chat input');
    await focusFirstTextInput('battle chat input', battleChatInput);
    await expectLocatorInViewport(battleChatInput, 'focused battle chat input');
    await expectNoHorizontalOverflow(page);
  });
});
