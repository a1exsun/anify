import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { runAgent, type AgentEvent, type AgentTool } from '../src/create/agent.ts';
import type { Connection } from '../src/create/connection.ts';
import { failureOf } from '../src/create/failure.ts';
import { connect, type Message } from '../src/create/model.ts';
import { loadModels, ServiceError, type Format } from '../src/create/providers.ts';
import { fakeModel } from '../../../tools/local/models.ts';

const FORMATS: Format[] = ['responses', 'chat', 'messages'];
const PICTURE = 'iVBORw0KGgo=';
const KEY = 'synthetic-key-0001';
const requests: { url: string; headers: Headers; body: any }[] = [];
globalThis.fetch = async (input, init) => {
  const request = new Request(input as string, init);
  requests.push({ url: request.url, headers: request.headers, body: init?.body ? JSON.parse(init.body as string) : null });
  return fakeModel(request);
};

/** Each has an address of its own, so that tests at the same time tell their requests apart. */
let services = 0;
const service = (format: Format, model = 'fixed-reply', vision?: boolean) => ({ kind: 'custom', format, baseUrl: `https://s${services += 1}.test/v1`, key: KEY, model, vision }) as const;
const sentTo = ({ baseUrl }: { baseUrl: string }) => requests.filter(({ url }) => url.startsWith(baseUrl));
const say = (text: string): Message => ({ role: 'user', content: [{ type: 'text', text }] });

async function play(connection: Connection, messages: Message[], { tool, signal, until }: { tool?: AgentTool['run']; signal?: AbortSignal; until?: (event: AgentEvent) => boolean } = {}) {
  const events: AgentEvent[] = [];
  const run: AgentTool = {
    description: 'Runs code in the room.',
    parameters: { type: 'object', properties: { note: { type: 'string' }, code: { type: 'string' } }, required: ['note', 'code'] },
    run: tool ?? (async () => ({ text: 'No issues.', pictures: [{ mediaType: 'image/png', base64: PICTURE }] })),
  };
  for await (const event of runAgent({ model: await connect(connection), instructions: 'Build a room.', messages, tools: { run }, signal })) {
    events.push(event);
    if (until?.(event)) break;
  }
  const steps = events.filter((event) => event.type === 'step');
  return { events, steps, text: events.flatMap((event) => event.type === 'text' ? [event.text] : []).join(''), messages: steps.at(-1)?.messages ?? messages, last: events.at(-1)! };
}

test('every picture of one run reaches the model', async () => {
  for (const format of FORMATS) {
    const { text } = await play(service(format), [say('做一间粉色的卧室')], { tool: async () => ({ text: 'No issues.', pictures: [1, 2, 3, 4].map(() => ({ mediaType: 'image/png', base64: PICTURE })) }) });
    assert.match(text, /一共看了 16 张照片/, format);
  }
});

test('a Claude is asked to charge less for what it has read before, and nobody else gets the field', async () => {
  const cached = async (connection: Connection) => {
    const { length } = requests;
    await play(connection, [say('hello')]);
    return requests.slice(length).map(({ body }) => body.cache_control?.type);
  };
  assert.deepEqual([...new Set(await cached(service('messages')))], ['ephemeral']);
  assert.deepEqual([...new Set(await cached({ kind: 'key', provider: 'openrouter', key: KEY, model: 'anthropic/claude-fixed' }))], ['ephemeral']);
  assert.deepEqual([...new Set(await cached({ kind: 'key', provider: 'openrouter', key: KEY, model: 'openai/gpt-fixed' }))], [undefined]);
  for (const format of ['chat', 'responses'] as const) assert.deepEqual([...new Set(await cached(service(format)))], [undefined]);
});

describe('with the fixed replies', { concurrency: true }, () => {
  for (const format of FORMATS) {
    test(`${format}: the model works with the tool, sees every picture and goes on after the next message`, async () => {
      const first = await play(service(format), [say('做一间粉色的卧室')]);
      assert.deepEqual(first.events.filter(({ type }) => type !== 'text' && type !== 'step' && type !== 'reply').map(({ type }) => type),
        ['tool', 'result', 'tool', 'result', 'tool', 'result', 'tool', 'result', 'end']);
      assert.ok(first.events.filter(({ type }) => type === 'text').length > 20, 'the text comes in pieces');
      assert.match(first.text, /一共看了 4 张照片/);
      assert.equal(first.steps.length, 5);
      // The page keeps the messages as JSON.
      const second = await play(service(format), [...JSON.parse(JSON.stringify(first.messages)), say('灯光再暖一点')]);
      assert.match(second.text, /一共看了 1 张照片/);
      assert.deepEqual(second.last, { type: 'end', reason: 'done' });
    });

    test(`${format}: a model that can not see gets the words but no picture`, async () => {
      const blind = service(format, 'fixed-reply', false);
      const { text } = await play(blind, [say('做一间粉色的卧室')]);
      assert.doesNotMatch(text, /照片/);
      assert.doesNotMatch(JSON.stringify(sentTo(blind)), new RegExp(PICTURE));
      assert.match(JSON.stringify(sentTo(blind).at(-1)!.body), /No issues\..*can not look at pictures/);
    });

    test(`${format}: a run that was stopped goes on after its last complete step`, async () => {
      const stop = new AbortController();
      let uses = 0;
      const stopped = await play(service(format), [say('Make a bedroom')], { signal: stop.signal, tool: async () => {
        uses += 1;
        if (uses === 3) stop.abort();
        return { text: 'ok' };
      } });
      assert.deepEqual(stopped.last, { type: 'end', reason: 'stopped' });
      assert.equal(stopped.steps.length, 2);
      const rest = await play(service(format), JSON.parse(JSON.stringify(stopped.messages)));
      assert.equal(rest.events.filter(({ type }) => type === 'tool').length, 2);
      assert.deepEqual(rest.last, { type: 'end', reason: 'done' });
    });

    test(`${format}: every failure has a reason, and nothing is sent twice`, async () => {
      for (const [model, reason] of Object.entries({ 'fail-401': 'key', 'fail-402': 'credit', 'fail-404': 'model', 'fail-429': 'busy', 'fail-500': 'service', 'fail-cut': 'cut' })) {
        const failing = service(format, model);
        const { last, steps } = await play(failing, [say('Hello')]);
        assert.deepEqual(last, { type: 'failed', reason }, model);
        assert.equal(steps.length, 0);
        assert.equal(sentTo(failing).length, 1);
      }
    });

    test(`${format}: the key is only in a header, and the request does not name the SDK`, async () => {
      const own = service(format);
      await play(own, [say('Hello')], { until: ({ type }) => type === 'step' });
      const [{ url, headers, body }] = sentTo(own);
      assert.ok([headers.get('authorization'), headers.get('x-api-key')].includes(format === 'messages' ? KEY : `Bearer ${KEY}`));
      assert.doesNotMatch(url + JSON.stringify(body), new RegExp(KEY));
      assert.equal(headers.get('user-agent'), null);
      if (format === 'responses') assert.equal(body.store, false);
    });
  }

  test('a conversation can move to a service of another format', async () => {
    let messages = [say('做一间粉色的卧室')];
    for (const format of [...FORMATS, ...FORMATS]) messages = (await play(service(format), messages, { until: ({ type }) => type === 'step' })).messages;
    assert.equal(messages.at(-1)!.role, 'assistant');
  });
});

test('a conversation goes back and forth between a ChatGPT plan and other services, and each gets back only what it added itself', async () => {
  // Each thinks before it answers, and refuses the thoughts and the namespace of another one.
  const thought = (url: string) => `thought-of-${new URL(url).host.replaceAll(/\W/gu, '-')}`;
  const plain = globalThis.fetch;
  const sent: { host: string; own: number }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const text = String(init!.body);
    const thoughts = text.match(/thought-of-[\w-]+/gu) ?? [];
    const isPlan = url.includes('/__local/chatgpt/');
    if (thoughts.some((found) => found !== thought(url)) || (!isPlan && text.includes('"namespace"'))) return new Response('{"error":{"message":"The encrypted content could not be verified."}}', { status: 400 });
    sent.push({ host: new URL(url).host, own: thoughts.length });
    // The local start puts the sign-in into the request.
    const reply = await (await plain(input, isPlan ? { ...init, headers: { authorization: 'Bearer local' } } : init)).text();
    const events = url.endsWith('/messages') ? [
      { type: 'content_block_start', index: 9, content_block: { type: 'thinking', thinking: '' } }, { type: 'content_block_delta', index: 9, delta: { type: 'thinking_delta', thinking: 'Hm' } },
      { type: 'content_block_delta', index: 9, delta: { type: 'signature_delta', signature: thought(url) } }, { type: 'content_block_stop', index: 9 },
    ] : ['added', 'done'].map((state) => ({ type: `response.output_item.${state}`, output_index: 9, item: { type: 'reasoning', id: `rs_${thought(url)}`, summary: [], encrypted_content: thought(url) } }));
    // After the first event, which opens the reply.
    const [first, ...rest] = reply.split('\n\n');
    const thinking = events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}`);
    const signed = [first, ...thinking, ...rest].join('\n\n');
    return new Response(isPlan ? signed.replaceAll('"type":"function_call"', '"type":"function_call","namespace":"anify"') : signed, { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const plan = { kind: 'chatgpt', format: 'responses', baseUrl: 'http://localhost:5173/__local/chatgpt/v1', key: '', model: 'fixed-reply' } as const;
    const [openai, claude] = [service('responses'), service('messages')];
    let messages = [say('做一间粉色的卧室')];
    for (const connection of [openai, plan, claude, plan, openai]) {
      // The page keeps the messages as JSON.
      const { events, messages: next } = await play(connection, JSON.parse(JSON.stringify(messages)), { until: ({ type }) => type === 'step' });
      assert.deepEqual(events.filter(({ type }) => type === 'failed'), [], connection.kind);
      messages = next;
    }
    assert.deepEqual(sent.map(({ own }) => own > 0), [false, false, false, true, true], 'its own thoughts come back to each');
  } finally {
    globalThis.fetch = plain;
  }
});

test('the model reads why its tool failed, and may use it 30 times for one message', async () => {
  let turns = 0;
  const model = async () => new ReadableStream({ start(controller) {
    turns += 1;
    controller.enqueue({ type: 'tool-call', toolCallId: `c${turns}`, toolName: turns === 1 ? 'other' : 'run', input: turns === 2 ? '{"note":' : '{}' });
    controller.enqueue({ type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage: {} });
    controller.close();
  } });
  const tools = { run: { description: '', parameters: {}, run: async () => { throw new Error('The bed is in the wall.'); } } };
  const go = async (messages: Message[]) => {
    const events: AgentEvent[] = [];
    for await (const event of runAgent({ model: model as never, instructions: '', messages, tools })) events.push(event);
    return { events, messages: events.flatMap((event) => event.type === 'step' ? [event.messages] : []).at(-1)! };
  };
  const { events, messages } = await go([say('Hello')]);
  assert.deepEqual(events.at(-1), { type: 'end', reason: 'limit' });
  assert.equal(turns, 30);
  const told = JSON.stringify(messages);
  for (const reason of ['There is no such tool', 'no complete JSON', 'The bed is in the wall']) assert.match(told, new RegExp(reason));
  await go(messages);
  assert.equal(turns, 30, 'going on does not start the count again');
  await go([...messages, say('Go on')]);
  assert.equal(turns, 60);
});

test('the words of real services lead to the right reason', () => {
  const cases: [number, string, string][] = [
    [401, '{"error":{"message":"Incorrect API key provided","code":"invalid_api_key"}}', 'key'],
    [400, '{"error":{"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}', 'key'],
    [429, '{"error":{"message":"You exceeded your current quota, please check your plan and billing details.","code":"insufficient_quota"}}', 'credit'],
    [400, '{"error":{"message":"Your credit balance is too low to access the Anthropic API."}}', 'credit'],
    [402, '{"error":{"message":"Insufficient Balance"}}', 'credit'],
    [400, '{"error":{"message":"The requested model \'x-1\' does not exist.","code":"model_not_found"}}', 'model'],
    [400, '{"code":20012,"message":"Model does not exist. Please check it carefully."}', 'model'],
    [400, '{"error":{"message":"This model does not support image"}}', 'images'],
    [429, '{"error":{"message":"Rate limit reached for requests"}}', 'busy'],
    [529, '{"error":{"type":"overloaded_error","message":"Overloaded"}}', 'busy'],
    [400, '{"error":{"message":"Unknown parameter: foo"}}', 'request'],
    [400, '{"error":{"message":"This model\'s maximum context length is 128000 tokens."}}', 'long'],
    [503, '<html>', 'service'],
    [429, '{"error":{"code":"subscription_sharing_usage_limit_exceeded","message":"See your plan and billing."}}', 'usage'],
    [403, '{"error":{"code":"subscription_sharing_user_not_eligible","message":"No."}}', 'plan'],
    [403, '{"error":{"code":"chatgpt_refused","message":"Not in this region."}}', 'plan'],
    [401, '{"error":{"code":"chatgpt_signed_out","message":"Nobody is signed in to ChatGPT."}}', 'login'],
    [503, '{"error":{"code":"subscription_sharing_usage_unavailable","message":"No."}}', 'service'],
    [400, '{"error":{"code":"subscription_sharing_unsupported_capability","message":"The model does not support this image."}}', 'request'],
  ];
  for (const [status, body, reason] of cases) assert.equal(failureOf(new ServiceError(status, body)), reason, body);
  assert.equal(failureOf(new TypeError('Failed to fetch')), 'unreachable');
  // Within a stream the SDK keeps the code beside the words.
  assert.equal(failureOf(Object.assign(new Error('No.'), { code: 'subscription_sharing_usage_limit_exceeded' })), 'usage');
});

test('the list has the models that can chat, and says which can see when the service knows', async () => {
  const list = async (body: object) => {
    globalThis.fetch = async () => Response.json(body);
    return (await loadModels({ format: 'chat', baseUrl: 'https://service.test/v1', key: KEY })).map(({ id, vision }) => [id, vision]);
  };
  assert.deepEqual(await list({ data: [{ id: 'gpt-6' }, { id: 'text-embedding-3-small' }, { id: 'gpt-6-realtime' }, { id: 'gpt-image-2' }, { id: 'models/gemini-3-pro' }] }), [['gpt-6', undefined], ['gemini-3-pro', undefined]]);
  assert.deepEqual(await list({ data: [
    { id: 'a/sees', architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, supported_parameters: ['tools'] },
    { id: 'a/no-tools', supported_parameters: ['temperature'] },
    { id: 'a/draws', architecture: { input_modalities: ['text'], output_modalities: ['image'] } },
  ] }), [['a/sees', true]]);
  assert.deepEqual(await list({ data: [{ id: 'kimi', supports_image_in: true }, { id: 'claude', capabilities: { image_input: { supported: false } } }] }), [['kimi', true], ['claude', false]]);
  assert.deepEqual(await list({ models: [{ id: 'grok', input_modalities: ['text'] }] }), [['grok', false]]);
});
