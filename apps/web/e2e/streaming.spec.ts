import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { streamRun } from './fixtures/stream';

test('the first streamed character is visible before the server completes the turn', async ({ page }) => {
  const initialSave = createBaseSave();
  initialSave.adventure = null;
  initialSave.pendingAdventureOriginAreaId = 'town';
  initialSave.battleState = null;
  initialSave.resumeCheckpoint = { ...initialSave.resumeCheckpoint, stateNode: 'adventure.ready' };
  const output = '首字流式验证。\n[CHOICES: ["前进","观察","等待"]]';
  await installGameApiMock(page, { initialSave, codexOutput: output, commitNewAdventure: false });
  const { promise: rest, resolve: release } = Promise.withResolvers<void>();
  let completed = false;
  await streamRun(page, async (send) => {
    send('run.started', {});
    send('message.delta', { delta: '首' });
    await rest;
    send('message.delta', { delta: output.slice(1) });
    send('message.completed', { text: output });
    send('run.completed', { status: 'completed' });
    completed = true;
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByText('首', { exact: true })).toBeVisible();
  expect(completed).toBe(false);
  release();
  await expect(page.getByText('首字流式验证。', { exact: true })).toBeVisible();
  await expect(page.getByText('[CHOICES:', { exact: false })).toHaveCount(0);
});

test('a D20 card precedes streamed narration and remains first after completion and reload', async ({ page }) => {
  const checkTitle = 'Streaming Perception';
  const narrative = 'You spot fresh tracks beneath the branches.';
  const check = `[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: checkTitle, description: '15 vs DC 12 — success.' })}]`;
  const ending = '\n[CHOICES: ["Advance","Observe","Wait"]]';
  const output = `${check}\n${narrative}${ending}`;
  await installGameApiMock(page, { initialSave: createBaseSave(), codexOutput: output });
  const narration = Promise.withResolvers<void>();
  const completion = Promise.withResolvers<void>();
  let completed = false;
  await streamRun(page, async (send) => {
    send('run.started', {});
    send('message.delta', { delta: check });
    await narration.promise;
    send('message.delta', { delta: `\n${narrative}` });
    await completion.promise;
    send('message.delta', { delta: ending });
    send('message.completed', { text: output });
    send('run.completed', { status: 'completed' });
    completed = true;
  });
  const checkCard = page.getByRole('heading', { name: checkTitle, exact: true });
  const reply = page.getByText(narrative, { exact: true });
  const expectCheckBeforeNarration = async () => {
    await expect(checkCard).toHaveCount(1);
    await expect(reply).toBeVisible();
    expect((await checkCard.boundingBox())!.y).toBeLessThan((await reply.boundingBox())!.y);
  };
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await page.getByRole('textbox').fill('Inspect the tracks');
  await page.getByRole('textbox').press('Enter');
  await expect(checkCard).toBeVisible();
  await expect(reply).toHaveCount(0);
  await expect(page.getByText('[SYSTEM_MESSAGE:', { exact: false })).toHaveCount(0);
  expect(completed).toBe(false);
  narration.resolve();
  await expectCheckBeforeNarration();
  expect(completed).toBe(false);
  completion.resolve();
  await expect(page.getByTestId('adventure-message').filter({ has: checkCard })).toBeVisible();
  await expectCheckBeforeNarration();
  await page.reload();
  await expectCheckBeforeNarration();
});

test('a battle in the story reads the save once, however many pieces the next reply has', async ({ page }) => {
  const battle = '[BATTLE: {"enemyId":"training-wolf"}]';
  const pieces = Array.from({ length: 15 }, (_, index) => `Step ${index + 1}. `);
  // The same enemy comes back.
  const output = `${pieces.join('')}\n${battle}`;
  const initialSave = createBaseSave();
  initialSave.adventure!.choices = [];
  await installGameApiMock(page, { initialSave, codexOutput: output });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { nextCursor: null, messages: [
    { id: 'fight', runId: 'fight', role: 'assistant', content: `The Training Wolf lunges.\n${battle}` },
  ] } }));
  const { promise: rest, resolve: release } = Promise.withResolvers<void>();
  await streamRun(page, async (send) => {
    send('run.started', {});
    for (const delta of pieces) {
      send('message.delta', { delta });
      await page.waitForTimeout(50);
    }
    await rest;
    send('message.completed', { text: output });
    send('run.completed', { status: 'completed' });
  });
  let reads = 0;
  page.on('request', (request) => { if (request.method() === 'GET' && request.url().endsWith('/api/v1/player/save')) reads++; });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Go on');
  // The page and the battle each read it.
  await expect.poll(() => reads).toBe(2);
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByText('Step 15.', { exact: false })).toBeVisible();
  expect(reads).toBe(2);
  release();
  // The end of the turn and the new battle each read it.
  await expect.poll(() => reads).toBe(4);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Go on');
  expect(reads).toBe(4);
});
