import { expect, test } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { streamRun } from './fixtures/stream';

const groupThreadId = 'character:anify-lynn+anify-lyra';

test('team history shares private-chat action rendering and preserves speakers and player text', async ({ page }) => {
  await installGameApiMock(page);
  await page.route('**/api/codex/v1/messages?**', route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    if (threadId !== groupThreadId && threadId !== 'character:anify-lynn') return route.fallback();
    const content = threadId === groupThreadId
      ? 'Lynn Tale: [微笑] 跟我来。[举起提灯] 小心脚下。\nLyra: [点头] 我来殿后。'
      : '[靠近] 我在听。';
    return route.fulfill({ json: { messages: [
      { id: 'player', role: 'user', content: '[这是玩家原话]' },
      { id: 'reply', role: 'assistant', content },
    ], nextCursor: null } });
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await expect(page.getByText('[这是玩家原话]', { exact: true })).toBeVisible();
  for (const action of ['微笑', '举起提灯', '点头']) {
    const paragraph = page.locator('p').filter({ hasText: new RegExp(`^${action}$`, 'u') });
    await expect(paragraph).toBeVisible();
    await expect(paragraph).toHaveClass(/text-center/u);
    await expect(page.getByText(`[${action}]`, { exact: true })).toHaveCount(0);
  }
  for (const [dialogue, speaker] of [['跟我来。', 'Lynn'], ['小心脚下。', 'Lynn'], ['我来殿后。', 'Lyra']]) {
    const paragraph = page.locator('p').filter({ hasText: new RegExp(`^${dialogue}$`, 'u') });
    await expect(paragraph).toHaveClass(/text-slate-900/u);
    const row = page.locator('div.flex.w-full.items-end.gap-3').filter({ has: paragraph });
    await expect(row.getByRole('img', { name: speaker, exact: true })).toBeVisible();
    await expect(row.getByText(speaker, { exact: true })).toBeVisible();
  }
  await expect(page.locator('p').filter({ hasText: /^(微笑|跟我来。|举起提灯|小心脚下。|点头|我来殿后。)$/u }))
    .toHaveText(['微笑', '跟我来。', '举起提灯', '小心脚下。', '点头', '我来殿后。']);
  await page.locator('span.sr-only').filter({ hasText: /^Lynn$/u }).locator('..').click();
  await expect(page.getByText('靠近', { exact: true })).toBeVisible();
  await expect(page.getByText('我在听。', { exact: true })).toBeVisible();

  // Nobody is left to talk to, so the page goes back to the story instead of an empty chat without tabs.
  const alone = createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'], partyCharacterIds: [] }) });
  await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: createRemoteRecord(alone), pending: false, prologue: 'completed' } }));
  await page.evaluate(async (module) => (await import(module)).reloadSave(), '/src/hooks/useSave.ts');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
});

test('team actions split from streaming dialogue and render identically after reload', async ({ page }) => {
  const output = 'Lynn: Hello. [lifts the lantern] Look here.\nLyra: [nods] I see.';
  const firstChunk = 'Lynn: Hello. [lifts';
  await installGameApiMock(page, { codexOutput: output });
  let completed = false;
  const { promise: rest, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/api/codex/v1/messages?**', route => {
    if (new URL(route.request().url()).searchParams.get('threadId') !== groupThreadId) return route.fallback();
    return route.fulfill({ json: { messages: completed ? [
      { id: 'player', role: 'user', content: 'Show me the trail' },
      { id: 'reply', role: 'assistant', content: output },
    ] : [], nextCursor: null } });
  });
  await streamRun(page, async (send) => {
    send('message.delta', { delta: firstChunk });
    await rest;
    send('message.delta', { delta: output.slice(firstChunk.length) });
    send('message.completed', { text: output });
    send('run.completed', { status: 'completed' });
    completed = true;
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await page.getByRole('textbox').fill('Show me the trail');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Hello.', { exact: true })).toBeVisible();
  await expect(page.getByText('[lifts', { exact: false })).toHaveCount(0);
  expect(completed).toBe(false);
  // Shell allows one run per player, so the story waits for the team.
  await page.getByText('Adventure', { exact: true }).locator('..').click();
  await expect(page.getByTestId('adventure-choice-0')).toBeDisabled();
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  release();
  await expect(page.getByText('lifts the lantern', { exact: true })).toBeVisible();
  await expect(page.getByText('nods', { exact: true })).toBeVisible();
  await expect(page.getByText('I see.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await page.reload();
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await expect(page.locator('p').filter({ hasText: /^(Hello\.|lifts the lantern|Look here\.|nods|I see\.)$/u }))
    .toHaveText(['Hello.', 'lifts the lantern', 'Look here.', 'nods', 'I see.']);
});
