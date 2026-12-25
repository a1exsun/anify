import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

for (const terminal of ['completed', 'failed'] as const) {
  test(`adventure shows native progress before text, reconnects, and clears it when ${terminal}`, async ({ page }) => {
    const output = 'The path opens before you.';
    await installGameApiMock(page, { initialSave: createBaseSave(), codexOutput: output });
    let releaseTool = () => {};
    let releaseText = () => {};
    let releaseFinish = () => {};
    const toolGate = new Promise<void>(resolve => { releaseTool = resolve; });
    const textGate = new Promise<void>(resolve => { releaseText = resolve; });
    const finishGate = new Promise<void>(resolve => { releaseFinish = resolve; });
    let finished = false;
    let connections = 0;
    const cursors: Array<string | string[] | undefined> = [];
    const server = createServer(async (request, response) => {
      const headers = { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (request.method === 'OPTIONS') { response.writeHead(204, headers).end(); return; }
      response.writeHead(200, headers);
      cursors.push(request.headers['last-event-id']);
      const send = (seq: number, event: string, fields: object) => response.write(
        `id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', messageId: 'reply', ...fields })}\n\n`,
      );
      connections++;
      if (connections === 1) {
        send(1, 'run.started', {});
        send(2, 'run.progress', { progress: { phase: 'tool', state: 'in_progress', tool: 'anify_save_get' } });
        await toolGate;
        send(3, 'run.progress', { progress: { phase: 'tool', state: 'completed', tool: 'anify_save_get' } });
        response.end();
        return;
      }
      send(4, 'run.progress', { progress: { phase: 'thinking', state: 'in_progress' } });
      await textGate;
      send(5, 'message.delta', { delta: output });
      await finishGate;
      finished = true;
      if (terminal === 'completed') send(6, 'message.completed', { text: output });
      send(7, terminal === 'completed' ? 'run.completed' : 'run.failed', { status: terminal, ...(terminal === 'failed' ? { error: 'RUN_TIMEOUT' } : {}) });
      response.end();
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test port.');
    await page.route('**/api/codex/v1/runs/e2e-run/events', route => route.continue({ url: `http://127.0.0.1:${address.port}/events` }));
    await page.route('**/api/codex/v1/runs/e2e-run', route => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ runId: 'e2e-run', status: finished ? terminal : 'running', finalResponse: finished && terminal === 'completed' ? output : null, error: terminal === 'failed' ? 'RUN_TIMEOUT' : null, thread: { id: 'gm:e2e-adventure', kind: 'gm' } }),
    }));
    try {
      await page.goto('/adventure?world=e2e-world&area=forest');
      await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
      await page.getByRole('textbox').fill('Inspect the path');
      await page.getByRole('textbox').press('Enter');
      const status = page.getByTestId('codex-run-status');
      await expect(status).toContainText('Reading the adventure save');
      await expect(status).not.toContainText('anify_save_get');
      await expect(page.getByText('GM', { exact: true })).toHaveCount(0);
      expect(finished).toBe(false);
      releaseTool();
      await expect(status).toContainText('Thinking about the story');
      expect(cursors).toEqual([undefined, '3']);
      releaseText();
      await expect(status).toContainText('Writing the reply');
      await expect(page.getByText(output, { exact: true })).toBeVisible();
      expect(finished).toBe(false);
      await page.screenshot({ path: test.info().outputPath('progress.png') });
      releaseFinish();
      await expect(status).toHaveCount(0);
      if (terminal === 'failed') await expect(page.getByText(/AI response timed out/)).toBeVisible();
    } finally {
      releaseTool(); releaseText(); releaseFinish();
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
}
