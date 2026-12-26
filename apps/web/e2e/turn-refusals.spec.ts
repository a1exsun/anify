import { expect, test, type Page } from '@playwright/test';

import type { CreateCodexRunRequest } from '../src/lib/codex-shell/types';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

type Place = 'home' | 'team' | 'story' | 'picture';
interface Shell {
  /** Refuses the next turns with this status and answer. */
  refusal?: [number, Record<string, unknown>];
  /** How an accepted turn ends. */
  end: { status: 'completed' | 'failed' | 'cancelled'; error?: string };
  /** Refuses to tell how a turn ended. */
  lookup?: number;
}

const words = '我们从桥上走';
const input = (page: Page) => page.getByRole('textbox');

/** Shell keeps what the player wrote for every accepted turn, and a reply only for a completed one. */
async function open(page: Page, place: Place, shell: Shell) {
  await page.addInitScript(() => {
    localStorage.setItem('anify-settings', JSON.stringify({ version: 0, state: { display: { language: 'zh' } } }));
    localStorage.setItem('anify-home-chat-mode', 'text');
  });
  await installGameApiMock(page, { initialSave: createBaseSave({ language: 'zh' }) });
  const runs: Array<{ runId: string; threadId: string; input: string; end: Shell['end'] }> = [];
  await page.route('**/api/v1/adventure-media?**', route => route.fulfill({ json: { tasks: [] } }));
  await page.route('**/api/codex/v1/messages?**', route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    return route.fulfill({ json: { nextCursor: null, messages: runs.filter(run => run.threadId === threadId).flatMap(({ runId, input, end }) => [
      { id: `${runId}:u`, runId, threadId, role: 'user', content: input },
      ...(end.status === 'completed' ? [{ id: `${runId}:a`, runId, threadId, role: 'assistant', content: 'Lynn: 好。' }] : []),
    ]) } });
  });
  await page.route('**/api/codex/v1/runs', route => {
    if (shell.refusal) return route.fulfill({ status: shell.refusal[0], json: shell.refusal[1] });
    const body = route.request().postDataJSON() as CreateCodexRunRequest;
    const run = { runId: `turn-${runs.length + 1}`, threadId: body.thread?.id ?? `character:${body.plugins.join('+')}`, input: body.input, end: shell.end };
    runs.push(run);
    return route.fulfill({ status: 202, json: { runId: run.runId, status: 'queued', thread: { id: run.threadId } } });
  });
  await page.route(/\/v1\/runs\/turn-\d+(?:\/events)?$/u, route => {
    const [, runId, events] = /(turn-\d+)(\/events)?$/u.exec(route.request().url())!;
    const { end } = runs.find(run => run.runId === runId)!;
    const text = end.status === 'completed' ? 'Lynn: 好。' : undefined;
    if (events) {
      return route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.${end.status}\ndata: ${JSON.stringify({ runId, ...end, text })}\n\n` });
    }
    if (shell.lookup) return route.fulfill({ status: shell.lookup, json: { error: 'The registry is asleep.' } });
    return route.fulfill({ json: { runId, ...end, finalResponse: text ?? null } });
  });
  await page.goto(place === 'home' ? '/' : '/adventure');
  await show(page, place);
}

async function show(page: Page, place: Place) {
  if (place === 'team') await page.getByText('队伍聊天', { exact: true }).locator('..').click();
}

async function send(page: Page, place: Place) {
  if (place === 'picture') {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    return page.getByTestId('adventure-summary-button').click();
  }
  await input(page).fill(words);
  await input(page).press('Enter');
}

for (const place of ['home', 'team', 'story', 'picture'] as const) {
  test(`${place}: a refused turn is explained in the language of the player, never in the words of Shell`, async ({ page }) => {
    await open(page, place, { refusal: [503, { error: 'Run could not be queued.', code: 'RUN_ENQUEUE_FAILED' }], end: { status: 'completed' } });
    await send(page, place);
    await expect(page.getByText('服务器暂时不可用。').first()).toBeVisible();
    await expect(page.getByText('could not be queued')).toHaveCount(0);
  });
}

for (const place of ['home', 'team', 'story'] as const) {
  test(`${place}: a text over the limit of Shell stays and is called too long`, async ({ page }) => {
    await open(page, place, { refusal: [413, { error: 'input must not exceed 32768 UTF-8 bytes.' }], end: { status: 'completed' } });
    await send(page, place);
    await expect(page.getByText('这段文字太长，没有发送。请缩短后再试。').first()).toBeVisible();
    await expect(input(page)).toHaveValue(words);
  });
}

for (const place of ['home', 'story'] as const) {
  test(`${place}: a cancelled turn is called cancelled, also after a reload`, async ({ page }) => {
    await open(page, place, { end: { status: 'cancelled' } });
    await send(page, place);
    await expect(page.getByText('AI 响应已取消。')).toBeVisible();
    await page.reload();
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText('AI 响应已取消。')).toBeVisible();
    await expect(input(page)).toBeEnabled();
  });
}

test('team: a failed turn says so, also after a reload', async ({ page }) => {
  await open(page, 'team', { end: { status: 'failed', error: 'RUN_TIMEOUT' } });
  await send(page, 'team');
  await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
  await page.reload();
  await show(page, 'team');
  await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
});

for (const place of ['home', 'team', 'story'] as const) {
  test(`${place}: a refused turn leaves the typed words, which can be sent once more`, async ({ page }) => {
    const shell: Shell = { refusal: [429, { error: 'Capacity.', code: 'RUN_CAPACITY_REACHED' }], end: { status: 'completed' } };
    await open(page, place, shell);
    await send(page, place);
    await expect(page.getByText(/另一条回复、图片或视频还在进行/u).first()).toBeVisible();
    await expect(input(page)).toHaveValue(words);
    shell.refusal = undefined;
    await input(page).press('Enter');
    await expect(page.getByText(/好。$/u)).toBeVisible();
    await expect(input(page)).toHaveValue('');
  });
}

test('picture: a failed turn is explained without its code', async ({ page }) => {
  await open(page, 'picture', { end: { status: 'failed', error: 'RUN_TIMEOUT' } });
  await send(page, 'picture');
  await expect(page.getByRole('alert')).toHaveText('AI 响应超时，请重试。');
});

for (const place of ['team', 'story'] as const) {
  test(`${place}: a turn that meets another one is not blamed on the connection`, async ({ page }) => {
    await open(page, place, { end: { status: 'completed' } });
    await send(page, place);
    await expect(page.getByText(/好。$/u)).toBeVisible();
    await page.route('**/api/codex/v1/runs', route => route.fulfill({ status: 409, json: { code: 'THREAD_RUN_ACTIVE', runId: 'turn-1', status: 'running' } }));
    await send(page, place);
    await expect(page.getByText(/这次输入没有发送/u)).toBeVisible();
    await expect(page.getByText('无法连接到服务器。')).toHaveCount(0);
    await expect(input(page)).toHaveValue(words);
  });
}

for (const place of ['home', 'team', 'story'] as const) {
  test(`${place}: a reload that cannot learn how the last turn ended says so and lets the player go on`, async ({ page }) => {
    const shell: Shell = { end: { status: 'failed', error: 'RUN_TIMEOUT' } };
    await open(page, place, shell);
    await send(page, place);
    await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
    shell.lookup = 503;
    await page.reload();
    await show(page, place);
    await expect(page.getByText('服务器暂时不可用。')).toBeVisible();
    await expect(page.getByText(words)).toBeVisible();
    await expect(input(page)).toBeEnabled();
  });
}
