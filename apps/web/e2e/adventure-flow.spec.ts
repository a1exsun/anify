import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';

function commandsOf(page: Page): string[] {
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/player/action') commands.push(request.postDataJSON().command);
  });
  return commands;
}

test('the middle of the battle dock goes home and keeps the battle', async ({ page }) => {
  const commands = commandsOf(page);
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.goto('/battle');
  await page.getByTestId('battle-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page).toHaveURL(/:\d+\/$/u);
  expect(commands).not.toContain('battle.flee');
  await openPainting(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('battle-enemy')).toHaveText('Training Wolf');
});
