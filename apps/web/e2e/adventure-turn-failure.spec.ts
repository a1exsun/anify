import { expect, test, type Locator, type Page } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import type { CodexHistoryMessage, CreateCodexRunRequest } from '../src/lib/codex-shell/types';

const unavailable = 'AI 服务暂时不可用，请重试。';
const story = '喷泉后的小门开了。';

/** Shell keeps the message of the player for every run, and a reply only for a completed one. */
async function openAdventure(page: Page) {
  await page.addInitScript(() => localStorage.setItem('anify-settings', JSON.stringify({ version: 0, state: { display: { language: 'zh' } } })));
  const save = createBaseSave({ language: 'zh' });
  const threadId = save.adventure!.gmThreadId!;
  await installGameApiMock(page, { initialSave: save });
  const shell = { fails: true, runs: 0, answer: Promise.resolve() };
  const messages: CodexHistoryMessage[] = [{ id: 'opening', runId: 'opening', threadId, role: 'assistant', content: '你来到喷泉边。' }];
  const failed = new Set<string>();
  await page.route('**/api/v1/player/save', route => route.fulfill({ json: { initialized: true, record: createRemoteRecord(save) } }));
  await page.route('**/api/codex/v1/messages?**', route => new URL(route.request().url()).searchParams.get('threadId') === threadId
    ? route.fulfill({ json: { messages, nextCursor: null } }) : route.fulfill({ json: { messages: [], nextCursor: null } }));
  await page.route('**/api/codex/v1/runs', route => {
    const runId = `turn-${++shell.runs}`;
    messages.push({ id: `user:${runId}`, runId, threadId, role: 'user', content: (route.request().postDataJSON() as CreateCodexRunRequest).input });
    if (shell.fails) failed.add(runId);
    else {
      messages.push({ id: `assistant:${runId}`, runId, threadId, role: 'assistant', content: story });
      save.adventure!.turnCount++;
    }
    return route.fulfill({ json: { runId, status: 'queued', thread: { id: threadId, kind: 'gm' } } });
  });
  const result = (url: string) => {
    const runId = /turn-\d+/u.exec(url)![0];
    return failed.has(runId) ? { runId, status: 'failed', error: 'RUN_PROVIDER_UNAVAILABLE' } : { runId, status: 'completed', finalResponse: story };
  };
  await page.route('**/api/codex/v1/runs/turn-*', route => route.fulfill({ json: { ...result(route.request().url()), thread: { id: threadId, kind: 'gm' } } }));
  await page.route('**/api/codex/v1/runs/turn-*/events', async route => {
    await shell.answer;
    const run = result(route.request().url());
    return route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.${run.status}\ndata: ${JSON.stringify({ ...run, text: run.finalResponse })}\n\n` });
  });
  await page.goto('/adventure');
  return { shell, choice: save.adventure!.choices[0] };
}

test('a failed turn shows its choice once however often it is retried, and still says so after reopening', async ({ page }) => {
  const { shell, choice } = await openAdventure(page);
  const transcript = page.getByTestId('adventure-message');
  const button = page.getByTestId('adventure-choice-0');
  for (let runs = 1; runs <= 3; runs++) {
    await button.click();
    await expect.poll(() => shell.runs).toBe(runs);
    await expect(button).toBeEnabled();
    await expect(transcript).toContainText(['你来到喷泉边。', choice, unavailable]);
    await expect(transcript).toHaveCount(3);
  }

  await page.reload();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, unavailable]);
  await expect(transcript).toHaveCount(3);
  await expect(button).toBeEnabled();
  expect(shell.runs).toBe(3);

  // The page brings the retried choice to the middle like any other new input.
  shell.fails = false;
  let answer!: () => void;
  shell.answer = new Promise(resolve => { answer = resolve; });
  await button.click();
  await expect(transcript).toHaveCount(2);
  const middle = async (part: Locator) => { const box = (await part.boundingBox())!; return box.y + box.height / 2; };
  await expect.poll(async () => Math.abs(await middle(transcript.nth(1)) - await middle(page.getByTestId('adventure-history')))).toBeLessThan(2);
  answer();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story]);
  await expect(transcript).toHaveCount(3);
  await page.reload();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story]);
  await expect(transcript).toHaveCount(3);

  // The same choice in a later turn is a new one.
  await button.click();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story, choice, story]);
});
