import { expect, test } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { installLocalGateway, useRealAccounts } from '../../e2e/fixtures/local.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';
import { installAccounts } from '../explore-ue-build/accounts.ts';

test('beside the debug panel a player gets from the login page into an isolated apartment, which reports its frames', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await useRealAccounts(page);
  await installAccounts(context);
  await installLocalGateway(page, { account: { email: 'e2e-user@example.test', password: 'synthetic' } });
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.route('**/games.json', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { games: [] } }));

  await page.goto('/me');
  const app = page.frameLocator('iframe[name="anify-page"]');
  await expect(page).toHaveURL(/\/login$/);
  await app.locator('input[type="email"]').fill('e2e-user@example.test');
  await app.locator('input[type="password"]').fill('synthetic');
  await app.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByTestId('dev-jump-apartment').click();
  const scene = app.frameLocator('[data-testid="explore-ue"] iframe');
  await expect(scene.locator('#isolated')).toHaveText('true');
  await expect(app.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');

  const fps = page.getByTestId('dev-fps');
  const frames = { type: 'anify.scene.frames', fps: 57 };
  // The page itself is not the scene.
  await app.locator('html').evaluate((_, message) => window.postMessage({ ...message, fps: 1 }, origin), frames);
  await expect(fps).toHaveText(/没有|none/);
  await scene.locator('html').evaluate((_, message) => parent.postMessage(message, document.referrer), frames);
  await expect(fps).toHaveText('57');
  await expect(fps).toHaveText(/没有|none/);
});
