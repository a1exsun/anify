import { expect, test, type Page } from '@playwright/test';

import { clickEnemy } from './fixtures/battle';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

async function openBattle(page: Page, portrait: string) {
  const initialSave = createBattleSave();
  await installGameApiMock(page, { initialSave, world: { ...e2eWorld, enemies: e2eWorld.enemies.map((enemy) => ({ ...enemy, portrait })) } });
  await page.goto('/battle');
}

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const [name, portrait] of [['no portrait', ''], ['a portrait that does not load', '/assets/characters/gone.png']] as const) {
      test(`an enemy with ${name} shows its name and bars and can be attacked`, async ({ page }) => {
        const attacks: string[] = [];
        page.on('request', (request) => {
          if (request.url().endsWith('/api/v1/player/action') && request.postData()?.includes('battle.attack')) attacks.push(request.postData()!);
        });
        await page.route('**/gone.png', (route) => route.fulfill({ status: 404 }));
        await openBattle(page, portrait);
        const status = page.getByTestId('battle-enemy-status');
        await expect(status).toContainText('Training Wolf', { timeout: 30_000 });
        await expect(status.locator('img')).toHaveCount(0);
        await page.getByTestId('battle-action-attack').click();
        await clickEnemy(page);
        await expect.poll(() => attacks.length).toBe(1);
      });
    }
  });
}
