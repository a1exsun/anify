import { expect, test, type Locator } from '@playwright/test';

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

  test('explore keeps mobile controls, top dock, and music button inside the mobile viewport', async ({ page }) => {
    await installGameApiMock(page, {
      initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }),
    });
    await page.goto('/explore?world=e2e-world&area=town');

    const joystick = page.getByTestId('mobile-joystick-left');
    const actionCluster = page.getByTestId('mobile-action-cluster');
    const topDock = page.getByTestId('game-top-nav-root');
    const musicButton = page.getByTestId('background-music-button');

    await expectLocatorInViewport(joystick, 'explore mobile joystick');
    await expectLocatorInViewport(actionCluster, 'explore mobile action cluster');
    await expectLocatorInViewport(topDock, 'explore top dock');
    await expectLocatorInViewport(musicButton, 'explore music button');
    await musicButton.click({ trial: true });
    await expectNoLocatorOverlap(joystick, musicButton, 'explore joystick and music button');
    await expectNoLocatorOverlap(actionCluster, musicButton, 'explore actions and music button');
    await expectNoHorizontalOverflow(page);
  });

  test('map and shop overlays stay inside the mobile viewport', async ({ page }) => {
    test.slow();

    await installGameApiMock(page, {
      initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }),
    });
    await page.goto('/explore?world=e2e-world&area=town');

    const mapPanel = page.getByTestId('map-panel');

    await page.getByTestId('game-top-nav-root').locator('svg.lucide-map').tap();
    await expectMobileOverlaySafePadding(mapPanel);
    await expectLocatorInViewport(mapPanel, 'map overlay');
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('map-panel-close').tap();
    await expect(mapPanel).toBeHidden();

    await page.getByTestId('explore-interact-town-shop').tap();
    await expectLocatorInViewport(page.getByTestId('game-overlay-panel'), 'shop overlay');
    await page.getByTestId('shop-buy-healing-potion').click();
    await expect(page.getByTestId('shop-gold')).toHaveText('90');
    await expectLocatorInViewport(page.getByTestId('shop-buy-healing-potion'), 'shop purchase button');
    await expectNoHorizontalOverflow(page);
  });

  test('the character panel scrolls inside its frame', async ({ page }) => {
    await page.goto('/adventure?world=e2e-world&area=forest');
    await page.getByRole('button', { name: 'Character' }).tap();
    await page.getByRole('button', { name: 'Stats' }).tap();
    await expectLocatorInViewport(page.getByTestId('character-panel'), 'character panel');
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
