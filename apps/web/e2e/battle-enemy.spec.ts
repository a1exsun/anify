import { expect, test, type Page } from '@playwright/test';

import { clickEnemy } from './fixtures/battle';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

const focused = (page: Page) => page.getByTestId('battle-focused-enemy');

async function openBattle(page: Page, portrait: string, party = ['lynn', 'lyra']) {
  const initialSave = createBattleSave();
  initialSave.adventure!.partyCharacterIds = party;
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

    // One ally stands right in front of the enemy, two stand beside it.
    for (const party of [[], ['lynn'], ['lynn', 'lyra']]) {
      test(`an enemy behind ${party.length} allies can be hit anywhere in an area of 44 by 44 pixels`, async ({ page }) => {
        await openBattle(page, '/assets/characters/Cas-Oravita.png', party);
        const status = page.getByTestId('battle-enemy-status');
        for (const [dx, dy] of [[-21, 1], [21, 1], [-21, 43], [21, 43]]) {
          await expect(status).toBeInViewport({ ratio: 1, timeout: 30_000 });
          const { x, y, width, height } = (await status.boundingBox())!;
          await page.mouse.click(x + width / 2 + dx, y + height / 2 + dy);
          await expect(focused(page), `${dx},${dy} from the name`).toHaveCount(1);
          await page.reload();
        }
      });
    }
  });
}

test('the allies beside the enemy keep their own area', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openBattle(page, '/assets/characters/Cas-Oravita.png');
  await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 1, timeout: 30_000 });
  await page.mouse.click(90, 250);
  await expect(page.getByTestId('battle-chat-input').getByRole('textbox')).toBeEnabled();
  await expect(focused(page)).toHaveCount(0);
});
