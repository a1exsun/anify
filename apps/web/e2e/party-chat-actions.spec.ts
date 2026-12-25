import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';

const groupThreadId = 'character:anify-lynn+anify-lyra';

test('team history shares private-chat action rendering and preserves speakers and player text', async ({ page }) => {
  await installGameApiMock(page);
  await page.route('**/api/codex/v1/messages?**', route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    if (threadId !== groupThreadId && threadId !== 'character:anify-lynn') return route.fallback();
    const content = threadId === groupThreadId
      ? 'Lynn: [微笑] 跟我来。[举起提灯] 小心脚下。\nLyra: [点头] 我来殿后。'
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
});

test('team actions split from streaming dialogue and render identically after reload', async ({ page }) => {
  const output = 'Lynn: Hello. [lifts the lantern] Look here.\nLyra: [nods] I see.';
  const firstChunk = 'Lynn: Hello. [lifts';
  await installGameApiMock(page, { codexOutput: output });
  let completed = false;
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/codex/v1/messages?**', route => {
    if (new URL(route.request().url()).searchParams.get('threadId') !== groupThreadId) return route.fallback();
    return route.fulfill({ json: { messages: completed ? [
      { id: 'player', role: 'user', content: 'Show me the trail' },
      { id: 'reply', role: 'assistant', content: output },
    ] : [], nextCursor: null } });
  });
  const server = createServer(async (_request, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' });
    const send = (id: number, event: string, fields: object) => response.write(
      `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify({ runId: 'e2e-run', messageId: 'party-reply', ...fields })}\n\n`,
    );
    send(1, 'message.delta', { delta: firstChunk });
    await gate;
    send(2, 'message.delta', { delta: output.slice(firstChunk.length) });
    send(3, 'message.completed', { text: output });
    send(4, 'run.completed', { status: 'completed' });
    completed = true;
    response.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing streaming test port.');
  await page.route('**/api/codex/v1/runs/e2e-run/events', route => route.continue({ url: `http://127.0.0.1:${address.port}/events` }));
  try {
    await page.goto('/adventure?world=e2e-world&area=forest');
    await page.getByText('Team Chat', { exact: true }).locator('..').click();
    await page.getByRole('textbox').fill('Show me the trail');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByText('Hello.', { exact: true })).toBeVisible();
    await expect(page.getByText('[lifts', { exact: false })).toHaveCount(0);
    expect(completed).toBe(false);
    release();
    await expect(page.getByText('lifts the lantern', { exact: true })).toBeVisible();
    await expect(page.getByText('nods', { exact: true })).toBeVisible();
    await expect(page.getByText('I see.', { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox')).toBeEnabled();
    await page.reload();
    await page.getByText('Team Chat', { exact: true }).locator('..').click();
    await expect(page.locator('p').filter({ hasText: /^(Hello\.|lifts the lantern|Look here\.|nods|I see\.)$/u }))
      .toHaveText(['Hello.', 'lifts the lantern', 'Look here.', 'nods', 'I see.']);
  } finally {
    release();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
