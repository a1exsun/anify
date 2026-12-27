import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adventureMediaUnlocked, nextShowcaseStep } from '../../src/app/adventure/campaign-zero-showcase.ts';

export type Account = 'A' | 'B' | 'C';

/** Plain HTTP access to a running local fixture, as Web and the GM Shell have it. */
export function engineClient(url: URL, tokens: Record<Account, string>) {
  const request = (account: Account, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => fetch(new URL(path, url), {
    method,
    headers: { authorization: `Bearer ${tokens[account]}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID(), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  /** One MCP tool call as the Shell or a native client makes it; returns structured content or throws the tool error. */
  const tool = async (account: Account, name: string, args: Record<string, unknown> = {}, run: { operation?: string; thread?: string; debug?: boolean } = {}) => {
    const response = await request(account, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, {
      ...(run.operation ? { 'x-anify-operation-id': run.operation } : {}),
      ...(run.thread ? { 'x-anify-gm-thread-id': run.thread } : {}),
      ...(run.debug ? { 'x-anify-debug': '1' } : {}),
    });
    const payload = await response.json() as any;
    if (payload.error || payload.result?.isError) throw new Error(payload.error?.message ?? payload.result.structuredContent.error.message);
    assert.deepEqual(JSON.parse(payload.result.content[0].text), payload.result.structuredContent);
    return payload.result.structuredContent as Record<string, any>;
  };
  const save = async (account: Account) => (await (await request(account, 'GET', '/api/v1/player/save')).json() as { record: any }).record;
  return { request, tool, save };
}

/**
 * Finish one new media task in the account's active save through the ordinary GM tools, opening an adventure if none runs.
 * Campaign 0 plays its showcase up to the step that unlocks this kind, so it yields the fixed public file.
 */
export async function completeMedia(client: ReturnType<typeof engineClient>, account: Account, kind: 'image' | 'video') {
  const { request, tool, save } = client;
  const resolve = (operation_id: string, showcase?: string) => tool(account, 'anify_apply_gm_resolution', { operation_id,
    resolution: { type: 'adventure', narrative: 'A synthetic scene.', choices: ['One', 'Two', 'Three'], ...(showcase ? { showcase } : {}) } }, { thread });
  const { active } = await (await request(account, 'GET', '/api/v1/player/companions')).json() as { active: unknown };
  const record = await save(account);
  assert.ok(record, `Account ${account} has no save yet.`);
  let { game } = record;
  if (!game.adventure) {
    if (!game.pendingGmThreadId) {
      const entered = await request(account, 'POST', '/api/v1/player/action', { command: 'explore.enter wilds', active });
      assert.equal(entered.status, 200, await entered.text());
      ({ game } = await save(account));
    }
    const operation_id = crypto.randomUUID();
    await tool(account, 'anify_start_adventure', { operation_id, session_intent: 'new', area_id: game.currentAreaId }, { thread: game.pendingGmThreadId });
    ({ game } = await save(account));
  }
  const thread: string | undefined = game.adventure.gmThreadId ?? undefined;
  if (game.adventure.phase === 'opening') await resolve(crypto.randomUUID());
  ({ game } = await save(account));
  const session = { adventure_session_id: game.adventure.sessionId as string };
  while (!adventureMediaUnlocked(game.adventure, kind)) {
    const { operation_id } = await tool(account, 'roll_check', { ...session, revision: game.resumeCheckpoint.revision,
      action: 'Open the door', ability: 'INT', dc: 10, stakes: 'None.' }, { thread });
    const step = nextShowcaseStep(game.adventure)!;
    if (step === 'illustration') await tool(account, 'anify_generate_adventure_image', { ...session, operation_id, summary: 'A door.', prompt: 'A door.' }, { thread });
    await resolve(operation_id, step);
    ({ game } = await save(account));
  }
  const input = { ...session, summary: `A synthetic ${kind}.`, prompt: `Private prompt ${crypto.randomUUID()}.` };
  // Asking again returns the same task and wakes its alarm, which otherwise looks after five seconds.
  for (const deadline = Date.now() + 30_000; Date.now() < deadline; await new Promise((done) => setTimeout(done, 50))) {
    const task = await tool(account, `anify_generate_adventure_${kind}`, input, { thread });
    if (task.status === 'completed') return { active, sourceSessionId: session.adventure_session_id, taskId: task.task_id as string, kind, url: task.url as string };
    assert.notEqual(task.status, 'failed', task.error);
  }
  throw new Error('The synthetic media task did not finish in time.');
}

if (import.meta.main) {
  const [file, account, kind] = process.argv.slice(2);
  if (!file || !['A', 'B', 'C'].includes(account!) || (kind !== 'image' && kind !== 'video')) {
    throw new Error('Usage: engine-client.ts <session.json> <A|B|C> <image|video>');
  }
  const { url, tokens } = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(new URL(url).hostname, '127.0.0.1', 'Synthetic media exists only in the local fixture.');
  console.log(JSON.stringify(await completeMedia(engineClient(new URL(url), tokens), account as Account, kind)));
}
