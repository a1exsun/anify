// Stands for `codex app-server` in codex.test.ts. The words of the user choose what happens, and every message it gets is printed to a file.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [, , log, account] = process.argv;
const send = (message: object) => process.stdout.write(`${JSON.stringify(message)}\n`);
let count = 0;
let turn = { threadId: '', turnId: '' };
const calls = new Set<string>();
const say = (delta: string) => send({ method: 'item/agentMessage/delta', params: { ...turn, itemId: `msg_${count += 1}`, delta } });
const call = (code: string) => {
  const callId = `call_${count += 1}`;
  calls.add(callId);
  send({ id: callId, method: 'item/tool/call', params: { ...turn, callId, tool: 'run', arguments: { code } } });
};
const end = (status = 'completed', error: object | null = null) => {
  send({ method: 'thread/tokenUsage/updated', params: { ...turn, tokenUsage: { last: { inputTokens: 5, outputTokens: 2, totalTokens: 7 } } } });
  send({ method: 'turn/completed', params: { threadId: turn.threadId, turn: { id: turn.turnId, status, error } } });
};

createInterface({ input: process.stdin }).on('line', (line) => {
  appendFileSync(log!, `${line}\n`);
  const { id, method, params, result } = JSON.parse(line);
  if (result) {
    calls.delete(id);
    if (calls.size) return;
    say(`Got ${result.contentItems.map(({ type }: { type: string }) => type).join('+')}`);
    return end();
  }
  if (method === 'initialize') send({ id, result: {} });
  if (method === 'account/read') send({ id, result: { account: account === 'none' ? null : { type: 'chatgpt' }, requiresOpenaiAuth: true } });
  if (method === 'model/list') send({ id, result: { data: [{ model: 'gpt-6.3-astra', displayName: 'GPT-6.3-Astra' }] } });
  if (method === 'thread/start') send({ id, result: { thread: { id: `thread-${count += 1}` }, isolatedDynamicTools: params.model !== 'old-codex' } });
  if (method === 'thread/unsubscribe') send({ id, result: {} });
  if (method === 'turn/interrupt') { calls.clear(); send({ id, result: {} }); end('interrupted'); }
  if (method !== 'turn/start') return;
  turn = { threadId: params.threadId, turnId: `turn-${count += 1}` };
  send({ id, result: { turn: { id: turn.turnId } } });
  const wish: string = params.input.at(-1).text;
  if (wish === 'wait') return;
  if (wish === 'crash') process.exit(1);
  if (wish === 'limit') return end('failed', { message: 'Try again at 5 pm.', codexErrorInfo: 'usageLimitExceeded' });
  // What only a Codex with tools of its own asks for.
  if (wish === 'command') send({ id: 'command', method: 'item/commandExecution/requestApproval', params: turn });
  say('Hel');
  if (wish === 'break') return end('failed', { message: 'Lost.', codexErrorInfo: 'other' });
  if (wish.startsWith('build')) call('first');
  if (wish === 'build twice') call('second');
  if (!calls.size) end();
});
