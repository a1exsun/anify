import { expect, test, type Page, type Route } from '@playwright/test';

import { createRemoteRecord, installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import type { CreateCodexRunRequest } from '../src/lib/codex-shell/types';

interface Run {
  runId: string;
  threadId: string;
  input: string;
  text: string;
  done: boolean;
  finished: Promise<void>;
  finish: () => void;
}

/** Codex Shell as shipped, with CODEX_SHELL_MAX_CONCURRENCY=1: a busy thread answers 409, any other thread 429. */
class Shell {
  readonly save = createBaseSave();
  readonly posts: Array<{ input: string; thread?: string; key: string; status: number }> = [];
  readonly tasks: Array<Record<string, unknown>> = [];
  /** Answers the next submission instead of the Shell. */
  refuse: ((route: Route) => Promise<void>) | null = null;
  /** Delays the answer to "is this run still active?". */
  lookup: Promise<void> = Promise.resolve();
  private readonly runs: Run[] = [];

  constructor() {
    this.save.adventure!.choices = ['Advance', 'Observe', 'Wait'];
  }

  get inputs() {
    return this.posts.map(({ input }) => input);
  }

  get active() {
    return this.runs.find(({ done }) => !done);
  }

  /** Start a run, as another page or device does. */
  start(threadId: string, input: string): Run {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const run: Run = { runId: `run-${this.runs.length + 1}`, threadId, input, text: 'The path opens.', done: false, finished, finish: () => {
      const kind = /^\$anify-adventure-(image|video)$/u.exec(input)?.[1];
      // A media run only submits a task, which then renders in Engine; a GM run commits the next turn.
      if (kind) {
        run.text = '';
        this.tasks.push({ task_id: `ce5002e5-cda2-4aed-ad63-00000000000${this.runs.length}`, kind, status: 'running', summary: `A ${kind}.`,
          prompt: 'A clearing.', error: null, url: null, adventure_session_id: this.save.adventure!.sessionId, created_at: Date.now(), updated_at: Date.now() });
      } else if (threadId === this.save.adventure!.gmThreadId) {
        this.save.adventure!.turnCount++;
        this.save.adventure!.choices = ['Cross the bridge', 'Turn back'];
      }
      run.done = true;
      finish();
    } };
    this.runs.push(run);
    return run;
  }

  async install(page: Page): Promise<void> {
    await installGameApiMock(page, { initialSave: this.save });
    await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: createRemoteRecord(this.save) } }));
    await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: this.tasks } }));
    await page.route('**/api/codex/v1/messages?**', (route) => {
      const threadId = new URL(route.request().url()).searchParams.get('threadId');
      const messages = this.runs.filter((run) => run.threadId === threadId).flatMap(({ runId, input, done, text }) => [
        { id: `${runId}:u`, runId, role: 'user', content: input },
        ...(done ? [{ id: `${runId}:a`, runId, role: 'assistant', content: text }] : []),
      ]);
      const opening = threadId === this.save.adventure!.gmThreadId ? [{ id: 'opening', role: 'assistant', content: openingNarrative }] : [];
      return route.fulfill({ json: { messages: [...opening, ...messages], nextCursor: null } });
    });
    await page.route('**/api/codex/v1/runs', async (route) => {
      const { input, thread } = route.request().postDataJSON() as CreateCodexRunRequest;
      const post = { input, thread: thread?.id, key: route.request().headers()['idempotency-key'], status: 200 };
      this.posts.push(post);
      const { refuse, active } = this;
      if (refuse) {
        this.refuse = null;
        post.status = 429;
        return refuse(route);
      }
      if (active) {
        post.status = active.threadId === thread?.id ? 409 : 429;
        return route.fulfill({ status: post.status, json: post.status === 409
          ? { error: 'A run is already active for this thread.', code: 'THREAD_RUN_ACTIVE', runId: active.runId, status: 'running', thread: { id: active.threadId } }
          : { error: 'Codex shell is at per-user concurrency capacity.', code: 'RUN_CAPACITY_REACHED' } });
      }
      const run = this.start(thread!.id!, input);
      return route.fulfill({ status: 202, json: { runId: run.runId, status: 'queued', thread: { id: run.threadId } } });
    });
    await page.route(/\/api\/codex\/v1\/runs\/run-\d+(?:\/events)?$/u, async (route) => {
      const [, runId, events] = /runs\/(run-\d+)(\/events)?$/u.exec(new URL(route.request().url()).pathname)!;
      const run = this.runs.find((item) => item.runId === runId)!;
      if (!events) {
        await this.lookup;
        return route.fulfill({ json: { runId, status: run.done ? 'completed' : 'running', finalResponse: run.text, thread: { id: run.threadId } } }).catch(() => undefined);
      }
      await run.finished;
      return route.fulfill({ contentType: 'text/event-stream', body:
        `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text: run.text })}\n\n` }).catch(() => undefined);
    });
  }
}

const capacity = (route: Route) => route.fulfill({
  status: 429, json: { error: 'Codex shell is at per-user concurrency capacity.', code: 'RUN_CAPACITY_REACHED' },
});
const button = { image: 'adventure-summary-button', video: 'adventure-video-button' } as const;
const choices = (page: Page) => page.getByTestId(/^adventure-choice-\d$/u);
const input = (page: Page) => page.getByTestId('adventure-chat-input').getByRole('textbox');
const notice = (page: Page) => page.getByTestId('adventure-refusal-notice');
let shell: Shell;

test.beforeEach(async ({ page }) => {
  shell = new Shell();
  await shell.install(page);
});

for (const kind of ['image', 'video'] as const) {
  test(`a GM choice waits for a running ${kind} submission, but not for the render behind it`, async ({ page }) => {
    await page.goto('/adventure');
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await page.getByTestId(button[kind]).click();
    await expect.poll(() => shell.inputs).toEqual([`$anify-adventure-${kind}`]);
    await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
    for (const choice of await choices(page).all()) await expect(choice).toBeDisabled();
    await expect(input(page)).toBeDisabled();
    await expect(page.getByTestId('adventure-return')).toBeDisabled();

    shell.active!.finish();
    await expect(page.getByTestId(`adventure-media-pending-${kind}`)).toBeVisible();
    await expect(choices(page).first()).toBeEnabled();
    await expect(input(page)).toBeEnabled();
    await choices(page).first().click();
    await expect(choices(page)).toHaveCount(0);
    shell.active!.finish();
    await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
    await expect(choices(page).first()).toBeEnabled();
    expect(shell.posts.map(({ input, thread, status }) => [input, thread, status])).toEqual([
      [`$anify-adventure-${kind}`, `gm:media:${shell.save.adventure!.sessionId}:${kind}`, 200],
      ['Advance', shell.save.adventure!.gmThreadId, 200],
    ]);
  });

  test(`a GM choice stays closed from the first paint while a running ${kind} submission is recovered`, async ({ page }) => {
    const run = shell.start(`gm:media:${shell.save.adventure!.sessionId}:${kind}`, `$anify-adventure-${kind}`);
    let answer!: () => void;
    shell.lookup = new Promise((resolve) => { answer = resolve; });
    // Records every moment a choice could have been clicked, including between two recovery requests.
    await page.addInitScript(() => {
      const open = ((window as unknown as { openChoices: string[] }).openChoices = []) as string[];
      new MutationObserver(() => {
        for (const choice of document.querySelectorAll<HTMLButtonElement>('[data-testid^="adventure-choice-"]')) {
          if (!choice.disabled) open.push(choice.textContent!);
        }
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
    });
    const opened = () => page.evaluate(() => (window as unknown as { openChoices: string[] }).openChoices);
    const asked = page.waitForRequest((request) => request.url().endsWith(`/runs/${run.runId}`));
    await page.goto('/adventure');
    await asked;
    await expect(choices(page)).toHaveCount(3);
    await expect(choices(page).first()).toBeDisabled();
    const followed = page.waitForRequest((request) => request.url().endsWith(`/runs/${run.runId}/events`));
    answer();
    await followed;
    await expect(page.getByTestId(`adventure-media-wait-${kind}`)).toBeVisible();
    await expect(choices(page).first()).toBeDisabled();
    expect(await opened()).toEqual([]);
    run.finish();
    await expect(choices(page).first()).toBeEnabled();
    expect(shell.posts).toEqual([]);
  });
}

test('an unexpected 429 explains itself and keeps the choice and typed text without a reload or a resend', async ({ page }) => {
  await page.goto('/adventure');
  // Another device holds the only slot, which this page cannot know.
  const elsewhere = shell.start('character:anify-lynn', 'Hello');
  await choices(page).nth(1).click();
  await expect(notice(page)).toContainText('The GM is still busy');
  await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
  await expect(choices(page).nth(1)).toBeEnabled();
  await expect(input(page)).toHaveValue('');
  await input(page).fill('Look under the stone');
  await input(page).press('Enter');
  await expect.poll(() => shell.posts.length).toBe(2);
  await expect(notice(page)).toBeVisible();
  await expect(input(page)).toHaveValue('Look under the stone');
  await expect(choices(page).nth(1)).toBeEnabled();
  await expect(page.getByText('concurrency capacity')).toHaveCount(0);

  elsewhere.finish();
  await page.waitForTimeout(3000);
  expect(shell.posts.map(({ status }) => status)).toEqual([429, 429]);
  await choices(page).nth(1).click();
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => shell.posts.length).toBe(3);
  await expect(choices(page)).toHaveCount(0);
  shell.active!.finish();
  await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
  await expect(input(page)).toHaveValue('Look under the stone');
  expect(shell.inputs).toEqual(['Observe', 'Look under the stone', 'Observe']);
  expect(new Set(shell.posts.map(({ key }) => key)).size).toBe(3);
});

test('a refused image submission and scroll explain the 429 in Chinese', async ({ page }) => {
  shell.save.language = 'zh';
  await page.addInitScript(() => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'zh' } }, version: 0 })));
  await page.goto('/adventure');
  const explained = page.getByRole('alert').filter({ hasText: 'GM 还在忙' });
  for (const [index, action] of [button.image, 'adventure-return'].entries()) {
    shell.refuse = capacity;
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await page.getByTestId(action).click();
    await expect(explained).toHaveCount(index + 1);
    await expect(choices(page).first()).toBeEnabled();
  }
  await expect(notice(page)).toContainText('这次操作没有发送');
  await expect(page.getByText('concurrency capacity')).toHaveCount(0);
  expect(shell.posts).toHaveLength(2);
});

test('attaching to a turn another page started keeps the choice and draft, then offers only the new turn', async ({ page }) => {
  await page.goto('/adventure');
  await expect(choices(page).first()).toBeEnabled();
  await input(page).fill('My own plan');
  const other = shell.start(shell.save.adventure!.gmThreadId!, 'Observe');
  await choices(page).first().click();
  await expect(page.getByText(/this input was not sent/u)).toBeVisible();
  await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
  await expect(choices(page).first()).toBeDisabled();
  await expect(input(page)).toHaveValue('My own plan');
  other.finish();
  await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
  await expect(choices(page).first()).toBeEnabled();
  await expect(input(page)).toHaveValue('My own plan');
  expect(shell.posts.map(({ status }) => status)).toEqual([409]);
});
