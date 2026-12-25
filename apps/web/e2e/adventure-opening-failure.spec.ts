import { expect, test, type Page } from '@playwright/test';
import { installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';

const choices = ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'];
const TEXT = {
  en: { unavailable: 'AI service is temporarily unavailable. Please retry.', failed: 'AI response failed. Please retry.', save: 'Your save could not be loaded.' },
  zh: { unavailable: 'AI 服务暂时不可用，请重试。', failed: 'AI 响应失败，请重试。', save: '无法加载存档，请重试。' },
} as const;
type Language = keyof typeof TEXT;

/** Campaign 0 before its first GM run: Engine has committed its opening, and the player has not seen it. */
async function openCampaignZero(page: Page, language: Language) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(value => localStorage.setItem('anify-settings', JSON.stringify({ version: 0, state: { display: { language: value } } })), language);
  await installGameApiMock(page, {
    initialSave: createBaseSave({ language, adventure: createAdventureSession({ campaignZero: true, gmThreadId: null, choices }) }),
  });
  // Every run fails with this code until it is cleared.
  const shell = { error: 'RUN_PROVIDER_UNAVAILABLE' as string | null, runs: 0 };
  const failed = new Map<string, string>();
  await page.route('**/api/codex/v1/runs', route => {
    shell.runs++;
    if (!shell.error) return route.fallback();
    const runId = `failed-${shell.runs}`;
    failed.set(runId, shell.error);
    return route.fulfill({ json: { runId, status: 'queued', thread: { id: 'gm:e2e-adventure', kind: 'gm' } } });
  });
  const errorOf = (url: string) => failed.get(/failed-\d+/u.exec(url)![0]);
  await page.route('**/api/codex/v1/runs/failed-*', route => route.fulfill({ json: { runId: 'failed', status: 'failed', error: errorOf(route.request().url()) } }));
  await page.route('**/api/codex/v1/runs/failed-*/events', route => route.fulfill({
    contentType: 'text/event-stream',
    body: `id: 1\nevent: run.failed\ndata: ${JSON.stringify({ version: 1, status: 'failed', error: errorOf(route.request().url()) })}\n\n`,
  }));
  return shell;
}

for (const language of ['en', 'zh'] as const) {
  test(`a failed opening offers one explanation and a retry before any choice in ${language}`, async ({ page }) => {
    const shell = await openCampaignZero(page, language);
    const text = TEXT[language];
    const box = page.getByTestId('adventure-start-error');
    const expectOnlyRetry = async (reason: string) => {
      await expect(box).toContainText(reason);
      await expect(page.getByText(reason)).toHaveCount(1);
      await expect(page.getByTestId('adventure-page')).not.toContainText('RUN_');
      await expect(page.getByTestId('adventure-start-retry')).toBeVisible();
      await expect(page.getByTestId(/^adventure-choice-/u)).toHaveCount(0);
      await expect(page.getByRole('textbox')).toBeDisabled();
    };
    await page.goto('/adventure');
    await expectOnlyRetry(text.unavailable);
    // Shell has codes without a text of their own.
    shell.error = 'RUN_OUTPUT_LIMIT';
    for (let runs = 2; runs <= 3; runs++) {
      await page.getByTestId('adventure-start-retry').click();
      await expect.poll(() => shell.runs).toBe(runs);
      await expectOnlyRetry(text.failed);
    }
    await page.reload();
    await expectOnlyRetry(text.failed);
    expect(shell.runs).toBe(3);

    shell.error = null;
    await page.getByTestId('adventure-start-retry').click();
    await expect(page.getByText(openingNarrative)).toBeVisible();
    await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
    await expect(box).toHaveCount(0);

    // A choice that fails later stays there to be chosen again.
    shell.error = 'RUN_PROVIDER_UNAVAILABLE';
    await page.getByTestId('adventure-choice-0').click();
    await expect(page.getByText(text.unavailable)).toBeVisible();
    await expect(box).toHaveCount(0);
    await expect(page.getByTestId('adventure-choice-0')).toHaveText(choices[0]);
    shell.error = null;
    await page.getByTestId('adventure-choice-0').click();
    await expect(page.getByText('The training path continues.')).toBeVisible();
    expect(shell.runs).toBe(6);
  });

  test(`a save that cannot be read is explained without its code in ${language}`, async ({ page }) => {
    const shell = await openCampaignZero(page, language);
    shell.error = null;
    let readable = true;
    await page.route('**/api/v1/player/save', route => readable ? route.fallback() : route.fulfill({ status: 503, json: { error: 'SAVE_STORE_UNAVAILABLE' } }));
    // The answer of the first run finds the save unreadable.
    await page.route('**/api/codex/v1/runs/e2e-run/events', route => { readable = false; return route.fallback(); });
    const box = page.getByTestId('adventure-start-error');
    await page.goto('/adventure');
    await expect(box).toContainText(TEXT[language].save);
    await expect(box).not.toContainText('SAVE_');
    await expect(page.getByTestId(/^adventure-choice-/u)).toHaveCount(0);
    readable = true;
    await page.getByTestId('adventure-start-retry').click();
    await expect(page.getByText(openingNarrative)).toBeVisible();
    await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
    await expect(box).toHaveCount(0);
  });
}
