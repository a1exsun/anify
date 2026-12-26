import { expect, test } from '@playwright/test';

import { openingNarrative } from './fixtures/gameApiMock';
import { storeLanguage } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { refuseCapacity, Shell } from './fixtures/shell';

const choices = ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'];
const text = { unavailable: 'AI 服务暂时不可用，请重试。', failed: 'AI 响应失败，请重试。' };

/** Campaign 0 before its first GM run: Engine has committed its opening, and the player has not seen it. */
const campaignZero = (language: 'en' | 'zh') => createBaseSave({ language, adventure: createAdventureSession({ campaignZero: true, gmThreadId: null, choices }) });

test('a failed opening offers one explanation and a retry before any choice', async ({ page }) => {
  // Every run fails with this code until it is cleared.
  let error: string | undefined = 'RUN_PROVIDER_UNAVAILABLE';
  const shell = new Shell(campaignZero('zh'), (run) => {
    run.error = error;
    const adventure = shell.save.adventure!;
    if (error) return;
    run.text = adventure.gmThreadId ? 'The path continues.' : openingNarrative;
    adventure.gmThreadId = run.threadId;
  });
  await storeLanguage(page, 'zh');
  shell.opening = null;
  await shell.install(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const box = page.getByTestId('adventure-start-error');
  const expectOnlyRetry = async (reason: string) => {
    await expect(box).toContainText(reason);
    await expect(page.getByText(reason)).toHaveCount(1);
    await expect(page.getByTestId('adventure-page')).not.toContainText('RUN_');
    await expect(page.getByTestId('adventure-start-retry')).toBeVisible();
    await expect(page.getByTestId(/^adventure-choice-/u)).toHaveCount(0);
    await expect(page.getByRole('textbox')).toBeDisabled();
  };
  shell.refuse = refuseCapacity;
  await page.goto('/adventure');
  await expect(box).toContainText('另一条回复、图片或视频还在进行');
  await page.reload();
  await expectOnlyRetry('另一条回复、图片或视频还在进行');
  expect(shell.posts).toHaveLength(1);
  await page.getByTestId('adventure-start-retry').click();
  await expectOnlyRetry(text.unavailable);
  // Shell has codes without a text of their own.
  error = 'RUN_OUTPUT_LIMIT';
  for (let runs = 3; runs <= 4; runs++) {
    await page.getByTestId('adventure-start-retry').click();
    await expect.poll(() => shell.posts.length).toBe(runs);
    await expectOnlyRetry(text.failed);
  }
  await page.reload();
  await expectOnlyRetry(text.failed);
  expect(shell.posts).toHaveLength(4);

  error = undefined;
  // The page is reloaded before Shell answers, so the same opening is sent again under the same key.
  await page.route('**/api/codex/v1/runs', () => undefined, { times: 1 });
  const unanswered = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/runs'));
  await page.getByTestId('adventure-start-retry').click();
  const lostKey = (await unanswered).headers()['idempotency-key'];
  await page.reload();
  await expect(page.getByText(openingNarrative)).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(box).toHaveCount(0);
  // Shell would answer a kept key with the old run.
  expect(new Set(shell.posts.map(({ key }) => key)).size).toBe(5);
  expect(shell.posts[4].key).toBe(lostKey);

  // A choice that fails later stays there to be chosen again.
  error = 'RUN_PROVIDER_UNAVAILABLE';
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByText(text.unavailable)).toBeVisible();
  await expect(box).toHaveCount(0);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(choices[0]);
  error = undefined;
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByText('The path continues.')).toBeVisible();
  expect(shell.posts).toHaveLength(7);
});

test('a save that cannot be read is explained without its code', async ({ page }) => {
  let readable = true;
  // The answer of the first run finds the save unreadable.
  const shell = new Shell(campaignZero('en'), (run) => {
    run.text = openingNarrative;
    shell.save.adventure!.gmThreadId = run.threadId;
    readable = false;
  });
  shell.opening = null;
  await shell.install(page);
  await page.route('**/api/v1/player/save', route => readable ? route.fallback() : route.fulfill({ status: 503, json: { error: 'SAVE_STORE_UNAVAILABLE' } }));
  const box = page.getByTestId('adventure-start-error');
  await page.goto('/adventure');
  await expect(box).toContainText('Your save could not be loaded.');
  await expect(box).not.toContainText('SAVE_');
  await expect(page.getByTestId(/^adventure-choice-/u)).toHaveCount(0);
  readable = true;
  await page.getByTestId('adventure-start-retry').click();
  await expect(page.getByText(openingNarrative)).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(box).toHaveCount(0);
});
