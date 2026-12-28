// A provider of AI models that knows only fixed replies, in the three formats that the creation page speaks:
// OpenAI Responses, Chat Completions and Anthropic Messages. It also draws one fixed figure. No request leaves this machine.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ReadableStream as WebStream } from 'node:stream/web';
import { setTimeout as wait } from 'node:timers/promises';
import { debugReply } from '../../apps/codex-shell/src/server/debugScript.ts';
import { CARDS, type Call } from './character-script.ts';
import { RUNS as ROOM, type Run } from './room-script.ts';
import { RUNS as WORLD } from './world-script.ts';

type Format = 'responses' | 'chat' | 'messages';
type Item = { kind: 'user' | 'call' | 'result'; id?: string; text: string; pictures: number };
type Reply = { text: string; call?: { name: string; input: object; namespace?: string } };
const callsOf = (script: Run[][]) => script.map((runs): Call[] => runs.map(({ zh, en, code }) => ({ zh, en, name: 'run', input: { code } })));
type Event = [name: string, data: Record<string, unknown> | string];

/** Asks for a failure, as the name of the model or anywhere in the last message: a status, a stream that breaks off, or 20 seconds of silence. */
const FAILURE = /\bfail-([45]\d\d|cut|slow)\b/;
const MODELS = ['fixed-reply', 'fail-401', 'fail-402', 'fail-404', 'fail-429', 'fail-500', 'fail-cut', 'fail-slow'];
/** For pictures also a refusal for the rules of the service, and a background that is not transparent. */
const PICTURE_FAILURE = /\bfail-([45]\d\d|slow|refused|opaque)\b/;
const PICTURE_MODELS = ['fixed-figure', 'fail-401', 'fail-402', 'fail-429', 'fail-500', 'fail-slow', 'fail-refused', 'fail-opaque'];
const FORMATS: Record<string, Format> = { '/responses': 'responses', '/chat/completions': 'chat', '/messages': 'messages' };
const usage = { input: 100, output: 20 };

const list = (value: unknown): any[] => Array.isArray(value) ? value : [];
const textOf = (content: unknown): string => typeof content === 'string' ? content : list(content).map(({ text }) => text ?? '').join('');
/** Pictures in the form that a model can see. One inside a text is none. */
const picturesIn = (content: unknown): number => list(content).filter(({ type }) => ['input_image', 'image_url', 'image'].includes(type)).length;

function historyOf(format: Format, body: any): Item[] {
  const item = (kind: Item['kind'], content: unknown, id?: string): Item => ({ kind, id, text: textOf(content), pictures: picturesIn(content) });
  if (format === 'responses') {
    if (typeof body.input === 'string') return [item('user', body.input)];
    return list(body.input).flatMap((entry) => entry.type === 'function_call' ? [item('call', '', entry.call_id)]
      : entry.type === 'function_call_output' ? [item('result', entry.output, entry.call_id)]
        : entry.role === 'user' ? [item('user', entry.content)] : []);
  }
  return list(body.messages).flatMap(({ role, content, tool_calls, tool_call_id }) => {
    if (role === 'tool') return [item('result', content, tool_call_id)];
    if (format === 'chat' && role === 'assistant') return list(tool_calls).map(({ id }) => item('call', '', id));
    const parts = list(content);
    const own = parts.filter(({ type }) => !type.startsWith('tool_'));
    return [
      ...parts.filter(({ type }) => type === 'tool_use').map(({ id }) => item('call', '', id)),
      ...parts.filter(({ type }) => type === 'tool_result').map((part) => item('result', part.content, part.tool_use_id)),
      ...(role === 'user' && (own.length || typeof content === 'string') ? [item('user', typeof content === 'string' ? content : own)] : []),
    ];
  });
}

/** The next reply follows from the history alone, so a conversation goes on after a reload. */
function replyTo(history: Item[], script?: Call[][]): Reply {
  // A picture that a page passes on in a message of its own is no new wish, and one that failed was never answered.
  const wishes = history.filter(({ kind, text, pictures }) => kind === 'user' && text && !pictures && !/\bfail-(\d|cut)/.test(text));
  const last = wishes.at(-1);
  // The page of a character adds its card, which holds both languages.
  const chinese = /\p{Script=Han}/u.test(last?.text.split('The card is now')[0] ?? '');
  const say = (zh: string, en: string) => chinese ? zh : en;
  if (!script) return { text: say('固定回复：连接正常。', 'Fixed reply: the connection works.') };
  const calls = script[wishes.length - 1];
  if (!calls) return { text: say('固定的剧本到这里就结束了，请重新开始一次对话。', 'The fixed script ends here. Please start a new conversation.') };
  // A call that broke off is done once more.
  const since = history.slice(history.indexOf(last!) + 1);
  const next = calls[since.filter(({ kind, text }) => kind === 'result' && !text.startsWith('This broke off')).length];
  if (next) return { text: `${next[chinese ? 'zh' : 'en']}${say('。', '.')}`, call: { name: next.name, input: next.name === 'run' ? { note: next[chinese ? 'zh' : 'en'], ...next.input } : next.input } };
  const pictures = since.reduce((sum, item) => sum + item.pictures, 0);
  return { text: say(`做好了。${pictures ? `我一共看了 ${pictures} 张照片，` : ''}还想改哪里就告诉我。`, `Done. ${pictures ? `I looked at ${pictures} photos. ` : ''}Tell me what else to change.`) };
}

/** A turn of the game: the same fixed replies as in debug mode, read from nothing but the request, as a real model has to. */
function playOn(history: Item[]) {
  const at = history.findLastIndex(({ kind, text }) => kind === 'user' && text.includes('Anify current run operation id: '));
  const results = history.slice(at).filter(({ kind }) => kind === 'result').map(({ text }) => text);
  // Codex adds the skills to the message, and a service may take both as one.
  const prompt = history[at]!.text.replace(/<skill>.*?<\/skill>/gsu, '').trim();
  const characters = /characters in this run, by ID: (.*)/u.exec(prompt)![1]!;
  return debugReply({
    runId: /current run operation id: (\S+)/u.exec(prompt)![1]!,
    // shortcut: only the last paragraph of what the player said, until a test says more.
    input: prompt.split('\n\n').at(-1)!,
    gm: prompt.includes('GM logical thread id'),
    characters: characters === 'none' ? [] : characters.split(', '),
  }, results);
}

/** Whole characters, so that no emoji is cut in two. */
const pieces = (text: string, size: number) => Array.from({ length: Math.ceil([...text].length / size) }, (_, at) => [...text].slice(at * size, (at + 1) * size).join(''));

const ENCODERS: Record<Format, (reply: Reply, model: string) => Event[]> = {
  responses({ text, call }, model) {
    const message = { type: 'message', id: `msg_${randomUUID()}`, role: 'assistant' };
    const item = { type: 'function_call', id: `fc_${randomUUID()}`, call_id: `call_${randomUUID()}`, name: call?.name, namespace: call?.namespace };
    const input = JSON.stringify(call?.input);
    const part = { type: 'output_text', text, annotations: [] };
    const output = [{ ...message, status: 'completed', content: [part] }, ...(call ? [{ ...item, status: 'completed', arguments: input }] : [])];
    const response = { id: `resp_${randomUUID()}`, object: 'response', created_at: Math.floor(Date.now() / 1000), model };
    const at = { item_id: message.id, output_index: 0, content_index: 0 };
    const events: Record<string, unknown>[] = [
      { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
      { type: 'response.output_item.added', output_index: 0, item: { ...message, status: 'in_progress', content: [] } },
      { type: 'response.content_part.added', ...at, part: { ...part, text: '' } },
      ...pieces(text, 3).map((delta) => ({ type: 'response.output_text.delta', ...at, delta })),
      { type: 'response.output_text.done', ...at, text },
      { type: 'response.content_part.done', ...at, part },
      { type: 'response.output_item.done', output_index: 0, item: output[0] },
      ...(call ? [
        { type: 'response.output_item.added', output_index: 1, item: { ...item, status: 'in_progress', arguments: '' } },
        ...pieces(input, 80).map((delta) => ({ type: 'response.function_call_arguments.delta', item_id: item.id, output_index: 1, delta })),
        { type: 'response.function_call_arguments.done', item_id: item.id, output_index: 1, arguments: input },
        { type: 'response.output_item.done', output_index: 1, item: output[1] },
      ] : []),
      { type: 'response.completed', response: {
        ...response, status: 'completed', output,
        usage: { input_tokens: usage.input, output_tokens: usage.output, total_tokens: usage.input + usage.output },
      } },
    ];
    return events.map((event, sequence_number) => [String(event.type), { ...event, sequence_number }]);
  },
  chat({ text, call }, model) {
    const base = { id: `chatcmpl-${randomUUID()}`, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model };
    const chunk = (delta: object, finish_reason: string | null = null): Event => ['', { ...base, choices: [{ index: 0, delta, finish_reason }] }];
    return [
      chunk({ role: 'assistant', content: '' }),
      ...pieces(text, 3).map((content) => chunk({ content })),
      ...(call ? [
        chunk({ tool_calls: [{ index: 0, id: `call_${randomUUID()}`, type: 'function', function: { name: call.name, arguments: '' } }] }),
        ...pieces(JSON.stringify(call.input), 80).map((part) => chunk({ tool_calls: [{ index: 0, function: { arguments: part } }] })),
      ] : []),
      chunk({}, call ? 'tool_calls' : 'stop'),
      ['', { ...base, choices: [], usage: { prompt_tokens: usage.input, completion_tokens: usage.output, total_tokens: usage.input + usage.output } }],
      ['', '[DONE]'],
    ];
  },
  messages({ text, call }, model) {
    const block = (index: number, content_block: object, deltas: object[]) => [
      { type: 'content_block_start', index, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
      { type: 'content_block_stop', index },
    ];
    return [
      { type: 'message_start', message: {
        id: `msg_${randomUUID()}`, type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null,
        usage: { input_tokens: usage.input, output_tokens: 1 },
      } },
      ...block(0, { type: 'text', text: '' }, pieces(text, 3).map((part) => ({ type: 'text_delta', text: part }))),
      ...(call ? block(1, { type: 'tool_use', id: `toolu_${randomUUID()}`, name: call.name, input: {} },
        pieces(JSON.stringify(call.input), 80).map((part) => ({ type: 'input_json_delta', partial_json: part }))) : []),
      { type: 'message_delta', delta: { stop_reason: call ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: usage.output } },
      { type: 'message_stop' },
    ].map((event) => [event.type, event]);
  },
};

async function* stream(events: Event[], cut: boolean) {
  const encoder = new TextEncoder();
  for (const [name, data] of cut ? events.slice(0, events.length / 2) : events) {
    yield encoder.encode(`${name && `event: ${name}\n`}data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
    await wait(15);
  }
  if (cut) throw new Error('fail-cut');
}

/** Draws the same figure for every wish, and takes only what both OpenAI and OpenRouter take. */
async function draw(request: Request, headers: Record<string, string>): Promise<Response> {
  const fail = (status: number, message: string, code = `fixed_${status}`) => Response.json({ error: { type: 'image_generation_user_error', code, message } }, { status, headers });
  const body: any = await request.json().catch(() => null);
  if (!body?.model || !body.prompt) return fail(400, 'The request names no model or no prompt.');
  if (body.background !== 'transparent' || body.output_format !== 'webp') return fail(400, 'The fixed figure is a webp with a transparent background.');
  if ((body.size ?? body.aspect_ratio) !== (body.size ? '1024x1536' : '2:3')) return fail(400, 'The fixed figure has the size 1024x1536.');
  const [, failure] = PICTURE_FAILURE.exec(`${body.model} ${body.prompt}`) ?? [];
  if (Number(failure)) return fail(Number(failure), `The fixed reply ${failure} from ${body.model}.`);
  if (failure === 'refused') return fail(400, 'Your request was rejected by the safety system.', 'moderation_blocked');
  if (failure === 'slow') await wait(20_000, undefined, { signal: request.signal });
  const picture = readFileSync(new URL(failure === 'opaque' ? 'figure-opaque.webp' : 'figure.webp', import.meta.url));
  return Response.json({ created: Math.floor(Date.now() / 1000), data: [{ b64_json: picture.toString('base64') }] }, { headers });
}

/** Answers a request to any address that ends like one of a provider. The page may call it from another origin. */
export async function fakeModel(request: Request): Promise<Response> {
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? '*',
    'cache-control': 'no-store',
  };
  const fail = (status: number, message: string) => Response.json({ type: 'error', error: { type: `fixed_${status}`, code: `fixed_${status}`, message } }, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const { pathname } = new URL(request.url);
  // Everybody may read this list at OpenRouter.
  if (request.method === 'GET' && pathname.endsWith('/images/models')) {
    const supported_parameters = { background: { type: 'enum', values: ['auto', 'transparent', 'opaque'] }, output_format: { type: 'enum', values: ['png', 'webp'] }, output_compression: { type: 'range', min: 0, max: 100 } };
    return Response.json({ data: PICTURE_MODELS.map((id) => ({ id, name: id, supported_parameters })) }, { headers });
  }
  if (!/^Bearer \S/.test(request.headers.get('authorization') ?? '') && !request.headers.get('x-api-key')) return fail(401, 'The request has no key.');
  if (request.method === 'POST' && pathname.endsWith('/images/generations')) return draw(request, headers);
  if (request.method === 'GET' && pathname.endsWith('/models')) return Response.json({ object: 'list', data: MODELS.map((id) => ({ id, object: 'model', display_name: id })) }, { headers });
  const [, format] = Object.entries(FORMATS).find(([path]) => pathname.endsWith(path)) ?? [];
  if (request.method !== 'POST' || !format) return fail(404, 'There is nothing at this address.');

  const body: any = await request.json().catch(() => null);
  if (!body?.model) return fail(400, 'The request names no model.');
  if (body.stream !== true) return fail(400, 'Fixed replies are only streamed.');
  const history = historyOf(format, body);
  const ids = (kind: Item['kind']) => history.filter((item) => item.kind === kind).map(({ id }) => id).sort().join();
  if (ids('call') !== ids('result')) return fail(400, 'Every tool call needs its result, and every result its call.');
  const [, failure] = FAILURE.exec(`${body.model} ${history.findLast(({ kind }) => kind === 'user')?.text}`) ?? [];
  if (Number(failure)) return fail(Number(failure), `The fixed reply ${failure} from ${body.model}.`);
  if (failure === 'slow') await wait(20_000, undefined, { signal: request.signal });

  // A ChatGPT plan takes tools only inside a namespace, which their calls then name.
  const tools = list(body.tools).flatMap((tool) => tool.type === 'namespace' ? tool.tools.map((inner: object) => ({ ...inner, namespace: tool.name })) : [tool.function ?? tool]);
  const run = tools.find(({ name }) => name === 'run');
  // What the page says about its tool tells a world from a room.
  const script = run ? callsOf(/\bworld\b/.test(run.description) ? WORLD : ROOM) : tools.some(({ name }) => name === 'edit_card') ? CARDS : undefined;
  let reply = replyTo(history, script);
  if (tools.some(({ name }) => name === 'mcp__anify__anify_begin_operation')) {
    const { text = '', call, fail: fails, waitMs } = playOn(history);
    if (fails) return fail(503, 'The player asked for a failure.');
    if (waitMs) await wait(waitMs, undefined, { signal: request.signal });
    reply = { text, call: call && { name: `mcp__anify__${call.name}`, input: call.arguments } };
  }
  if (reply.call) reply.call.namespace = tools.find(({ name }) => name === reply.call!.name)?.namespace;
  const events = ENCODERS[format](reply, body.model);
  // Not the generator itself: Node ends the whole process when the page leaves during the last piece of one.
  return new Response(WebStream.from(stream(events, failure === 'cut')) as ReadableStream, { headers: { ...headers, 'content-type': 'text/event-stream' } });
}
