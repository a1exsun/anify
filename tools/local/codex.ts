// Lets the creation page of this machine use the ChatGPT subscription of the developer: it speaks OpenAI Responses to the page
// and the protocol of `codex app-server` to the Codex that is installed and signed in here. Real models answer, and they use up the subscription.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { ReadableStream as WebStream } from 'node:stream/web';

const DEFAULT_MODEL = 'gpt-6.3-astra';
/** How long a conversation may wait for the page, which runs the tools. */
const IDLE_MS = 10 * 60_000;

type Message = { id?: number | string; method?: string; params?: any; result?: any; error?: { message: string } };
type Item = { type?: string; role?: string; content?: unknown; call_id?: string; name?: string; arguments?: string; output?: unknown };
type Event = { type: string } & Record<string, unknown>;

/** What the page is told instead of a reply, with the status that a provider would use. */
class Refusal extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, zh: string, en: string) {
    super(`${zh}\n${en}`);
    this.status = status;
    this.code = code;
  }
}
const missing = () => new Refusal(503, 'codex_missing', '这台电脑上没有 codex 命令。先安装 Codex CLI，再试一次。', 'There is no codex command on this computer. Install the Codex CLI and try again.');
const stopped = () => new Refusal(502, 'codex_stopped', 'Codex 意外退出了，请再试一次。', 'Codex stopped unexpectedly. Please try again.');
const signedOut = () => new Refusal(401, 'codex_signed_out', 'Codex 还没有登录。在终端运行 codex login，再试一次。', 'Codex is not signed in. Run codex login in a terminal and try again.');
const outdated = () => new Refusal(502, 'codex_outdated', '这个版本的 Codex 不能只带网页给的工具。请更新 Codex CLI。', 'This version of Codex cannot leave out its own tools. Please update the Codex CLI.');
const invalid = (en: string) => new Refusal(400, 'request_invalid', '请求的格式不对。', en);

/** Why a turn failed, from the TurnError of Codex. */
function failureOf(error?: { message?: string; codexErrorInfo?: unknown } | null): Refusal {
  const info = error?.codexErrorInfo;
  if (info === 'unauthorized') return signedOut();
  if (info === 'usageLimitExceeded') return new Refusal(402, 'usage_limit', 'Codex 订阅的额度用完了。', error!.message ?? 'The limit of the subscription is used up.');
  if (info === 'modelNotFound') return new Refusal(404, 'model_not_found', '这个订阅用不了选中的模型。', error!.message ?? 'The model does not exist.');
  if (info === 'rateLimitExceeded' || info === 'serverOverloaded') return new Refusal(429, 'busy', '模型现在太忙，过一会儿再试。', error!.message ?? 'The model is busy.');
  return new Refusal(502, 'codex_failed', 'Codex 没能回答。', error?.message ?? 'Codex could not answer.');
}

const list = (value: unknown): any[] => Array.isArray(value) ? value : [];
const partsOf = (content: unknown) => typeof content === 'string' ? [{ type: 'input_text', text: content }] : list(content);
const textOf = (content: unknown): string => partsOf(content).map(({ type, text }) => text ?? `[${type}]`).join('\n');
const isCall = ({ type }: Item) => type === 'function_call';
const isResult = ({ type }: Item) => type === 'function_call_output';

/** The steps of a conversation, by which its thread is found again. Without pictures and results, which a page may shorten. */
function marksOf(items: Item[]): string[] {
  const marks: string[] = [];
  for (const { type, role, content, call_id } of items) {
    const text = partsOf(content).map((part) => part.text ?? '').join('');
    // Codex may answer in several messages, and a page may join them.
    if (role === 'assistant' && marks.at(-1)?.startsWith('assistant ')) marks[marks.length - 1] += text;
    else marks.push(call_id ? `${type} ${call_id}` : `${role} ${text}`);
  }
  return marks;
}

const inputOf = (content: unknown) => partsOf(content).map((part) => part.type === 'input_image'
  ? { type: 'image', url: part.image_url } : { type: 'text', text: String(part.text ?? ''), text_elements: [] });
const resultOf = (output: unknown) => partsOf(output).map((part) => part.type === 'input_image'
  ? { type: 'inputImage', imageUrl: part.image_url } : { type: 'inputText', text: String(part.text ?? '') });

/** The first input of a new thread. What came before the last wish is told in words. */
function openingOf(items: Item[]) {
  const last = items.at(-1)!;
  const wish = last.role === 'user' ? last : undefined;
  const before = (wish ? items.slice(0, -1) : items).map((item) => isCall(item) ? `Your call of ${item.name}: ${item.arguments}`
    : isResult(item) ? `Its result: ${textOf(item.output)}` : `${item.role === 'assistant' ? 'You' : 'The user'}: ${textOf(item.content)}`);
  const told = before.length ? inputOf(`This conversation continues. So far:\n\n${before.join('\n\n')}${wish ? '\n\nNow the user writes:' : '\n\nGo on from here.'}`) : [];
  return [...told, ...wish ? inputOf(wish.content) : []];
}

/** One conversation and its thread in Codex. */
function createSession(threadId: string, head: string, items: Item[]) {
  const waiting: Array<Message | Refusal | null> = [];
  let wake = () => {};
  return {
    threadId, head, items, busy: true, turn: undefined as Promise<string> | undefined, timer: undefined as NodeJS.Timeout | undefined,
    /** The calls that the page is working on, with the requests of Codex that wait for their results. */
    calls: new Map<string, number | string>(),
    /** Null means that the page has left. */
    push(message: Message | Refusal | null) { waiting.push(message); wake(); },
    async next() {
      while (!waiting.length) await new Promise<void>((resolve) => { wake = resolve; });
      return waiting.shift()!;
    },
  };
}
type Session = ReturnType<typeof createSession>;

export function createCodex(webOrigin: string, [program, ...args]: string[] = ['codex', 'app-server', '--listen', 'stdio://'], idleMs = IDLE_MS) {
  const sessions = new Map<string, Session>();
  let running: ReturnType<typeof start> | undefined;

  function start() {
    const child = spawn(program!, args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'ignore'] });
    const asked = new Map<number, { resolve(result: any): void; reject(error: Error): void }>();
    let count = 0;
    let ended: Refusal | undefined;
    const send = (message: Message) => void child.stdin.write(`${JSON.stringify(message)}\n`);
    const ask = (method: string, params: object) => new Promise<any>((resolve, reject) => {
      if (ended) return reject(ended);
      asked.set(count += 1, { resolve, reject });
      send({ id: count, method, params });
    });
    const closed = new Promise<void>((resolve) => {
      const end = (reason: Refusal) => {
        ended = reason;
        if (running === codex) running = undefined;
        for (const { reject } of asked.values()) reject(reason);
        for (const session of sessions.values()) session.push(reason);
        sessions.clear();
        resolve();
      };
      child.once('error', () => end(missing()));
      child.once('close', () => end(stopped()));
    });
    // The end of the process tells what happened.
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as Message;
      const session = sessions.get(message.params?.threadId);
      if (message.method === 'item/tool/call' && session) return session.push(message);
      // Codex asks for nothing else here. Whatever it is, for example a command to approve, the answer is no.
      if (message.method && message.id !== undefined) return send({ id: message.id, error: { code: -32601, message: 'Not available.' } } as Message);
      if (message.method) return session?.push(message);
      const { resolve, reject } = asked.get(Number(message.id)) ?? {};
      asked.delete(Number(message.id));
      if (message.error) reject?.(failureOf(message.error));
      else resolve?.(message.result);
    });
    const ready = ask('initialize', {
      clientInfo: { name: 'anify_local', title: 'Anify', version: '0.1.0' }, capabilities: { experimentalApi: true, requestAttestation: false },
    }).then(() => send({ method: 'initialized' }));
    /** Codex ends in good order when its input does. */
    const codex = { ask, send, ready, close: () => { running = undefined; child.stdin.end(); return closed; } };
    return codex;
  }

  async function connect() {
    const codex = running ??= start();
    await codex.ready;
    const { account, requiresOpenaiAuth } = await codex.ask('account/read', {});
    if (!account && requiresOpenaiAuth) {
      // The next request starts it again and finds a login that was made meanwhile.
      void codex.close();
      throw signedOut();
    }
    return codex;
  }

  /** Stops what Codex is doing in this conversation and forgets it. */
  function drop({ threadId, turn, timer }: Session) {
    clearTimeout(timer);
    const codex = running;
    if (!sessions.delete(threadId) || !codex) return;
    void Promise.resolve(turn).then((turnId) => turnId && codex.ask('turn/interrupt', { threadId, turnId })).catch(() => {})
      .then(() => codex.ask('thread/unsubscribe', { threadId })).catch(() => {});
  }

  /** The thread of this conversation, already at work on what the page has sent. */
  async function begin(body: any, signal: AbortSignal): Promise<Session> {
    const all: Item[] = typeof body.input === 'string' ? [{ role: 'user', content: body.input }] : list(body.input);
    const isRule = ({ role }: Item) => role === 'system' || role === 'developer';
    const items = all.filter((item) => !isRule(item) && item.type !== 'reasoning');
    const tail = items.slice(items.findLastIndex((item) => item.role === 'assistant' || isCall(item)) + 1);
    if (!tail.length) throw invalid('The input ends with nothing to answer.');
    const model = body.model || DEFAULT_MODEL;
    const baseInstructions = [body.instructions, ...all.filter(isRule).map(({ content }) => textOf(content))].filter(Boolean).join('\n\n');
    const dynamicTools = list(body.tools).map(({ type, name, description, parameters }) => {
      if (type !== 'function') throw invalid('Only tools of the type function are possible.');
      return { type, name, description: description ?? '', inputSchema: parameters ?? { type: 'object' } };
    });
    const codex = await connect();
    const head = JSON.stringify([model, baseInstructions, dynamicTools]);
    const before = marksOf(items.slice(0, -tail.length)).join('\n');
    const known = [...sessions.values()].find((session) => !session.busy && session.head === head && marksOf(session.items).join('\n') === before
      && (session.calls.size ? tail.length === session.calls.size && tail.every((item) => isResult(item) && session.calls.has(item.call_id!)) : tail.every(({ role }) => role === 'user')));
    if (known) {
      clearTimeout(known.timer);
      known.busy = true;
      known.items = items;
      if (!known.calls.size) startTurn(known, tail.flatMap(({ content }) => inputOf(content)));
      for (const { call_id, output } of tail) {
        if (known.calls.has(call_id!)) codex.send({ id: known.calls.get(call_id!), result: { contentItems: resultOf(output), success: true } });
      }
      known.calls.clear();
      return known;
    }
    const started = await codex.ask('thread/start', { model, baseInstructions, developerInstructions: '', dynamicTools, isolatedDynamicTools: true, ephemeral: true, environments: [] });
    const session = createSession(started.thread.id, head, items);
    sessions.set(session.threadId, session);
    // Without this the model could use the tools of Codex, such as commands on this computer.
    if (started.isolatedDynamicTools !== true) { drop(session); throw outdated(); }
    if (!signal.aborted) startTurn(session, openingOf(items));
    return session;

    function startTurn(session: Session, input: object[]) {
      session.turn = codex.ask('turn/start', { threadId: session.threadId, environments: [], input, ...(body.reasoning?.effort && { effort: body.reasoning.effort }) }).then(({ turn }) => turn.id);
      session.turn.catch((error) => session.push(error));
    }
  }

  /** The events of one response. Throws why there is none, until the first event. */
  async function* reply(session: Session, model: string, signal: AbortSignal): AsyncGenerator<Event> {
    const leave = () => session.push(null);
    if (signal.aborted) leave();
    signal.addEventListener('abort', leave);
    const response = { id: `resp_${randomUUID()}`, object: 'response', created_at: Math.floor(Date.now() / 1000), model };
    const output: object[] = [];
    let usage = { input_tokens: 0, output_tokens: 0, total_tokens: 0 };
    let open: { id: string; text: string } | undefined;
    let begun = false;
    let whole = false;
    const say = (id: string, delta: string): Event[] => {
      const events: Event[] = [];
      if (open?.id !== id) {
        events.push(...close());
        open = { id, text: '' };
        events.push(
          { type: 'response.output_item.added', output_index: output.length, item: { type: 'message', id, role: 'assistant', status: 'in_progress', content: [] } },
          { type: 'response.content_part.added', item_id: id, output_index: output.length, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } },
        );
      }
      open!.text += delta;
      return [...events, { type: 'response.output_text.delta', item_id: id, output_index: output.length, content_index: 0, delta }];
    };
    const close = (): Event[] => {
      if (!open) return [];
      const { id, text } = open;
      open = undefined;
      const part = { type: 'output_text', text, annotations: [] };
      const item = { type: 'message', id, role: 'assistant', status: 'completed', content: [part] };
      const at = { item_id: id, output_index: output.length, content_index: 0 };
      session.items.push(item);
      output.push(item);
      return [{ type: 'response.output_text.done', ...at, text }, { type: 'response.content_part.done', ...at, part }, { type: 'response.output_item.done', output_index: at.output_index, item }];
    };
    const call = ({ id, params }: Message): Event[] => {
      const input = JSON.stringify(params.arguments);
      const item = { type: 'function_call', id: `fc_${randomUUID()}`, call_id: params.callId, name: params.tool };
      const at = { item_id: item.id, output_index: output.length };
      session.calls.set(params.callId, id!);
      session.items.push(item);
      output.push({ ...item, status: 'completed', arguments: input });
      return [
        { type: 'response.output_item.added', output_index: at.output_index, item: { ...item, status: 'in_progress', arguments: '' } },
        { type: 'response.function_call_arguments.delta', ...at, delta: input },
        { type: 'response.function_call_arguments.done', ...at, arguments: input },
        { type: 'response.output_item.done', output_index: at.output_index, item: output.at(-1) },
      ];
    };
    try {
      while (!whole) {
        const message = await session.next();
        if (!message) return;
        const { method, params } = message instanceof Refusal ? {} as Message : message;
        const failure = message instanceof Refusal ? message : method === 'turn/completed' && params.turn.status !== 'completed' ? failureOf(params.turn.error) : undefined;
        if (failure) {
          if (!begun) throw failure;
          yield { type: 'error', code: failure.code, message: failure.message, param: null };
          return;
        }
        const events: Event[] = [];
        if (method === 'item/agentMessage/delta') events.push(...say(params.itemId, params.delta));
        else if (method === 'thread/tokenUsage/updated') {
          const { inputTokens, outputTokens, totalTokens } = params.tokenUsage.last;
          usage = { input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: totalTokens };
        } else if (method === 'item/tool/call' || method === 'turn/completed') {
          events.push(...close(), ...method === 'item/tool/call' ? call(message as Message) : []);
          whole = true;
          events.push({ type: 'response.completed', response: { ...response, status: 'completed', output, usage } });
        }
        if (events.length && !begun) {
          begun = true;
          events.unshift({ type: 'response.created', response: { ...response, status: 'in_progress', output: [] } });
        }
        if (whole) {
          // The next request may come as soon as the page has read the last event.
          signal.removeEventListener('abort', leave);
          session.busy = false;
          session.timer = setTimeout(() => drop(session), idleMs).unref();
        }
        yield* events;
      }
    } finally {
      signal.removeEventListener('abort', leave);
      if (!whole) drop(session);
    }
  }

  async function* encode(first: Event, rest: AsyncGenerator<Event>) {
    const encoder = new TextEncoder();
    let sequence_number = 0;
    const write = (event: Event) => encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number: sequence_number++ })}\n\n`);
    try {
      yield write(first);
      for await (const event of rest) yield write(event);
    } finally {
      // Also when the page leaves right after the first event.
      await rest.return(undefined);
    }
  }

  async function respond(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    // Any website could otherwise use up the subscription, because a browser lets it send requests to this machine.
    const origin = request.headers.get('origin');
    if (origin && origin !== webOrigin) throw new Refusal(403, 'origin_not_allowed', `只有 ${webOrigin} 的网页能用这个地址。`, `Only pages of ${webOrigin} may use this address.`);
    if (request.method === 'GET' && pathname.endsWith('/models')) {
      const { data } = await (await connect()).ask('model/list', { limit: 100 });
      const models = data.map(({ model, displayName }: any) => ({ id: model, object: 'model', display_name: displayName }));
      return Response.json({ object: 'list', data: models });
    }
    if (request.method !== 'POST' || !pathname.endsWith('/responses')) throw new Refusal(404, 'not_found', '这里只有 /models 和 /responses。', 'There are only /models and /responses here.');
    const body: any = await request.json().catch(() => null);
    if (body?.stream !== true) throw invalid('Replies are only streamed.');
    const events = reply(await begin(body, request.signal), body.model || DEFAULT_MODEL, request.signal);
    // Only now, so that a refusal has a status of its own.
    const { value, done } = await events.next();
    if (done) throw stopped();
    // Not the generator itself, see models.ts.
    return new Response(WebStream.from(encode(value, events)) as ReadableStream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  }

  return {
    answer: (request: Request) => respond(request).catch((error) => {
      const { status, code, message } = error instanceof Refusal ? error : failureOf({ message: String(error) });
      return Response.json({ error: { type: code, code, message } }, { status, headers: { 'cache-control': 'no-store' } });
    }),
    close: async () => { await running?.close(); },
  };
}
