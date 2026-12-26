import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

const GONE = '/gone.png';

test.use({ viewport: { width: 320, height: 568 }, launchOptions: { args: ['--mute-audio'] } });

/** A world whose pictures are all gone. The website answers such an address with its start page. */
async function openWorld(page: Page, path: string) {
  const save = createBaseSave();
  save.inventory = save.inventory.map((entry) => ({ ...entry, icon: GONE }));
  await installGameApiMock(page, { initialSave: save, world: { ...e2eWorld,
    areas: e2eWorld.areas.map((area) => ({ ...area, backgroundUrl: GONE })),
    characters: e2eWorld.characters.map((character) => ({ ...character, portrait: GONE })),
    realms: e2eWorld.realms.map((realm) => ({ ...realm, icon: GONE })),
  } });
  await page.route(`**${GONE}`, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Anify</title>' }));
  await page.goto(path);
}

const broken = (page: Page) => page.locator(`img[src="${GONE}"]`);

test('a picture of the world that does not load looks like a missing one', async ({ page }) => {
  await openWorld(page, '/');
  await page.getByText('Contacts', { exact: true }).locator('..').click();
  await expect(page.getByTestId('game-overlay-panel').getByText('L', { exact: true })).toHaveCount(2);
  await expect(broken(page)).toHaveCount(0);

  await page.goto('/me?cat=inventory&tab=equipment');
  await expect(page.getByText('🧩', { exact: true })).toBeVisible();
  await expect(broken(page)).toHaveCount(0);

  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.locator('div[aria-hidden="true"] > img[src="/background.webp"]')).toBeVisible();
  await page.getByRole('button', { name: 'Map' }).click();
  await expect(page.getByTestId('map-panel').getByText('Training Realm')).toBeVisible();
  await expect(page.getByText(GONE)).toHaveCount(0);
  await expect(broken(page)).toHaveCount(0);
});

test('a chat shows the first letter of the name where the portrait does not load', async ({ page }) => {
  await openWorld(page, '/adventure?world=e2e-world&area=forest');
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { nextCursor: null, messages: [
    { id: 'reply', role: 'assistant', content: 'Lynn: Follow me.' },
  ] } }));
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  const row = page.locator('div.flex.w-full.items-end.gap-3').filter({ hasText: 'Follow me.' });
  await expect(row.getByText('L', { exact: true })).toBeVisible();
  await expect(broken(page)).toHaveCount(0);
});
