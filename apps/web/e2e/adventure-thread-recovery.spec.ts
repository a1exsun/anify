import { expect, test } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import type { CodexHistoryMessage, CreateCodexRunRequest } from '../src/lib/codex-shell/types';

test('GM history shows a loading placeholder until real messages arrive, including after reload', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const narrative = 'The GM thread remembers the path beyond the fountain.';
  let releaseHistory!: () => void;
  let historyReady: Promise<void>;
  await page.route('**/api/codex/v1/messages?**', async route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    if (threadId !== save.adventure!.gmThreadId) return route.fallback();
    await historyReady;
    return route.fulfill({ json: { messages: [
      { id: 'thread-opening', threadId, role: 'assistant', content: narrative },
    ], nextCursor: null } });
  });
  for (const reload of [false, true]) {
    historyReady = new Promise<void>(resolve => { releaseHistory = resolve; });
    try {
      if (reload) await page.reload();
      else await page.goto('/adventure');
      await expect(page.getByTestId('adventure-history-loading')).toHaveText('Syncing conversation...');
      await expect(page.getByTestId('adventure-message')).toHaveCount(0);
      await expect(page.getByText('The adventure begins...', { exact: true })).toHaveCount(0);
      releaseHistory();
      await expect(page.getByTestId('adventure-message')).toHaveText(narrative);
      await expect(page.getByTestId('adventure-history-loading')).toHaveCount(0);
    } finally {
      releaseHistory();
    }
  }
});

test('an unbound adventure keeps distinct replies and D20 cards across completed turns and reloads', async ({ page }) => {
  const save = createBaseSave();
  save.adventure!.gmThreadId = null;
  await installGameApiMock(page, { initialSave: save });
  const posts: CreateCodexRunRequest[] = [];
  const messages: CodexHistoryMessage[] = [];
  const runs = new Map<string, { text: string; threadId: string }>();
  const checks = [
    { tier: 'success_with_cost', title: 'Wisdom (Perception)', description: '15 vs DC 14 — success.' },
    { tier: 'critical_success', title: 'Intelligence (Investigation)', description: 'Natural 20 — critical success.' },
  ];
  const narratives = ['You follow the footprints to the fountain.', 'The inscription reveals a hidden passage.'];
  await page.route('**/api/v1/player/save', route => route.fulfill({ json: { initialized: true, record: createRemoteRecord(save) } }));
  await page.route('**/api/v1/player/world', route => route.fulfill({ json: {
    success: true, stateChanged: true, data: { save, record: createRemoteRecord(save), world: e2eWorld, sessionState: 'resumed', worldLoaded: 'e2e-world' },
  } }));
  await page.route('**/api/codex/v1/messages?**', route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    return route.fulfill({ json: { messages: messages.filter(message => message.threadId === threadId), nextCursor: null } });
  });
  await page.route('**/api/codex/v1/runs', route => {
    const body = route.request().postDataJSON() as CreateCodexRunRequest;
    posts.push(body);
    const runId = `turn-${posts.length}`;
    const threadId = body.thread?.mode === 'new' ? 'gm:recovered-adventure' : body.thread?.id ?? 'gm:default';
    const text = `[SYSTEM_MESSAGE: ${JSON.stringify(checks[posts.length - 1])}]\n${narratives[posts.length - 1]}`;
    runs.set(runId, { text, threadId });
    messages.push(
      { id: `${runId}:user`, runId, threadId, role: 'user', content: body.input },
      { id: `${runId}:assistant`, runId, threadId, role: 'assistant', content: text },
    );
    save.adventure!.gmThreadId = threadId;
    save.adventure!.turnCount++;
    return route.fulfill({ json: { runId, status: 'queued', thread: { id: threadId, kind: 'gm' } } });
  });
  await page.route('**/api/codex/v1/runs/turn-*', route => {
    const runId = new URL(route.request().url()).pathname.split('/').at(-1)!;
    const run = runs.get(runId)!;
    return route.fulfill({ json: { runId, status: 'completed', finalResponse: run.text, thread: { id: run.threadId, kind: 'gm' } } });
  });
  await page.route('**/api/codex/v1/runs/turn-*/events', route => {
    const runId = new URL(route.request().url()).pathname.split('/').at(-2)!;
    const run = runs.get(runId)!;
    return route.fulfill({ contentType: 'text/event-stream', body:
      `id: 1\nevent: message.completed\ndata: ${JSON.stringify({ runId, messageId: runId, text: run.text })}\n\n` +
      `id: 2\nevent: run.completed\ndata: ${JSON.stringify({ runId, status: 'completed' })}\n\n`,
    });
  });

  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  await page.getByRole('textbox').fill('Follow the footprints');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('You follow the footprints to the fountain.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await expect(page.getByRole('heading', { name: checks[0].title, exact: true })).toBeVisible();
  await expect(page.getByText(checks[0].description, { exact: true })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: checks[0].title, exact: true })
    .or(page.getByText(narratives[0], { exact: true }))).toHaveText([checks[0].title, narratives[0]]);
  expect(posts[0].thread).toEqual({ mode: 'new' });
  await page.reload();
  await expect(page.getByText('You follow the footprints to the fountain.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: checks[0].title, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: checks[0].title, exact: true })
    .or(page.getByText(narratives[0], { exact: true }))).toHaveText([checks[0].title, narratives[0]]);
  await page.getByRole('textbox').fill('Read the inscription');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('The inscription reveals a hidden passage.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
  for (const [index, check] of checks.entries()) {
    await expect(page.getByRole('heading', { name: check.title, exact: true })).toBeVisible();
    await expect(page.getByText(check.description, { exact: true })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: check.title, exact: true })
      .or(page.getByText(narratives[index], { exact: true }))).toHaveText([check.title, narratives[index]]);
  }
  expect(posts[1].thread).toEqual({ id: 'gm:recovered-adventure' });
  await page.reload();
  await expect(page.getByText('You follow the footprints to the fountain.', { exact: true })).toBeVisible();
  await expect(page.getByText('The inscription reveals a hidden passage.', { exact: true })).toBeVisible();
  for (const [index, check] of checks.entries()) {
    await expect(page.getByRole('heading', { name: check.title, exact: true })).toBeVisible();
    await expect(page.getByText(check.description, { exact: true })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: check.title, exact: true })
      .or(page.getByText(narratives[index], { exact: true }))).toHaveText([check.title, narratives[index]]);
  }
  expect(posts).toHaveLength(2);
});

test('a completed model reply without an opening commit requires explicit retry on the same thread', async ({ page }) => {
  await page.clock.install();
  const save = createBaseSave();
  save.adventure!.phase = 'opening';
  save.adventure!.turnCount = 0;
  save.adventure!.choices = [];
  await installGameApiMock(page, { initialSave: save });
  const posts: CreateCodexRunRequest[] = [];
  const threadId = save.adventure!.gmThreadId!;
  await page.route('**/api/v1/player/save', route => route.fulfill({ json: { initialized: true, record: createRemoteRecord(save) } }));
  await page.route('**/api/codex/v1/messages?**', route => route.fulfill({ json: { messages: [], nextCursor: null } }));
  await page.route('**/api/codex/v1/runs', route => {
    posts.push(route.request().postDataJSON());
    if (posts.length === 2) {
      save.adventure!.phase = 'active';
      save.adventure!.turnCount = 1;
      save.adventure!.choices = ['Look around', 'Speak to Lynn', 'Speak to Lyra'];
    }
    return route.fulfill({ json: { runId: `opening-${posts.length}`, status: 'queued', thread: { id: threadId } } });
  });
  await page.route('**/api/codex/v1/runs/opening-*', route => {
    const runId = new URL(route.request().url()).pathname.split('/').at(-1)!;
    return route.fulfill({ json: { runId, status: 'completed', finalResponse: 'A scene description.', thread: { id: threadId } } });
  });
  await page.route('**/api/codex/v1/runs/opening-*/events', route => {
    const runId = new URL(route.request().url()).pathname.split('/').at(-2)!;
    return route.fulfill({ contentType: 'text/event-stream', body:
      `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text: 'A scene description.' })}\n\n`,
    });
  });
  await page.goto('/adventure');
  await expect(page.getByText(/The opening scene was not saved/)).toBeVisible();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  await page.clock.fastForward(30_000);
  expect(posts).toHaveLength(1);
  await page.reload();
  await expect(page.getByText(/The opening scene was not saved/)).toBeVisible();
  expect(posts).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByTestId('adventure-summary-button')).toBeEnabled();
  expect(posts).toHaveLength(2);
  expect(posts.map(post => post.thread)).toEqual([{ id: threadId }, { id: threadId }]);
});
