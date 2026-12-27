import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeSettings, useFirebaseUser } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { expectNoHorizontalOverflow } from './mobile-layout-assertions';

async function expectBaseFontMinimum(page: Page) {
  const result = await page.evaluate(() => {
    const textElements = Array.from(document.body.querySelectorAll('*')).filter(element => {
      const hasText = Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      return (hasText || element.matches('input, textarea, select'))
        && !element.matches('script, style')
        && element.checkVisibility({ checkVisibilityCSS: true });
    });
    return {
      count: textElements.length,
      undersized: textElements.flatMap(element => {
        const size = parseFloat(getComputedStyle(element).fontSize);
        return size < 16 ? [{ tag: element.tagName, text: element.textContent?.slice(0, 60), size }] : [];
      }),
    };
  });
  expect(result.count).toBeGreaterThan(0);
  expect(result.undersized).toEqual([]);
}

test.use({ viewport: { width: 320, height: 900 } });

async function expectReadableAtBothWidths(page: Page) {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectBaseFontMinimum(page);
    await expectNoHorizontalOverflow(page);
  }
}

for (const [name, area, pages] of [
  ['the adventure', 'forest', [['/adventure', '[data-testid="adventure-choice-0"]']]],
  ['every other page', 'town', [
    ['/me?cat=inventory&tab=consumable', '[data-testid="inventory-capacity"]'],
    ['/settings', 'h3'],
    ['/subscription-plans', 'h1'],
    ['/token-usage', 'p'],
    ['/admin/save', 'textarea'],
    ['/admin/threads', 'h1'],
    ['/login', 'input[type="email"]'],
    ['/register', 'input[type="email"]'],
  ]],
] as const) {
  test(`${name} renders no text below 16px`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: area }) });
    await page.route('**/api/codex/v1/threads', route => route.fulfill({ json: {
      threads: [{ id: 'typography-thread', title: 'Typography check', updatedAt: new Date(0).toISOString() }],
    } }));
    for (const [path, ready] of pages) await test.step(path, async () => {
      await page.goto(path);
      await expect(page.locator(ready).first()).toBeVisible();
      await expectReadableAtBothWidths(page);
    });
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`the token usage is shown on readable cards in the ${theme} theme`, async ({ page }) => {
    await storeSettings(page, { display: { theme, language: 'en' } });
    await installGameApiMock(page);
    await useFirebaseUser(page, { emailVerified: true });
    await page.route('**/api/account/usage/events**', (route) => route.fulfill({ json: { items: [], total: 0 } }));
    await page.route('**/api/account/usage/summary**', (route) => route.fulfill({ json: {
      entitlement: { activePeriod: null, monthlyQuotaTokens: 0, monthlyRemainingTokens: 0, monthlyUsedTokens: 0, nextEntitlementStart: null, periods: [], topupRemainingTokens: 0, userId: 'player' },
      lifetimeUsedTokens: 2, lifetimeUsedUsd: 0.2, remainingUsd: null, userId: 'player',
    } }));
    await page.goto('/token-usage');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const [label, value] of [['Tokens used', '2 tokens'], ['Top-up balance', '0 tokens']]) {
      const card = page.locator('section > div').filter({ hasText: label });
      await expect(card).toHaveCSS('border-top-width', '1px');
      await expect(card.getByText(label, { exact: true })).toHaveCSS('color', 'rgba(238, 242, 255, 0.72)');
      await expect(card.getByText(value, { exact: true })).toHaveCSS('color', 'rgb(238, 242, 255)');
    }
    const plans = page.getByRole('link', { name: 'View plans' });
    await expect(plans).toHaveCSS('background-color', 'rgb(237, 253, 244)');
    await expect(plans).toHaveCSS('color', 'rgb(7, 16, 13)');
  });
}

test('map labels retain base sizing independently of SVG coordinates', async ({ page }) => {
  await page.goto('/e2e/fixtures/typography-map.html');
  const graph = page.getByRole('group');
  await expect(graph.getByText('Training Town', { exact: true })).toBeVisible();
  await expect(graph.locator('[aria-current="location"]')).toHaveText('Training Town');
  await expect(graph.locator('[data-edge]')).toHaveCount(1);
  await expectReadableAtBothWidths(page);
});
