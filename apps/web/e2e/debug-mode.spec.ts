import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

const badge = (page: Page) => page.getByTestId('debug-badge');
const toggle = (page: Page) => page.getByRole('button', { name: 'Toggle Debug mode' });

async function openDeveloperSettings(page: Page) {
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/ }).click();
}

test('debug mode survives a reload, marks every page and asks for fixed replies until it is turned off', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'] }) }) });
  const runs: Array<{ debug?: boolean }> = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/codex/v1/runs')) runs.push(request.postDataJSON());
  });
  await openDeveloperSettings(page);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(badge(page)).toHaveCount(0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(badge(page)).toHaveText('Debug');

  await page.goto('/adventure');
  await expect(badge(page)).toBeVisible();
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0].debug).toBe(true);

  await openDeveloperSettings(page);
  await toggle(page).click();
  await expect(badge(page)).toHaveCount(0);
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => runs.length).toBe(2);
  expect(runs[1]).not.toHaveProperty('debug');
});

for (const width of [320, 390]) {
  test(`the debug badge stays clear of the controls at ${width}px, also below a notch`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.addInitScript(() => localStorage.setItem('anify-settings', JSON.stringify({ state: { debugMode: true }, version: 0 })));
    await installGameApiMock(page, { initialSave: createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'] }) }) });
    // The pages without a dock at the top scroll below the notch, with or without the badge.
    for (const [path, notches] of [['/', ['0px', '59px']], ['/adventure', ['0px', '59px']], ['/me', ['0px']], ['/memories', ['0px']], ['/settings', ['0px']]] as const) {
      await page.goto(path);
      const controls = page.locator('button:visible, a:visible');
      await expect(controls.first()).toBeVisible();
      for (const notch of notches) {
        await page.evaluate((inset) => document.documentElement.style.setProperty('--mobile-safe-top', inset), notch);
        expect((await badge(page).boundingBox())!.y, `${path} below ${notch}`).toBeGreaterThanOrEqual(parseInt(notch));
        for (const control of await controls.all()) await expectNoLocatorOverlap(badge(page), control, `${path} below ${notch}`);
      }
    }
  });
}
