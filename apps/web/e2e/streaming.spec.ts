import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

test('the first streamed character is visible before the server completes the turn', async ({ page }) => {
  const initialSave = createBaseSave();
  initialSave.adventure = null;
  initialSave.pendingAdventureOriginAreaId = 'town';
  initialSave.battleState = null;
  initialSave.resumeCheckpoint = { ...initialSave.resumeCheckpoint, stateNode: 'adventure.ready' };
  const output = '首字流式验证。\n[CHOICES: ["前进","观察","等待"]]';
  await installGameApiMock(page, { initialSave, codexOutput: output, commitNewAdventure: false });
  let release: (() => void) | undefined;
  let completed = false;
  const server = createServer(async (_request, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' });
    const send = (seq: number, event: string, fields: object) => response.write(
      `id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', messageId: 'stream-message', ...fields })}\n\n`,
    );
    send(1, 'run.started', {});
    send(2, 'message.delta', { delta: '首' });
    await new Promise<void>((resolve) => { release = resolve; });
    send(3, 'message.delta', { delta: output.slice(1) });
    send(4, 'message.completed', { text: output });
    send(5, 'run.completed', { status: 'completed' });
    completed = true;
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing streaming test port.');
  await page.route('**/api/codex/v1/runs/e2e-run/events', (route) => route.continue({ url: `http://127.0.0.1:${address.port}/events` }));
  try {
    await page.goto('/adventure?world=e2e-world&area=forest');
    await expect(page.getByText('首', { exact: true })).toBeVisible();
    expect(completed).toBe(false);
    release?.();
    await expect(page.getByText('首字流式验证。', { exact: true })).toBeVisible();
    await expect(page.getByText('[CHOICES:', { exact: false })).toHaveCount(0);
  } finally {
    release?.();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('a D20 card precedes streamed narration and remains first after completion and reload', async ({ page }) => {
  const checkTitle = 'Streaming Perception';
  const narrative = 'You spot fresh tracks beneath the branches.';
  const check = `[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: checkTitle, description: '15 vs DC 12 — success.' })}]`;
  const ending = '\n[CHOICES: ["Advance","Observe","Wait"]]';
  const output = `${check}\n${narrative}${ending}`;
  await installGameApiMock(page, { initialSave: createBaseSave(), codexOutput: output });
  let releaseNarrative = () => {};
  let releaseCompletion = () => {};
  const narrativeGate = new Promise<void>((resolve) => { releaseNarrative = resolve; });
  const completionGate = new Promise<void>((resolve) => { releaseCompletion = resolve; });
  let completed = false;
  const server = createServer(async (_request, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' });
    const send = (seq: number, event: string, fields: object) => response.write(
      `id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', messageId: 'check-stream-message', ...fields })}\n\n`,
    );
    send(1, 'run.started', {});
    send(2, 'message.delta', { delta: check });
    await narrativeGate;
    send(3, 'message.delta', { delta: `\n${narrative}` });
    await completionGate;
    send(4, 'message.delta', { delta: ending });
    send(5, 'message.completed', { text: output });
    send(6, 'run.completed', { status: 'completed' });
    completed = true;
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing streaming test port.');
  await page.route('**/api/codex/v1/runs/e2e-run/events', (route) => route.continue({ url: `http://127.0.0.1:${address.port}/events` }));
  const checkCard = page.getByRole('heading', { name: checkTitle, exact: true });
  const narration = page.getByText(narrative, { exact: true });
  const expectCheckBeforeNarration = async () => {
    await expect(checkCard).toHaveCount(1);
    await expect(narration).toBeVisible();
    const checkBounds = await checkCard.boundingBox();
    const narrationBounds = await narration.boundingBox();
    expect(checkBounds).not.toBeNull();
    expect(narrationBounds).not.toBeNull();
    expect(checkBounds!.y).toBeLessThan(narrationBounds!.y);
  };
  try {
    await page.goto('/adventure?world=e2e-world&area=forest');
    await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
    await page.getByRole('textbox').fill('Inspect the tracks');
    await page.getByRole('textbox').press('Enter');
    await expect(checkCard).toBeVisible();
    await expect(narration).toHaveCount(0);
    await expect(page.getByText('[SYSTEM_MESSAGE:', { exact: false })).toHaveCount(0);
    expect(completed).toBe(false);
    releaseNarrative();
    await expectCheckBeforeNarration();
    expect(completed).toBe(false);
    releaseCompletion();
    await expect(page.getByTestId('adventure-message').filter({ has: checkCard })).toBeVisible();
    await expectCheckBeforeNarration();
    await page.reload();
    await expectCheckBeforeNarration();
  } finally {
    releaseNarrative();
    releaseCompletion();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
