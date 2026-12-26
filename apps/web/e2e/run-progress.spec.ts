import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { streamRun } from './fixtures/stream';

for (const terminal of ['completed', 'failed', 'lost'] as const) {
  test(`adventure shows native progress before text, reconnects, and clears it when ${terminal}`, async ({ page }) => {
    const output = 'The path opens before you.';
    await installGameApiMock(page, { initialSave: createBaseSave(), codexOutput: output });
    const [tool, text, finish] = Array.from({ length: 3 }, () => Promise.withResolvers<void>());
    let finished = false;
    const cursors: Array<string | undefined> = [];
    const error = terminal === 'failed' ? 'RUN_TIMEOUT' : null;
    await streamRun(page, async (send, lastEventId) => {
      const progress = (fields: object) => send('run.progress', { progress: fields });
      if (cursors.push(lastEventId) === 1) {
        send('run.started', {});
        send('message.commentary', { text: '[SYSTEM_MESSAGE: {"tier":"success_with_cost","title":"Perception","description":"15 vs DC 12"}]' });
        send('message.delta', { messageId: 'earlier-message', delta: 'Let me look.' });
        progress({ phase: 'tool', state: 'in_progress', tool: 'anify_save_get' });
        await tool.promise;
        return progress({ phase: 'tool', state: 'completed', tool: 'anify_save_get' });
      }
      progress({ phase: 'thinking', state: 'in_progress' });
      await text.promise;
      send('message.delta', { delta: output });
      await finish.promise;
      finished = true;
      if (terminal === 'lost') return;
      if (!error) send('message.completed', { text: output });
      send(`run.${terminal}`, { status: terminal, ...(error && { error }) });
    });
    await page.route('**/api/codex/v1/runs/e2e-run', route => route.fulfill(finished && terminal === 'lost' ? { status: 404, json: { error: 'No such run.' } } : { json: {
      runId: 'e2e-run', status: finished ? terminal : 'running', finalResponse: finished && !error ? output : null, error, thread: { id: 'gm:e2e-adventure', kind: 'gm' },
    } }));
    await page.goto('/adventure?world=e2e-world&area=forest');
    await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
    await page.getByRole('textbox').fill('Inspect the path');
    await page.getByRole('textbox').press('Enter');
    const status = page.getByTestId('codex-run-status');
    await expect(status).toContainText('Reading the adventure save');
    await expect(status).not.toContainText('anify_save_get');
    await expect(page.getByRole('heading', { name: 'Perception', exact: true })).toBeVisible();
    await expect(page.getByText('GM', { exact: true })).toHaveCount(0);
    expect(finished).toBe(false);
    tool.resolve();
    await expect(status).toContainText('Thinking about the story');
    expect(cursors).toEqual([undefined, '5']);
    text.resolve();
    await expect(status).toContainText('Writing the reply');
    await expect(page.getByText(output, { exact: true })).toBeVisible();
    expect(finished).toBe(false);
    await page.screenshot({ path: test.info().outputPath('progress.png') });
    finish.resolve();
    await expect(status).toHaveCount(0);
    await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
    if (terminal !== 'completed') await expect(page.getByText(terminal === 'failed' ? /AI response timed out/ : /opens before you\.\s+The request did not complete successfully/)).toBeVisible();
  });
}
