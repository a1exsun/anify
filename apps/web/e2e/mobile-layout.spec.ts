import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  expectLocatorInViewport,
  expectNoHorizontalOverflow,
  expectNoLocatorOverlap,
  expectOnTop,
} from './mobile-layout-assertions';
import { clickEnemy } from './fixtures/battle';
import { installGameApiMock } from './fixtures/gameApiMock';
import { commandsOf } from './fixtures/page';
import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';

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

/** The scene connects and then never draws: the page stays in its loading state. */
async function openExplore(page: Page, webGpu: boolean): Promise<void> {
  await page.addInitScript((gpu) => {
    Object.defineProperty(window, 'crossOriginIsolated', { value: true });
    Object.defineProperty(navigator, 'gpu', { value: gpu });
  }, webGpu ? {} : undefined);
  await page.route(`${test.info().config.metadata.sceneOrigin}/**`, (route) => route.fulfill({
    contentType: 'text/html',
    // The page is isolated and refuses a frame that is not.
    headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' },
    body: "<script>const { port1, port2 } = new MessageChannel(); port1.start(); parent.postMessage({ type: 'anify.scene.ready', v: 1 }, '*', [port2]);</script>",
  }));
  await page.goto('/explore');
}

/**
 * The movement stick is drawn inside the scene, which does not run here. Measured on screenshots of the real scene on
 * preview.anify.ai (release 522008e, 2026-12-25) at 320x568 and 390x844, in CSS pixels from the left and bottom edge.
 */
const movementSticks = [
  { width: 320, height: 568, left: 15, bottom: 13, size: 53 },
  { width: 390, height: 844, left: 23, bottom: 19, size: 78 },
];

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

  test('explore keeps the scene status, top dock, music button and movement stick apart, and every panel fits and closes', async ({ page }) => {
    // Real time runs on, but the test can skip ahead of it.
    await page.clock.install();
    await openExplore(page, true);
    const topDock = page.getByTestId('game-top-nav-root');
    const parts = {
      status: page.getByTestId('scene-status'),
      dock: topDock,
      music: page.getByTestId('background-music-button'),
    };
    for (const [name, part] of Object.entries(parts)) await expectLocatorInViewport(part, `explore ${name}`);
    await parts.music.click({ trial: true });
    const viewport = page.viewportSize()!;
    // The box starts small and after 30 seconds has the text and buttons of the scene diagnostics.
    for (const box of ['loading', 'diagnostics']) {
      if (box === 'diagnostics') {
        await expect(parts.status).toHaveAttribute('data-stage', 'firstFrame');
        await page.clock.fastForward(31_000);
        await expect(parts.status.getByRole('button', { name: 'Copy diagnostics' })).toBeAttached();
      }
      for (const size of [...movementSticks, { width: 844, height: 390 }, { width: 640, height: 360 }]) {
        await page.setViewportSize({ width: size.width, height: size.height });
        for (const safeBottom of ['0px', '34px']) {
          await page.evaluate((inset) => document.documentElement.style.setProperty('--mobile-safe-bottom', inset), safeBottom);
          const label = `${box} at ${size.width}x${size.height} with ${safeBottom} below`;
          await expectLocatorInViewport(parts.status, `${label}: scene status`);
          await expectNoLocatorOverlap(parts.status, parts.dock, `${label}: scene status and top dock`);
          await expectNoLocatorOverlap(parts.status, parts.music, `${label}: scene status and music button`);
          await expectNoLocatorOverlap(parts.dock, parts.music, `${label}: top dock and music button`);
          if ('left' in size) {
            const music = (await parts.music.boundingBox())!;
            expect(music.x >= size.left + size.size || music.y + music.height <= size.height - size.bottom - size.size,
              `${label}: music button and movement stick`).toBe(true);
          }
        }
      }
    }
    await page.evaluate(() => document.documentElement.style.removeProperty('--mobile-safe-bottom'));
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);

    const panel = page.getByTestId('game-overlay-panel');
    for (const name of ['Character', 'Inventory', 'Quests']) {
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
    await expect(page.locator('iframe')).toHaveCount(0);
    const home = notice.getByRole('button', { name: 'Return home' });
    await expectLocatorInViewport(home, 'way home');
    await expectNoLocatorOverlap(notice.locator('> div'), page.getByTestId('background-music-button'), 'notice and music button');
    await expectNoHorizontalOverflow(page);
    await home.tap();
    await expect(page).toHaveURL(/\/$/u);
  });

  test('the music button never covers the dock, the battle input or the end of a page', { tag: '@own-size' }, async ({ page }) => {
    const musicButton = page.getByTestId('background-music-button');
    const dock = page.getByTestId('bottom-nav-root');
    const pageContent = page.locator('.dock-page-room');

    for (const path of ['/', '/memories', '/me', '/settings']) {
      await page.goto(path);
      // Only the place where the Dock comes to rest counts. It slides there with frames, which can stay away for seconds in WebKit without a window.
      await page.addStyleTag({ content: '.bottom-nav { transform: none !important; }' });
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 640 });
        for (const safeBottom of ['0px', '34px']) {
          await page.evaluate((inset) => document.documentElement.style.setProperty('--mobile-safe-bottom', inset), safeBottom);
          const label = `${path} at ${width}px with ${safeBottom} below`;
          await expectOnTop(dock.locator('a[href="/"]'), `${label}: home link`);
          await expectNoLocatorOverlap(dock.locator(':scope > div'), musicButton, `${label}: dock`);
          await expectLocatorInViewport(musicButton, `${label}: music button`);
          if (width < 640) {
            // Beside the Dock it covers only the row that the Dock takes from the page already.
            const [button, row] = [(await musicButton.boundingBox())!, (await dock.locator(':scope > div').boundingBox())!];
            expect(button.y, `${label}: music button below the top of the dock`).toBeGreaterThanOrEqual(row.y);
            expect(button.y + button.height, `${label}: music button above the bottom of the dock`).toBeLessThanOrEqual(row.y + row.height);
          }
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

  test('the music button covers no text of a page without the dock, wherever it is scrolled to', { tag: '@own-size' }, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const path of ['/subscription-plans', '/top-up-tokens']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expectLocatorInViewport(page.getByTestId('background-music-button'), `${path}: music button`);
      expect(await page.getByTestId('background-music-button').evaluate((button) => {
        const scroller = button.closest('.app-content')!;
        const covered = new Set<string>();
        for (let top = 0; top <= scroller.scrollHeight; top += 20) {
          scroller.scrollTop = top;
          const place = button.getBoundingClientRect();
          const texts = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
          while (texts.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(texts.currentNode);
            for (const { left, right, top: from, bottom } of range.getClientRects()) {
              if (left < place.right && right > place.left && from < place.bottom && bottom > place.top) covered.add(texts.currentNode.textContent!);
            }
          }
        }
        return [...covered];
      }), path).toEqual([]);
    }
  });

  for (const [width, height, party] of [[320, 568, false], [320, 568, true], [390, 844, true]] as const) {
    test(`a finished turn with a check shows the start of its story (${width}x${height}${party ? ', with a companion' : ''})`, { tag: '@own-size' }, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const story = Array.from({ length: 12 }, (_, index) => `Forest path ${index + 1}. The lantern lights the way.`).join('\n\n');
      const check = { tier: 'failure', title: 'Perception (awareness)', description: '8 vs DC 12, so the check is a failure.' };
      await installGameApiMock(page, {
        initialSave: createBaseSave(party ? {} : { adventure: createAdventureSession({ partyCharacterIds: [] }) }),
        codexOutput: `[SYSTEM_MESSAGE: ${JSON.stringify(check)}]\n${story}\n[CHOICES: ["Go on","Look around","Wait"]]`,
      });
      await page.goto('/adventure');
      await page.getByTestId('adventure-choice-0').click();
      const response = page.getByTestId('adventure-response');
      const start = response.getByText('Forest path 1.');
      await expect(start).toBeVisible();
      await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
      // The first two lines, 28px each, are in view, and so is the check wherever both fit.
      await expect.poll(() => start.evaluate((element) => {
        const view = element.closest('[data-testid="adventure-history"]')!.getBoundingClientRect();
        const { top } = element.getBoundingClientRect();
        return top >= view.top && top + 56 <= view.bottom;
      })).toBe(true);
      if (width === 390) await expect(response.getByRole('heading', { name: check.title })).toBeInViewport({ ratio: 1 });
    });
  }

  test('a victory with a short outcome has its content in the middle of the panel', async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBattleSave() });
    await page.goto('/battle');
    await page.getByTestId('battle-action-attack').click({ timeout: 30_000 });
    await clickEnemy(page);
    const victory = page.getByTestId('battle-victory');
    await expect(victory).toBeVisible();
    const button = (await victory.getByTestId('battle-return-adventure').boundingBox())!;
    const { width } = page.viewportSize()!;
    expect(Math.abs(button.x + button.width / 2 - width / 2)).toBeLessThan(2);
  });

  test('an attack without a target asks for one in full view, and choosing the enemy attacks', async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBattleSave() });
    const commands = commandsOf(page);
    const attacks = () => commands.filter(({ command }) => command.startsWith('battle.attack')).length;
    await page.goto('/battle');
    const status = page.getByTestId('battle-enemy-status');
    await expect(status).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('battle-action-attack').click();

    const hint = page.getByTestId('battle-target-hint').locator('span');
    await expectLocatorInViewport(hint, 'target hint');
    await expectNoLocatorOverlap(hint, page.getByTestId('battle-top-nav-root').locator(':scope > div'), 'target hint and top dock');
    await expectNoLocatorOverlap(hint, status, 'target hint and enemy status');
    await expectNoLocatorOverlap(hint, page.getByTestId('battle-action-grid'), 'target hint and actions');
    expect(attacks()).toBe(0);

    await clickEnemy(page);
    await expect(hint).toHaveCount(0);
    await expect.poll(attacks).toBe(1);
  });

  test('an open notice does not cut off the adventure background, which reaches both ends of the page behind the status bar and the toolbar of Safari', async ({ page }) => {
    await page.goto('/adventure');
    const frame = page.locator('.notice-frame');
    await expect(page.locator('#app-viewport-root > [aria-hidden]')).toBeAttached();
    const missing = () => frame.evaluate((element) => {
      const parts = [element, ...element.querySelectorAll('.app-viewport, .app-viewport > [aria-hidden]')];
      const [page, ...boxes] = [document.documentElement, ...parts].map((part) => part.getBoundingClientRect());
      return boxes.flatMap((box) => [box.top - page.top, page.bottom - box.bottom]).filter((gap) => gap >= 1);
    });
    const content = page.locator('.app-content');
    await expect.poll(missing).toEqual([]);
    const place = await content.boundingBox();
    await page.evaluate(async (path) => {
      const { useGlobalRequestErrorStore } = await import(path) as typeof import('../src/stores/globalRequestErrorStore');
      useGlobalRequestErrorStore.getState().report({ status: 500 });
    }, '/src/stores/globalRequestErrorStore.ts');
    await expect(page.getByTestId('global-request-error')).toBeVisible();
    await expect(frame).toHaveClass(/notice-frame--scroll/u);
    await expect.poll(missing).toEqual([]);
    expect(await content.boundingBox()).toEqual(place);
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
