import type { Page, Route } from '@playwright/test';

import type { ModelAnswer, ModelQuestion } from '../../src/lib/codex-shell/question';
import type { CreateCodexRunRequest } from '../../src/lib/codex-shell/types';
import { createRemoteRecord, installGameApiMock, openingNarrative } from './gameApiMock.ts';
import { createBaseSave } from './save.ts';
import { sse } from './stream.ts';

export interface ShellRun {
  runId: string;
  threadId: string;
  /** Milliseconds on the clock of the Shell: ten seconds pass between two runs. */
  createdAt: number;
  input: string;
  text: string;
  /** A tool that the run used. */
  tool?: string;
  error?: string;
  cancelled?: boolean;
  /** What the phones said to the questions so far. */
  answers: ModelAnswer[];
  done: boolean;
  finished: Promise<void>;
  finish: () => void;
  /** Ends the run with the text it has, as the player does. */
  stop: () => void;
}

/** Codex Shell as shipped, with CODEX_SHELL_MAX_CONCURRENCY=1: a busy thread answers 409, any other thread 429. */
export class Shell {
  readonly posts: Array<CreateCodexRunRequest & { key: string; status: number }> = [];
  readonly tasks: Array<Record<string, unknown>> = [];
  /** Runs last until the test ends them, instead of ending at once. */
  hold = false;
  /** Answers the next submission instead of the Shell. */
  refuse: ((route: Route) => Promise<void>) | null = null;
  /** Delays the answer to "is this run still active?". */
  lookup: Promise<void> = Promise.resolve();
  opening: string | null = openingNarrative;
  /** What a run with the model of the player asks next. Without a question it ends with the last answer. */
  question: (answers: ModelAnswer[]) => ModelQuestion | undefined = () => undefined;
  /** Every answer that a phone sent, with the status it got. */
  readonly answers: Array<{ callId: string; answer: ModelAnswer; status: number }> = [];
  /** How often a phone has read a question. */
  reads = 0;
  private readonly told = new Set<Set<string>>();
  private readonly runs: ShellRun[] = [];

  readonly save: ReturnType<typeof createBaseSave>;
  private readonly play: (run: ShellRun) => void;

  /** `play` is what a run does before it ends. By default a media run submits a render, and a GM run commits the next turn. */
  constructor(save = createBaseSave(), play?: (run: ShellRun) => void) {
    this.save = save;
    this.play = play ?? ((run) => this.playTurn(run));
  }

  get inputs() {
    return this.posts.map(({ input }) => input);
  }

  /** Every page gets the open question once more, as after a lost connection. */
  repeatQuestion() {
    for (const told of this.told) told.clear();
  }

  get active() {
    return this.runs.find(({ done }) => !done);
  }

  private playTurn(run: ShellRun): void {
    const adventure = this.save.adventure!;
    const kind = /^\$anify-adventure-(image|video)$/u.exec(run.input)?.[1];
    if (kind) this.tasks.push(this.task(this.tasks.length + 1, { kind, status: 'running' }));
    else if (run.threadId === adventure.gmThreadId) {
      run.text = 'The path opens.';
      adventure.turnCount++;
      adventure.choices = ['Cross the bridge', 'Turn back'];
    }
  }

  /** One render as Engine lists it. */
  task(number: number, fields: Record<string, unknown>) {
    return { task_id: `ce5002e5-cda2-4aed-ad63-00000000000${number}`, kind: 'image', status: 'completed', summary: `Scene ${number}.`, prompt: 'A clearing.',
      error: null, url: null, adventure_session_id: this.save.adventure!.sessionId, created_at: this.runs.length * 10_000 + 1000, updated_at: this.runs.length * 10_000 + 2000, ...fields };
  }

  /** Start a run, as another page or device does. */
  start(threadId: string, input: string): ShellRun {
    const { promise: finished, resolve } = Promise.withResolvers<void>();
    const run: ShellRun = { runId: `run-${this.runs.length + 1}`, threadId, createdAt: (this.runs.length + 1) * 10_000, input, text: '', answers: [], done: false, finished, finish: () => {
      this.play(run);
      run.done = true;
      resolve();
    }, stop: () => {
      run.cancelled = true;
      run.done = true;
      resolve();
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
      // A failed run leaves no reply in the history, and a stopped one the words it had.
      const messages = this.runs.filter((run) => run.threadId === threadId).flatMap(({ runId, createdAt, input, done, text, error, cancelled }) => [
        { id: `${runId}:u`, runId, role: 'user', content: input, createdAt: new Date(createdAt).toISOString() },
        ...(done && !error && (!cancelled || text) ? [{ id: `${runId}:a`, runId, role: 'assistant', content: text, createdAt: new Date(createdAt + 5000).toISOString() }] : []),
      ]);
      const opening = this.opening && threadId === this.save.adventure?.gmThreadId ? [{ id: 'opening', role: 'assistant', content: this.opening, createdAt: new Date(0).toISOString() }] : [];
      return route.fulfill({ json: { messages: [...opening, ...messages], nextCursor: null } });
    });
    await page.route('**/api/codex/v1/runs', async (route) => {
      const body = route.request().postDataJSON() as CreateCodexRunRequest;
      const { input, thread } = body;
      const post = { ...body, key: route.request().headers()['idempotency-key'], status: 200 };
      this.posts.push(post);
      const { refuse, active } = this;
      if (refuse) {
        this.refuse = null;
        post.status = 429;
        return refuse(route);
      }
      if (active) {
        post.status = active.threadId === thread?.id ? 409 : 429;
        return post.status === 429 ? refuseCapacity(route) : route.fulfill({ status: 409, json: {
          error: 'A run is already active for this thread.', code: 'THREAD_RUN_ACTIVE', runId: active.runId, status: 'running', thread: { id: active.threadId },
        } });
      }
      const run = this.start(thread?.id ?? (body.gm ? 'gm:new' : `character:${body.characters.join('+')}`), input);
      if (!this.hold && !body.ownModel) run.finish();
      return route.fulfill({ status: 202, json: { runId: run.runId, status: 'queued', thread: { id: run.threadId } } });
    });
    await page.route(/\/api\/codex\/v1\/runs\/run-\d+\/cancel$/u, (route) => {
      const run = this.runs.find(({ runId }) => runId === new URL(route.request().url()).pathname.split('/').at(-2))!;
      if (!run.done) run.stop();
      return route.fulfill({ json: { runId: run.runId, status: 'cancelled' } });
    });
    await page.route(/\/api\/codex\/v1\/runs\/run-\d+\/model\/call-\d+$/u, (route) => {
      const [, runId, callId] = /runs\/(run-\d+)\/model\/(call-\d+)$/u.exec(new URL(route.request().url()).pathname)!;
      const run = this.runs.find((item) => item.runId === runId)!;
      const question = !run.done && callId === `call-${run.answers.length + 1}` ? this.question(run.answers) : undefined;
      if (route.request().method() === 'GET') this.reads++;
      if (route.request().method() === 'GET') return question ? route.fulfill({ json: question }) : route.fulfill({ status: 409, json: { code: 'MODEL_CALL_ANSWERED' } });
      const answer = route.request().postDataJSON() as ModelAnswer;
      this.answers.push({ callId: callId!, answer, status: question ? 204 : 409 });
      if (!question) return route.fulfill({ status: 409, json: { code: 'MODEL_CALL_ANSWERED' } });
      run.answers.push(answer);
      if ('failed' in answer) {
        run.error = 'RUN_PROVIDER_UNAVAILABLE';
        run.finish();
      } else if (!this.question(run.answers)) {
        run.finish();
        run.text = answer.text;
      }
      return route.fulfill({ status: 204 });
    });
    const told = new Set<string>();
    this.told.add(told);
    await page.route(/\/api\/codex\/v1\/runs\/run-\d+(?:\/events)?$/u, async (route) => {
      const [, runId, events] = /runs\/(run-\d+)(\/events)?$/u.exec(new URL(route.request().url()).pathname)!;
      const run = this.runs.find((item) => item.runId === runId)!;
      const call = () => `${runId}/call-${run.answers.length + 1}`;
      if (events && !route.request().headers()['last-event-id']) told.delete(call());
      if (events && !run.done && this.question(run.answers)) {
        // Each connection ends after one question, and the page connects again.
        while (!run.done && told.has(call()) && !page.isClosed()) await new Promise((resolve) => setTimeout(resolve, 50));
        if (!run.done) {
          told.add(call());
          return route.fulfill(sse(['run.started', { runId, startedAt: new Date(run.createdAt).toISOString() }], ['model.asked', { runId, callId: call().split('/')[1] }])).catch(() => undefined);
        }
      }
      await (events ? run.finished : this.lookup);
      const { done, error, cancelled, text, tool, threadId, createdAt } = run;
      const status = !done ? 'running' : cancelled ? 'cancelled' : error ? 'failed' : 'completed';
      // A page that has moved on no longer waits for the answer.
      return route.fulfill(events ? sse(['run.started', { runId, startedAt: new Date(createdAt).toISOString() }],
        ...(tool ? [['run.progress', { runId, progress: { phase: 'tool', state: 'completed', tool } }] as [string, object]] : []), [`run.${status}`, { runId, status, error, text }])
        : { json: { runId, status, error, finalResponse: status === 'completed' || (cancelled && text) ? text : null, thread: { id: threadId } } }).catch(() => undefined);
    });
  }
}

export const refuseCapacity = (route: Route) => route.fulfill({
  status: 429, json: { error: 'Codex shell is at per-user concurrency capacity.', code: 'RUN_CAPACITY_REACHED' },
});
