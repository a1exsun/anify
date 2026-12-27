import { expect, test } from '@playwright/test';
import { installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { runsOf } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';

const prologueSave = (prologueStep: number) => createBaseSave({ adventure: createAdventureSession({ prologueStep }) });

test('a prologue that another device has already played further is not opened from its start', async ({ page }) => {
  await installGameApiMock(page, {
    initialSave: createBaseSave({ currentAreaId: 'town' }),
    prologue: createAdventureSession({ prologueStep: 2, gmThreadId: null }),
  });
  await openPainting(page);
  await expect(page.getByTestId('adventure-entry-own')).toHaveCount(0);
  await page.getByTestId('adventure-entry-prologue').click();
  await expect(page.getByTestId('adventure-refusal-notice')).toBeVisible();
  await expect(page.getByTestId('adventure-entry-continue')).toBeVisible();
  await expect(page).toHaveURL(/\/explore$/u);
});

test('immersive turns of the prologue reach the GM as plain actions', async ({ page }) => {
  await installGameApiMock(page, { initialSave: prologueSave(0) });
  const runs = runsOf(page);
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-immersive-mode-toggle').click();
  await page.getByRole('textbox').fill('Touch the sealed door');
  await page.getByRole('textbox').press('Enter');
  await expect.poll(() => runs.map(({ input }) => input)).toEqual(['Touch the sealed door']);
});

test('the memory controls of the prologue follow the unlocks of Engine, each by itself', async ({ page }) => {
  // Four steps unlock the video but not yet the album.
  await installGameApiMock(page, { initialSave: prologueSave(4) });
  await page.route('**/api/v1/adventure-media?**', route => route.fulfill({ json: { tasks: [] } }));
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await expect(page.getByTestId('adventure-video-button')).toBeEnabled();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
});

test('a player who has finished the prologue goes on from the painting with their own save', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/v1/player/')) writes.push(request.url().split('/player/')[1]);
  });
  await openPainting(page);
  await expect(page.getByTestId('adventure-entry-prologue')).toHaveCount(0);
  await page.getByTestId('adventure-entry-own-forest').click();
  await expect(page).toHaveURL(/\/adventure/u);
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  // No companion and no other save was made on the way.
  expect(writes).toEqual(['action']);
});
