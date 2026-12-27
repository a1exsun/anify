import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, test } from 'node:test';
import { createCodex } from './codex.ts';
import { createGateway } from './gateway.ts';

const origin = `http://localhost:${Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110) + 41}`;
const WEB = 'http://localhost:5173';
const PICTURE = 'data:image/png;base64,AAAA';
const folder = mkdtempSync(join(tmpdir(), 'anify-codex-'));
const gateway = createGateway(async (header) => header, { email: '', password: '' });
let stopGateway: () => void;
let codex: ReturnType<typeof createCodex>;
let log = '';

/** Serves a new stand-in for Codex, which knows no conversation yet. */
function serve({ account = 'chatgpt', command, idleMs }: { account?: string; command?: string[]; idleMs?: number } = {}) {
  log = join(folder, `${crypto.randomUUID()}.jsonl`);
  codex = createCodex(WEB, command ?? [process.execPath, fileURLToPath(new URL('fake-codex.ts', import.meta.url)), log, account], idleMs);
  gateway.serveCodex(codex.answer);
}
before(async () => { stopGateway = await gateway.listen(origin); });
afterEach(() => codex?.close());
after(() => { stopGateway(); rmSync(folder, { recursive: true }); });

type Item = Record<string, any>;
const user = (text: string): Item => ({ role: 'user', content: [{ type: 'input_text', text }] });
const result = ({ call_id }: Item): Item => ({ type: 'function_call_output', call_id, output: [{ type: 'input_text', text: 'ok' }, { type: 'input_image', image_url: PICTURE }] });
const received = (method: string): any[] => readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((message) => message.method === method).map(({ params }) => params);

const ask = (input: Item[], { signal, headers, ...body }: { signal?: AbortSignal; headers?: Record<string, string>; model?: string; tools?: object[] } = {}) =>
  fetch(`${origin}/__local/codex/v1/responses`, { method: 'POST', signal, headers, body: JSON.stringify({
    stream: true, input: [{ role: 'system', content: 'Build rooms.' }, ...input], tools: [{ type: 'function', name: 'run', description: 'Runs.', parameters: { type: 'object' } }], ...body,
  }) });
const eventsOf = async (response: Response) => [...(await response.text()).matchAll(/^data: (.*)$/gm)].map(([, data]) => JSON.parse(data!));
/** The items of one whole reply, which a page adds to its history. */
async function next(input: Item[]): Promise<Item[]> {
  const response = await ask(input);
  assert.equal(response.status, 200, await response.clone().text());
  const events = await eventsOf(response);
  assert.deepEqual([events[0].type, events.at(-1).type], ['response.created', 'response.completed']);
  const { output } = events.at(-1).response;
  const deltas = events.filter(({ type }) => type === 'response.output_text.delta').map(({ delta }) => delta).join('');
  assert.equal(deltas, output.flatMap(({ content }: Item) => content ?? []).map(({ text }: Item) => text).join(''));
  assert.deepEqual(events.filter(({ type }) => type === 'response.output_item.done').map(({ item }) => item), output);
  return output;
}
const refusal = async (response: Response) => [response.status, (await response.json() as { error: { code: string } }).error.code];

test('there is no such address without --codex', async () => {
  assert.equal((await fetch(`${origin}/__local/codex/v1/models`)).status, 404);
});

test('a conversation stays in one thread: a tool waits for the page, its pictures reach the model, and the next wish follows', async () => {
  serve();
  const history = [user('build')];
  const [text, call] = await next(history) as [Item, Item];
  assert.deepEqual([text.content[0].text, call.name, call.arguments], ['Hel', 'run', '{"code":"first"}']);
  history.push(text, call, result(call));
  const [saw] = await next(history) as [Item];
  assert.equal(saw.content[0].text, 'Got inputText+inputImage');
  history.push(saw, user('thanks'));
  await next(history);

  assert.deepEqual(received('thread/start'), [{
    model: 'gpt-6.3-astra', baseInstructions: 'Build rooms.', developerInstructions: '', isolatedDynamicTools: true, ephemeral: true, environments: [],
    dynamicTools: [{ type: 'function', name: 'run', description: 'Runs.', inputSchema: { type: 'object' } }],
  }]);
  assert.deepEqual(received('turn/start').map(({ input }) => input.map(({ text }: Item) => text)), [['build'], ['thanks']]);
});

test('two calls of one step reach the page one after the other', async () => {
  serve();
  const history = [user('build twice')];
  for (const code of ['first', 'second']) {
    const reply = await next(history);
    assert.equal(reply.at(-1)!.arguments, JSON.stringify({ code }));
    history.push(...reply, result(reply.at(-1)!));
  }
  assert.match((await next(history))[0]!.content[0].text, /^Got/);
  assert.equal(received('thread/start').length, 1);
});

test('a conversation whose thread is gone goes on in a new one that is told what happened', async () => {
  serve({ idleMs: 50 });
  const history = [user('build')];
  history.push(...await next(history));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(received('turn/interrupt').length, 1, 'nobody came for the call');
  assert.equal(received('thread/unsubscribe').length, 1);
  await next([...history, result(history.at(-1)!), user('hello')]);
  assert.equal(received('thread/start').length, 2);
  assert.deepEqual(received('turn/start').at(-1).input.map(({ text }: Item) => text), [
    'This conversation continues. So far:\n\nThe user: build\n\nYou: Hel\n\nYour call of run: {"code":"first"}\n\nIts result: ok\n[input_image]\n\nNow the user writes:',
    'hello',
  ]);
});

test('a page that leaves stops the turn', async () => {
  serve();
  await assert.rejects(ask([user('wait')], { signal: AbortSignal.timeout(500) }), { name: 'TimeoutError' });
  for (let attempt = 0; attempt < 50 && !received('thread/unsubscribe').length; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([received('turn/interrupt').length, received('thread/unsubscribe').length], [1, 1]);
});

test('every reason for no reply has its own code', async () => {
  serve();
  const limit = await ask([user('limit')]);
  assert.match(await limit.clone().text(), /额度用完了。\\nTry again at 5 pm\./);
  assert.deepEqual(await refusal(limit), [402, 'usage_limit']);
  assert.deepEqual(await refusal(await ask([user('crash')])), [502, 'codex_stopped']);
  assert.equal((await ask([user('hello')])).status, 200, 'it starts again');
  assert.deepEqual(await refusal(await ask([user('hello')], { model: 'old-codex' })), [502, 'codex_outdated']);
  assert.deepEqual(await refusal(await ask([user('hello')], { tools: [{ type: 'web_search' }] })), [400, 'request_invalid']);
  const { type, code } = (await eventsOf(await ask([user('break')]))).at(-1);
  assert.deepEqual([type, code], ['error', 'codex_failed']);
  await codex.close();
  serve({ account: 'none' });
  assert.deepEqual(await refusal(await fetch(`${origin}/__local/codex/v1/models`)), [401, 'codex_signed_out']);
  serve({ command: ['anify-no-such-command'] });
  assert.deepEqual(await refusal(await ask([user('hello')])), [503, 'codex_missing']);
});

test('only the page of Web may use the subscription, and the model gets no command of this computer', async () => {
  serve();
  assert.deepEqual(await refusal(await ask([user('hello')], { headers: { origin: 'https://elsewhere.example' } })), [403, 'origin_not_allowed']);
  assert.equal((await ask([user('command')], { headers: { origin: WEB } })).status, 200);
  await codex.close();
  assert.ok(readFileSync(log, 'utf8').includes('{"id":"command","error":'), 'the approval is refused');
});

test('the models of the subscription are listed', async () => {
  serve();
  const { data } = await (await fetch(`${origin}/__local/codex/v1/models`)).json() as { data: object[] };
  assert.deepEqual(data, [{ id: 'gpt-6.3-astra', object: 'model', display_name: 'GPT-6.3-Astra' }]);
});
