import { test as base, expect, type Page } from '@playwright/test';

import { AdventureBackend } from '../../e2e/fixtures/adventureEntryMock.ts';
import { storeLanguage } from '../../e2e/fixtures/page.ts';

// The real page with one game at the table. Only the scene is the stand-in. The games of ../../games use this for their own tests too.
export const ID = 'a'.repeat(32);
const folder = `/a-game/${'c'.repeat(64)}/`;

export const test = base.extend<{ files: ReadonlyMap<string, string | Uint8Array>; language: 'zh' | 'en'; warnings: string[] }>({
  viewport: { width: 390, height: 844 },
  /** What the game brings: its index.html and game.js. */
  files: [new Map(), { option: true }],
  language: ['zh', { option: true }],
  warnings: [async ({ context, page, files, language }, use, testInfo) => {
    const { sceneOrigin, gameOrigin } = testInfo.config.metadata as Record<string, string>;
    const backend = new AdventureBackend();
    backend.player('player-a').save.language = language;
    await backend.install(context);
    await context.route((url) => url.origin === sceneOrigin, (route) => route.continue());
    await context.route((url) => url.hostname === '127.0.0.1' && !/\.\w+$|^\/(api|r2|@)/.test(url.pathname), (route) => (
      route.request().isNavigationRequest() ? route.continue() : route.fallback()
    ));
    const games = [{ pointId: `game:${ID}`, title: { zh: '桌上的游戏', en: 'Game at the table' }, entry: `${folder}index.html` }];
    await context.route(`${gameOrigin}/games.json`, (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { games } }));
    // The files and headers as the game origin of Studio sends them.
    await context.route(`${gameOrigin}${folder}*`, (route) => {
      const file = route.request().url().split('/').at(-1)!;
      return route.fulfill({
        headers: {
          'content-security-policy': `sandbox allow-scripts; default-src 'none'; script-src ${gameOrigin}${folder}; img-src ${gameOrigin}${folder}; connect-src 'none'`,
          'content-type': file === 'index.html' ? 'text/html' : 'text/javascript',
          'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'cross-origin',
        },
        body: Buffer.from(files.get(file)!),
      });
    });
    await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
    await storeLanguage(page, language);
    const warnings: string[] = [];
    page.on('console', (message) => { if (/game-host/.test(message.text())) warnings.push(message.text()); });
    await use(warnings);
    backend.assertIsolated();
  }, { auto: true }],
});

export const ue = (page: Page) => page.frameLocator('[data-testid="explore-ue"] iframe');
export const button = (page: Page, name: string | RegExp) => page.getByTestId('game-host').getByRole('button', { name });
export const received = (page: Page, type: string) => ue(page).locator('body').evaluate((_, name) => (
  window as unknown as { received: { type: string }[] }).received.filter((message) => message.type === `anify.scene.${name}`).length, type);

export async function sitDown(page: Page) {
  await page.goto('/explore');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
  await ue(page).getByRole('button', { name: /^(桌上的游戏|Game at the table)$/ }).click();
  await expect(page.getByTestId('game-host')).toHaveAttribute('role', 'region');
}

export async function standUp(page: Page, confirm: RegExp) {
  await page.getByRole('alertdialog').getByRole('button', { name: confirm }).click();
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
  await expect(ue(page).locator('#table')).toBeHidden();
  await expect(page.getByTestId('game-top-nav-root')).toBeVisible();
}
