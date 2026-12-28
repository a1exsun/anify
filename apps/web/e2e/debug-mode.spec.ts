import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { runsOf, storeSettings } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

const badge = (page: Page) => page.getByTestId('debug-mode-badge');
const toggle = (page: Page) => page.getByTestId('debug-mode-switch');
const choosing = () => createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'] }) });

async function openDeveloperSettings(page: Page) {
  await page.goto('/settings');
  await page.getByRole('button', { name: /Developer/ }).click();
}

test('debug mode survives a reload, marks every page and asks for fixed replies until it is turned off', async ({ page }) => {
  await installGameApiMock(page, { initialSave: choosing() });
  const runs = runsOf(page);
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
    await storeSettings(page, { debugMode: true });
    await installGameApiMock(page, { initialSave: choosing() });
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

test('the debug badge stays clear of a long name of a character on the home page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await storeSettings(page, { debugMode: true });
  await installGameApiMock(page, { world: { ...e2eWorld, characters: e2eWorld.characters.map((character) => ({ ...character, name: 'Lyra Oravia' })) } });
  await page.goto('/');
  await expectNoLocatorOverlap(badge(page), page.locator('.home-container').getByText('Lyra Oravia', { exact: true }), 'badge and name');
});

test('no fixed layer spans the top or bottom edge or holds the dock on iOS in debug mode, where it takes the status bar and toolbar color', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 812 });
  await storeSettings(page, { debugMode: true });
  await installGameApiMock(page, { initialSave: choosing() });
  await page.route(/^http:\/\/localhost:\d+\/index\.html$/u, (route) => route.abort());
  for (const path of ['/', '/?mode=chat', '/me', '/settings', '/adventure', '/explore']) {
    await page.goto(path);
    await expect(badge(page)).toBeVisible();
    // Chromium does not know the property that marks iOS, so those styles are turned on here.
    const dock = page.locator('.bottom-nav');
    expect(await page.evaluate(() => {
      const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules]; } catch { return []; } })
        .filter((rule): rule is CSSSupportsRule => rule instanceof CSSSupportsRule && rule.conditionText.includes('-webkit-touch-callout'));
      const style = document.createElement('style');
      style.textContent = rules.flatMap((rule) => [...rule.cssRules]).map((rule) => rule.cssText).join('\n');
      document.head.append(style);
      return rules.length;
    })).toBeGreaterThan(0);
    if (!['/adventure', '/explore'].includes(path)) {
      await expect(dock).toHaveCSS('position', 'absolute');
      // It stays where it is without these styles, also while it slides in.
      expect(await dock.evaluate((element) => {
        const style = document.head.lastElementChild as HTMLStyleElement;
        const bottom = () => element.querySelector('a, input')!.getBoundingClientRect().bottom;
        const changed = bottom();
        style.disabled = true;
        return changed - bottom();
      }), path).toBe(0);
      await page.evaluate(() => { (document.head.lastElementChild as HTMLStyleElement).disabled = false; });
    }
    // Layers of the page stop 6px short of both edges. An empty layer has nothing to take a color from.
    const atTheEdges = () => page.evaluate(() => [...document.querySelectorAll('*')].filter((element) => {
      const { top, bottom, width } = element.getBoundingClientRect();
      return getComputedStyle(element).position === 'fixed' && width >= innerWidth && bottom > top && (top < 6 || bottom > innerHeight - 6);
    }).map((element) => element.className));
    await expect.poll(atTheEdges, path).toEqual([]);
    if (path === '/explore') {
      await page.getByTestId('game-top-nav-root').getByRole('button').first().click();
      await expect(page.getByTestId('game-overlay-panel')).toBeVisible();
      await expect.poll(atTheEdges, 'the panel of the apartment').toEqual([]);
    }
    // The media query for the browser is copied too. A panel over the whole page, also a dark one inside it, stops short of both edges.
    const layer = page.locator(path === '/' ? 'body > .fixed.inset-0' : '.fixed.inset-0[class*="bg-black/"]');
    if (path === '/') await page.getByRole('button', { name: 'Contacts', exact: true }).click();
    else if (path === '/settings') await page.locator('input[type=file]').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from('') });
    else continue;
    expect(await layer.evaluate((element) => { const { top, bottom } = element.getBoundingClientRect(); return [top, innerHeight - bottom]; }), path).toEqual([6, 6]);
  }
});
