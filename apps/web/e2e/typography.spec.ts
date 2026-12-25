import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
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

for (const width of [320, 1280]) {
  test.describe(`base typography at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const [path, ready] of [
      ['/adventure', '[data-testid="adventure-choice-0"]'],
      ['/me?cat=inventory&tab=consumable', '[data-testid="inventory-capacity"]'],
      ['/settings', 'h3'],
      ['/subscription-plans', 'h1'],
      ['/token-usage', 'p'],
      ['/admin/save', 'textarea'],
      ['/admin/threads', 'h1'],
      ['/login', 'input[type="email"]'],
      ['/register', 'input[type="email"]'],
    ]) {
      test(`${path} renders no text below 16px`, async ({ page }) => {
        await installGameApiMock(page, {
          initialSave: createBaseSave({ currentAreaId: path === '/adventure' ? 'forest' : 'town' }),
        });
        await page.route('**/api/codex/v1/threads', route => route.fulfill({ json: {
          threads: [{ id: 'typography-thread', title: 'Typography check', updatedAt: new Date(0).toISOString() }],
        } }));
        await page.goto(path);
        await expect(page.locator(ready).first()).toBeVisible();
        await expectBaseFontMinimum(page);
        await expectNoHorizontalOverflow(page);
      });
    }

    test('map labels retain base sizing independently of SVG coordinates', async ({ page }, testInfo) => {
      await page.goto('/e2e/fixtures/typography-map.html');
      const graph = page.getByRole('group');
      await expect(graph.getByText('Training Town', { exact: true })).toBeVisible();
      await expect(graph.locator('[aria-current="location"]')).toHaveText('Training Town');
      await expect(graph.locator('[data-edge]')).toHaveCount(1);
      await expectBaseFontMinimum(page);
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: testInfo.outputPath('map-typography.png') });
    });
  });
}
