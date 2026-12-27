import { expect, test, type Locator, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeLanguage } from './fixtures/page';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { expectLocatorInViewport, expectNoLocatorOverlap } from './mobile-layout-assertions';

const lines = (text: Locator) => text.evaluate((element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
});

test.use({ viewport: { width: 320, height: 568 } });

async function onBothPhones(page: Page, check: () => Promise<void>) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    await check();
  }
}

test('every tab of the inventory and of the character is in view', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  for (const [category, tabs] of [['inventory', ['equipment', 'consumable', 'material', 'other']], ['character', ['stats', 'equipment', 'grimoire']]] as const) {
    await page.goto(`/me?cat=${category}&tab=${tabs.at(-1)}`);
    await onBothPhones(page, async () => {
      for (const tab of tabs) await expectLocatorInViewport(page.getByTestId(`me-subtab-${category}-${tab}`), tab);
    });
  }
});

for (const [language, dock, menu] of [
  ['en', ['Home', 'Album', 'Play', 'Me', 'Settings'], ['Contacts', 'Outfits', 'Dialogue']],
  ['zh', ['首页', '回忆', '游玩', '我的', '设置'], ['通讯录', '换装', '对话']],
] as const) {
  test(`the icons of the home page carry their names in one line in ${language}`, async ({ page }) => {
    await storeLanguage(page, language);
    await installGameApiMock(page, { initialSave: createBaseSave({ language, currentAreaId: 'town' }) });
    await page.goto('/');
    const bar = page.getByTestId('bottom-nav-root');
    await onBothPhones(page, async () => {
      let right = 0;
      for (const name of dock) {
        const item = bar.getByRole(name === dock[2] ? 'button' : 'link', { name, exact: true });
        await expectLocatorInViewport(item, name);
        const text = item.getByText(name, { exact: true });
        expect(await lines(text), name).toBe(1);
        const box = (await text.boundingBox())!;
        expect(box.x, `${name} beside the name before it`).toBeGreaterThan(right + 3);
        right = box.x + box.width;
      }
      const edge = (await bar.locator(':scope > div').boundingBox())!;
      expect(right, 'names inside the dock').toBeLessThan(edge.x + edge.width);
      for (const name of menu) {
        const text = page.getByText(name, { exact: true });
        await expectLocatorInViewport(text, name);
        expect(await lines(text), name).toBe(1);
      }
    });
  });
}

test('a battle names the player and the enemy in full', async ({ page }) => {
  const initialSave = createBattleSave();
  initialSave.battleState!.enemies[0]!.name = 'Corrupted Forest Wolf';
  await installGameApiMock(page, { initialSave });
  await page.goto('/battle');
  const status = page.getByTestId('battle-enemy-status');
  await onBothPhones(page, async () => {
    await expect(status).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
    expect(await lines(status.getByText('Corrupted Forest Wolf', { exact: true }))).toBe(1);
  });

  await page.getByTestId('battle-top-nav-root').locator('.cursor-pointer.rounded-full').first().click();
  const order = page.getByTestId('battle-dock-list');
  await expect(order.getByText('E2E Player').first()).toBeVisible();
  const enemy = order.getByText('Corrupted Forest Wolf').first();
  await onBothPhones(page, async () => {
    expect(await enemy.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test('the label of a received item, the tabs of the inventory panel and the map fit both phones', async ({ page }) => {
  await installGameApiMock(page);
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { nextCursor: null, messages: [{
    id: 'gift', runId: 'gift', threadId: 'gm:e2e-adventure', role: 'assistant', createdAt: new Date(0).toISOString(),
    content: 'You find a sword.\n[ITEM_GIVE: {"itemId":"iron-sword","quantity":1}]',
  }] } }));
  await page.goto('/adventure');
  const label = page.getByText('Item Received');
  await expect(label).toBeVisible();
  await onBothPhones(page, async () => {
    expect(await lines(label)).toBe(1);
    expect(await label.evaluate((element) => element.getBoundingClientRect().right <= element.parentElement!.getBoundingClientRect().right)).toBe(true);
  });

  await page.getByRole('button', { name: 'Inventory' }).click();
  const panel = page.getByTestId('game-overlay-panel');
  await onBothPhones(page, async () => {
    for (const tab of ['equipment', 'consumable', 'material', 'other']) {
      await expect(panel.getByTestId(`inventory-panel-subtab-${tab}`)).toBeInViewport({ ratio: 1 });
    }
  });
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel).toHaveCount(0);

  await page.getByRole('button', { name: 'Map' }).click();
  await onBothPhones(page, async () => {
    const map = page.getByTestId('map-panel');
    await expectNoLocatorOverlap(map.getByText('Map: E2E Training World'), map.getByRole('button', { name: 'Training Realm' }), 'the title of the map');
    for (const name of ['Zoom in map', 'Zoom out map']) await expectNoLocatorOverlap(map.getByRole('button', { name }), map.getByRole('button', { name: 'Training Realm' }), name);
  });
});

test('the whole sign-in card can be reached beside the music button on every size and with larger text', async ({ page }) => {
  for (const textSize of ['100%', '130%']) {
    await page.goto('/login');
    await page.addStyleTag({ content: `html { font-size: ${textSize} !important; }` });
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText('Please enter both email and password.')).toBeVisible();
    const scroll = page.locator('.auth-page');
    for (const [width, height] of [[320, 568], [390, 720], [844, 390]] as const) await test.step(`${width}x${height} with ${textSize} text`, async () => {
      await page.setViewportSize({ width, height });
      await scroll.evaluate((element) => { element.scrollTop = 0; });
      await expectLocatorInViewport(page.locator('.auth-page__card-eyebrow'), 'first line');
      const create = page.getByText("Don't have an account?");
      // Larger text and a phone on its side need the scroll.
      if (textSize === '130%' || height < 568) await scroll.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await expectLocatorInViewport(create, 'last line');
      await expectNoLocatorOverlap(create, page.getByTestId('background-music-button'), 'last line and music button');
    });
  }
});

test('a new player sees how long a name can be once it is reached', async ({ page }) => {
  await installGameApiMock(page, { initialized: false });
  await page.goto('/landing');
  await page.getByRole('button', { name: /English/ }).press('Enter');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  const name = page.getByPlaceholder('Enter your name...');
  await name.pressSequentially('Maximiliana Thunder');
  const limit = page.getByText('A name can have up to 20 characters.');
  await expect(limit).toHaveCount(0);
  await name.pressSequentially('bottom');
  await expect(limit).toBeVisible();
});
