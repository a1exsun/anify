import { expect, test } from '@playwright/test';
import { installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { cloneFixture, createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

const campaignZeroChoices = ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'];
const campaignZeroSave = (showcase: number) => createBaseSave({
  adventure: createAdventureSession({ campaignZero: true, showcase, choices: campaignZeroChoices }),
});

test('a new save warms Campaign 0 during the intro and lands on its committed opening', async ({ page }) => {
  // Engine starts a new save inside Campaign 0 with its opening committed and no GM thread yet.
  const initialSave = createBaseSave({
    currentAreaId: 'forest',
    adventure: createAdventureSession({ campaignZero: true, gmThreadId: null, choices: campaignZeroChoices }),
  });
  await installGameApiMock(page, { initialSave, initialized: false, introCompleted: false, codexEventsDelayMs: 300 });
  await page.route('**/intro/*.png', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#234"/></svg>' }));
  const runs: Array<{ input?: string; key?: string }> = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/codex/v1/runs') {
      runs.push({ input: request.postDataJSON().input, key: request.headers()['idempotency-key'] });
    }
  });

  await page.goto('/landing');
  await page.getByRole('button', { name: /English/ }).focus();
  await page.getByRole('button', { name: /English/ }).press('Enter');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByRole('textbox').fill('E2E Player');
  await page.getByRole('button', { name: 'Begin Adventure', exact: true }).click();

  await expect(page.getByRole('img', { name: 'Anify intro 1', exact: true })).toBeVisible();
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ input: '@anify-GM' });
  expect(runs[0].key).toMatch(/^adventure-opening-e2e-adventure-/u);

  for (let i = 1; i <= 9; i++) await page.getByRole('img', { name: `Anify intro ${i}`, exact: true }).click();
  await expect(page).toHaveURL(/\/adventure\?area=forest&world=e2e-world$/u);
  await expect(page.getByText(openingNarrative)).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(campaignZeroChoices[0]);
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  expect(runs).toHaveLength(1);
});

test('a town without stock offers only its adventure entry', async ({ page }) => {
  const world = cloneFixture(e2eWorld);
  const town = world.areas.find(area => area.id === 'town')!;
  delete town.shopItemIds;
  await installGameApiMock(page, { world, initialSave: createBaseSave({ currentAreaId: 'town' }) });

  await page.goto('/explore?world=e2e-world&area=town');
  await expect(page.getByTestId('explore-interact-start-adventure-forest')).toBeVisible();
  await expect(page.getByTestId('explore-interact-town-shop')).toHaveCount(0);
});

test('Campaign 0 immersive turns reach the GM as plain actions', async ({ page }) => {
  await installGameApiMock(page, { initialSave: campaignZeroSave(0) });
  const inputs: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/codex/v1/runs') inputs.push(request.postDataJSON().input);
  });
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-immersive-mode-toggle').click();
  await page.getByRole('textbox').fill('Touch the sealed door');
  await page.getByRole('textbox').press('Enter');
  await expect.poll(() => inputs).toEqual(['Touch the sealed door']);
});

for (const [showcase, video, album] of [[3, false, false], [4, true, false], [5, true, true]] as const) {
  test(`Campaign 0 memory controls follow the Engine unlocks after ${showcase} showcase steps`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: campaignZeroSave(showcase) });
    await page.route('**/api/v1/adventure-media?**', route => route.fulfill({ json: { tasks: [] } }));
    await page.goto('/adventure');
    await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
    await page.getByTestId('adventure-quick-actions-toggle').click();
    for (const [control, unlocked] of [['adventure-video-button', video], ['adventure-summary-button', album]] as const) {
      if (unlocked) await expect(page.getByTestId(control)).toBeEnabled();
      else await expect(page.getByTestId(control)).toBeDisabled();
    }
  });
}
