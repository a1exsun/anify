import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';

test('the story leads back to the battle after the save could not be read', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  let failures = 1;
  await page.route('**/api/v1/player/save', (route) => route.request().method() === 'GET' && failures-- > 0 ? route.abort() : route.fallback());
  await page.goto('/battle');
  await page.getByTestId('battle-return-adventure').click({ timeout: 30_000 });
  await page.getByTestId('adventure-start-retry').click({ timeout: 30_000 });
  await expect(page.getByTestId('battle-enemy-status')).toContainText('Training Wolf');
  await expect(page).toHaveURL(/\/battle/u);
});

test('a battle outside an adventure area opens instead of the map', async ({ page }) => {
  await installGameApiMock(page, { initialSave: { ...createBattleSave(), currentAreaId: 'town' } });
  await page.goto('/?mode=chat');
  await expect(page.getByTestId('chat-input-root').getByRole('textbox')).toBeEnabled({ timeout: 30_000 });
  await page.evaluate(() => history.pushState({}, '', '/adventure'));
  await expect(page.getByTestId('battle-enemy-status')).toContainText('Training Wolf');
  await expect(page).toHaveURL(/\/battle/u);
});

test('the story shows the enemy with the defense of the battle until the page of the battle is there', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { nextCursor: null, messages: [
    { id: 'fight', runId: 'fight', role: 'assistant', content: 'The Training Wolf lunges.\n[BATTLE: {"enemyId":"training-wolf"}]' },
  ] } }));
  const { promise: shown, resolve: release } = Promise.withResolvers<void>();
  await page.route(/\/battle\.tsx\?/, async (route) => { await shown; await route.fallback(); });
  await page.goto('/adventure?world=e2e-world&area=forest');
  // The wolf has an agility of 5, which Engine also counts as its defense.
  for (const stat of ['HP 24', 'ATK 4', 'DEF 5', 'AGI 5']) await expect(page.getByText(stat, { exact: true })).toBeVisible();
  release();
  await expect(page).toHaveURL(/\/battle/u);
});
