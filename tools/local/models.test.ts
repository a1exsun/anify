import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createGateway } from './gateway.ts';
import { RUNS } from './room-script.ts';
import { RUNS as WORLD } from './world-script.ts';

const origin = `http://localhost:${Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110) + 40}`;
const PICTURE = 'data:image/png;base64,AAAA';
let close: () => void;
before(async () => { close = await createGateway(async (header) => header, { email: '', password: '' }).listen(origin); });
after(() => close());

type Turn = { text: string; id?: string; run?: { note: string; code: string } };
type Format = {
  path: string;
  headers: Record<string, string>;
  tools: object[];
  body(history: object[]): object;
  user(text: string): object[];
  /** The turn of the model and the result of its tool, with a picture. */
  answer(turn: Turn): object[];
  /** Puts a turn together from nothing but the pieces of the stream. */
  read(events: any[]): Turn;
};
const input = (events: string[]) => events.length ? JSON.parse(events.join('')) : undefined;
const FORMATS: Record<string, Format> = {
  responses: {
    path: '/responses', headers: { authorization: 'Bearer key' }, tools: [{ type: 'function', name: 'run' }],
    body: (history) => ({ input: history }),
    user: (text) => [{ role: 'user', content: [{ type: 'input_text', text }] }],
    answer: ({ id }) => [
      { type: 'function_call', call_id: id, name: 'run', arguments: '{}' },
      { type: 'function_call_output', call_id: id, output: [{ type: 'input_text', text: 'ok' }, { type: 'input_image', image_url: PICTURE }] },
    ],
    read: (events) => {
      assert.equal(events.at(-1).type, 'response.completed');
      return {
        text: events.filter(({ type }) => type === 'response.output_text.delta').map(({ delta }) => delta).join(''),
        id: events.find(({ type, item }) => type === 'response.output_item.added' && item.type === 'function_call')?.item.call_id,
        run: input(events.filter(({ type }) => type === 'response.function_call_arguments.delta').map(({ delta }) => delta)),
      };
    },
  },
  chat: {
    path: '/chat/completions', headers: { authorization: 'Bearer key' }, tools: [{ type: 'function', function: { name: 'run' } }],
    body: (history) => ({ messages: [{ role: 'system', content: 'Build.' }, ...history] }),
    user: (text) => [{ role: 'user', content: text }],
    answer: ({ id }) => [
      { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'run', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: id, content: 'ok' },
      // Tools answer only with text in this format, so the picture follows in a message.
      { role: 'user', content: [{ type: 'text', text: 'The photo' }, { type: 'image_url', image_url: { url: PICTURE } }] },
    ],
    read: (events) => {
      assert.equal(events.pop(), '[DONE]');
      const deltas = events.flatMap(({ choices }) => choices.map(({ delta }: any) => delta));
      const calls = deltas.flatMap(({ tool_calls }) => tool_calls ?? []);
      assert.equal(events.at(-2).choices[0].finish_reason, calls.length ? 'tool_calls' : 'stop');
      return { text: deltas.map(({ content }) => content ?? '').join(''), id: calls[0]?.id, run: input(calls.map((call) => call.function.arguments)) };
    },
  },
  messages: {
    path: '/messages', headers: { 'x-api-key': 'key' }, tools: [{ name: 'run' }],
    body: (history) => ({ messages: history }),
    user: (text) => [{ role: 'user', content: [{ type: 'text', text }] }],
    answer: ({ id }) => [
      { role: 'assistant', content: [{ type: 'tool_use', id, name: 'run', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: 'ok' }, { type: 'image', source: {} }] }] },
    ],
    read: (events) => {
      const run = input(events.flatMap(({ delta }) => delta?.partial_json ?? []));
      assert.equal(events.at(-2).delta.stop_reason, run ? 'tool_use' : 'end_turn');
      return { text: events.map(({ delta }) => delta?.text ?? '').join(''), id: events.find(({ content_block }) => content_block?.type === 'tool_use')?.content_block.id, run };
    },
  },
};

const ask = ({ path, headers, tools, body }: Format, history: object[], { model = 'fixed-reply', signal }: { model?: string; signal?: AbortSignal } = {}) =>
  fetch(`${origin}/__local/models/v1${path}`, { method: 'POST', headers, signal, body: JSON.stringify({ model, stream: true, tools, ...body(history) }) });
async function next(format: Format, history: object[]): Promise<Turn> {
  const response = await ask(format, history);
  assert.equal(response.status, 200, await response.clone().text());
  return format.read([...(await response.text()).matchAll(/^data: (.*)$/gm)].map(([, data]) => data === '[DONE]' ? data : JSON.parse(data!)));
}

for (const [name, format] of Object.entries(FORMATS)) {
  test(`${name}: builds the room in four runs, changes it in one and then ends`, async () => {
    const history = format.user('帮我做一间卧室');
    for (const [part, runs] of RUNS.entries()) {
      for (const { zh, code } of runs) {
        const turn = await next(format, history);
        assert.deepEqual([turn.text, turn.run], [`${zh}。`, { note: zh, code }]);
        history.push(...format.answer(turn));
      }
      const end = await next(format, history);
      assert.deepEqual([end.run, end.text.includes(`${runs.length} 张照片`)], [undefined, true], 'the pictures have arrived');
      history.push(...format.user(part ? 'And now?' : '灯光暖一点'));
    }
    assert.match((await next(format, history)).text, /^The fixed script ends here/);
  });

  test(`${name}: fails on request, by the model or by the message`, async () => {
    const wish = format.user('A room');
    for (const status of [401, 402, 404, 429, 500, 503]) {
      assert.equal((await ask(format, wish, { model: `fail-${status}` })).status, status);
      assert.equal((await ask(format, format.user(`Please fail-${status}`))).status, status);
    }
    const cut = await ask(format, wish, { model: 'fail-cut' });
    assert.equal(cut.status, 200);
    await assert.rejects(cut.text());
    await assert.rejects(ask(format, wish, { model: 'fail-slow', signal: AbortSignal.timeout(300) }), { name: 'TimeoutError' });
    assert.equal((await ask({ ...format, headers: {} }, wish)).status, 401);
    assert.equal((await ask(format, [...wish, ...format.answer({ text: '', id: 'one' }).slice(0, 1)])).status, 400, 'a call without its result');
    // A failed wish is not part of the script.
    assert.equal((await next(format, [...format.user('fail-429'), ...wish])).run?.code, RUNS[0]![0]!.code);
    assert.match((await next({ ...format, tools: [] }, wish)).text, /connection works/);
  });
}

test('a page that writes a world gets the script for worlds', async () => {
  const format = FORMATS.messages!;
  const turn = await next({ ...format, tools: [{ name: 'run', description: 'Runs JavaScript in the world.' }] }, format.user('写一个山谷'));
  assert.equal(turn.run?.code, WORLD[0]![0]!.code);
});

test('a page of another origin may read the models and send its key', async () => {
  const preflight = await fetch(`${origin}/__local/models/v1/messages`, { method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization,x-api-key' } });
  assert.deepEqual([preflight.status, preflight.headers.get('access-control-allow-headers')], [204, 'authorization,x-api-key']);
  const models = await fetch(`${origin}/__local/models/v1/models`, { headers: { authorization: 'Bearer key' } });
  assert.equal(models.headers.get('access-control-allow-origin'), '*');
  assert.equal((await models.json() as { data: { id: string }[] }).data[0]!.id, 'fixed-reply');
});

test('one fixed figure is drawn for every wish, and fails on request', async () => {
  const draw = (body: object) => fetch(`${origin}/__local/models/v1/images/generations`, { method: 'POST', headers: { authorization: 'Bearer key' },
    body: JSON.stringify({ model: 'fixed-figure', prompt: 'A sailor', background: 'transparent', output_format: 'webp', size: '1024x1536', ...body }) });
  const picture = async (body: object) => {
    const response = await draw(body);
    assert.equal(response.status, 200, await response.clone().text());
    return Buffer.from((await response.json() as { data: { b64_json: string }[] }).data[0]!.b64_json, 'base64');
  };
  const figure = await picture({});
  assert.equal(figure.subarray(8, 12).toString(), 'WEBP');
  assert.deepEqual(await picture({ size: undefined, aspect_ratio: '2:3' }), figure);
  assert.notDeepEqual(await picture({ model: 'fail-opaque' }), figure);
  for (const status of [401, 402, 429, 500]) assert.equal((await draw({ prompt: `Please fail-${status}` })).status, status);
  const refused = await draw({ model: 'fail-refused' });
  assert.deepEqual([refused.status, (await refused.json() as { error: { code: string } }).error.code], [400, 'moderation_blocked']);
  for (const wrong of [{ prompt: '' }, { background: 'auto' }, { output_format: 'png' }, { size: '1x1' }]) assert.equal((await draw(wrong)).status, 400);
  const models = await fetch(`${origin}/__local/models/v1/images/models`);
  assert.equal((await models.json() as { data: { id: string }[] }).data[0]!.id, 'fixed-figure');
});

test('a page that leaves while a reply ends does not end the local start', async () => {
  const { path, headers, body, user } = FORMATS.chat!;
  const uncaught: Error[] = [];
  const hear = (error: Error) => uncaught.push(error);
  process.on('uncaughtException', hear);
  await Promise.all(Array.from({ length: 20 }, async () => {
    const left = new AbortController();
    const reply = await fetch(`${origin}/__local/models/v1${path}`, { method: 'POST', headers, body: JSON.stringify({ model: 'fixed-reply', stream: true, ...body(user('Hi')) }), signal: left.signal });
    const reader = reply.body!.pipeThrough(new TextDecoderStream()).getReader();
    while (!(await reader.read()).value?.includes('[DONE]'));
    left.abort();
  }));
  await new Promise((resolve) => setTimeout(resolve, 100));
  process.off('uncaughtException', hear);
  assert.deepEqual(uncaught, []);
});
