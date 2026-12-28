import assert from 'node:assert/strict';
import { test } from 'node:test';

import { collectReply, type CollectedReply } from '../src/create/agent.ts';
import { connect } from '../src/create/model.ts';
import type { Format } from '../src/create/providers.ts';
import { answerOf, callIdOf, requestOf, type ModelAnswer, type ModelQuestion } from '../src/lib/codex-shell/question.ts';
import { fakeModel } from '../../../tools/local/models.ts';

const SIGNATURE = 'c2lnbmF0dXJl';
const bodies: Record<string, any>[] = [];
globalThis.fetch = async (input, init) => {
  bodies.push(JSON.parse(init!.body as string));
  const response = await fakeModel(new Request(input as string, init));
  // Gemini signs each call and refuses the next request without the signature.
  const text = (await response.text()).replace('"type":"function","function"', `"type":"function","extra_content":{"google":{"thought_signature":"${SIGNATURE}"}},"function"`);
  return new Response(text, response);
};

const prompt = (input: string, gm: boolean) => [
  'Current published Anify instruction revision: 1', ...gm ? ['Anify GM logical thread id: gm:session-1'] : [],
  `Anify characters in this run, by ID: ${gm ? 'none' : 'thera'}`, 'Anify current run operation id: run-1', input,
].join('\n\n');
const TOOLS: ModelQuestion['tools'] = ['begin_operation', 'roll_check', 'apply_gm_resolution', 'memory_search'].map((name) => ({
  function: { name: `mcp__anify__${name.startsWith('roll') ? '' : 'anify_'}${name}`, description: name, parameters: { type: 'object', properties: {} } },
}));
const adventure = { sessionId: 'session-1', phase: 'active', gmThreadId: 'gm:session-1', turnCount: 0, choices: [] };
const RESULTS: Record<string, object> = {
  mcp__anify__anify_begin_operation: { operation_id: 'run-1', initialized: true, save: { game: { language: 'zh', worldId: 'w', currentAreaId: 'a', adventure, resumeCheckpoint: { revision: 3, stateNode: 'adventure.await_choice' } } } },
  mcp__anify__roll_check: { operation_id: 'check-1', total: 15, dc: 12, ability: '感知', outcome: 'success', actionKind: 'general' },
  mcp__anify__anify_apply_gm_resolution: { status: 'committed' },
  mcp__anify__anify_memory_search: { memories: [{ memory: '喜欢雨天' }] },
};

/** One turn, as Shell and the phone play it: Shell keeps the conversation as Chat Completions and runs the tools. */
async function play(format: Format, messages: ModelQuestion['messages'], keeps = true) {
  const model = await connect({ kind: 'custom', format, baseUrl: `https://${format}.test/v1`, key: 'synthetic-key', model: 'fixed-reply' });
  const earlier = new Map<string, CollectedReply>();
  const called: string[] = [];
  for (;;) {
    const pieces = collectReply(await model(requestOf({ messages, tools: TOOLS }, earlier)));
    let step = await pieces.next();
    while (!step.done) step = await pieces.next();
    const answer = answerOf(step.value) as Exclude<ModelAnswer, { failed: true }>;
    if (answer.calls.length === 0) {
      assert.equal(answer.finish, 'stop');
      return { called, text: answer.text };
    }
    assert.equal(answer.finish, 'tool-calls');
    const question = `shell-${called.length}`;
    if (keeps) earlier.set(callIdOf(question, 0), step.value);
    const calls = answer.calls.map((call, at) => ({ ...call, id: callIdOf(question, at) }));
    called.push(...answer.calls.map(({ name }) => name.replace('mcp__anify__', '')));
    messages = [...messages, { role: 'assistant', content: answer.text || null, tool_calls: calls.map(({ id, name, arguments: input }) => ({ id, function: { name, arguments: input } })) },
      ...calls.map(({ id, name }) => ({ role: 'tool' as const, tool_call_id: id, content: `Wall time: 0.1 seconds\nOutput:\n${JSON.stringify(RESULTS[name])}` }))];
  }
}

for (const format of ['responses', 'chat', 'messages'] as const) test(`${format}: the GM uses the tools of Anify, and a character answers in the next turn`, async () => {
  const history: ModelQuestion['messages'] = [
    { role: 'system', content: 'You are Codex.' }, { role: 'user', content: '<environment_context>\n\n</environment_context>' },
    { role: 'user', content: prompt('向前走', true) }, { role: 'user', content: '<skill>\n\nRules.\n\n</skill>' },
  ];
  const gm = await play(format, history);
  assert.deepEqual(gm.called, ['anify_begin_operation', 'roll_check', 'anify_apply_gm_resolution']);
  assert.match(gm.text, /调试回复：你继续向前走。[^]*\[CHOICES: /);
  const chat = await play(format, [...history, { role: 'assistant', content: gm.text }, { role: 'user', content: prompt('你好', false) }]);
  assert.deepEqual(chat.called, ['anify_begin_operation', 'anify_memory_search']);
  assert.match(chat.text, /我还记得：喜欢雨天/);
});

test('what a service adds to a call goes back to it, and is missing only when nobody has it any more', async () => {
  const turn: ModelQuestion['messages'] = [{ role: 'user', content: prompt('你好', false) }];
  for (const keeps of [true, false]) {
    const { length } = bodies;
    await play('chat', turn, keeps);
    const sent = bodies.slice(length).map((body) => JSON.stringify(body).split(SIGNATURE).length - 1);
    assert.deepEqual(sent, keeps ? [0, 1, 2] : [0, 0, 0]);
    // With its own calls the service also gets its own IDs back, in the calls and in the results.
    const ids = bodies.at(-1)!.messages.flatMap(({ tool_calls, tool_call_id }: any) => tool_calls?.map(({ id }: any) => id) ?? tool_call_id ?? []);
    assert.equal(new Set(ids).size, 2);
    assert.equal(ids.every((id: string) => id.startsWith(keeps ? 'call_' : 'shell-')), true);
  }
});

test('only the first instructions stay instructions, and an empty message is left out', () => {
  const { instructions, messages, tools } = requestOf({ messages: [
    { role: 'system', content: 'First.' }, { role: 'user', content: '' }, { role: 'system', content: 'Later.' }, { role: 'assistant', content: null },
  ], tools: [] }, new Map());
  assert.equal(instructions, 'First.');
  assert.deepEqual(messages, [{ role: 'user', content: [{ type: 'text', text: 'Later.' }] }]);
  assert.deepEqual(tools, []);
});
