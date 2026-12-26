import { expect, test } from '@playwright/test';
import { installGameApiMock, openingNarrative, openPainting } from './fixtures/gameApiMock';
import { runsOf } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';

const campaignZeroChoices = ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'];
const campaignZeroSave = (showcase: number) => createBaseSave({
  adventure: createAdventureSession({ campaignZero: true, showcase, choices: campaignZeroChoices }),
});

test('a new player starts Campaign 0 from the painting and lands on its committed opening', async ({ page }) => {
  // Engine commits the opening when the prologue starts, and there is no GM thread yet.
  await installGameApiMock(page, {
    initialSave: createBaseSave({ currentAreaId: 'town' }), initialized: false, codexEventsDelayMs: 300,
    prologue: createAdventureSession({ campaignZero: true, gmThreadId: null, choices: campaignZeroChoices }),
  });
  await page.route('**/prologue/*.webp', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#234"/></svg>' }));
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
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);

  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();
  for (let i = 1; i <= 9; i++) await page.getByRole('img', { name: `Anify intro ${i}`, exact: true }).click();
  await expect(page).toHaveURL(/\/adventure\?area=forest&world=e2e-world$/u);
  await expect(page.getByText(openingNarrative)).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(campaignZeroChoices[0]);
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({ input: '@anify-GM' });
  expect(runs[0].key).toMatch(/^adventure-/u);
});

test('a prologue that another device has already played further is not opened from its start', async ({ page }) => {
  await installGameApiMock(page, {
    initialSave: createBaseSave({ currentAreaId: 'town' }),
    prologue: createAdventureSession({ campaignZero: true, gmThreadId: null, turnCount: 3 }),
  });
  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();
  await expect(page.getByTestId('adventure-refusal-notice')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-continue')).toBeVisible();
  await expect(page).toHaveURL(/\/explore$/u);
});

test('Campaign 0 immersive turns reach the GM as plain actions', async ({ page }) => {
  await installGameApiMock(page, { initialSave: campaignZeroSave(0) });
  const runs = runsOf(page);
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-immersive-mode-toggle').click();
  await page.getByRole('textbox').fill('Touch the sealed door');
  await page.getByRole('textbox').press('Enter');
  await expect.poll(() => runs.map(({ input }) => input)).toEqual(['Touch the sealed door']);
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
