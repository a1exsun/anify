import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';

import type { ActiveAdventure, RemoteSaveRecordV2 } from '@/lib/remote-save-v2';
import { MEDIA_ORIGIN } from './page.ts';

const ACCOUNTS: Record<string, 'A' | 'B'> = { 'fixture-user-a': 'A', 'fixture-user-b': 'B' };

export interface FinishedMedia {
  active: ActiveAdventure | null;
  sourceSessionId: string;
  taskId: string;
  kind: 'image' | 'video';
}

/** A real Engine Worker on loopback with temporary storage; its own fixture refuses every outbound request. */
export class EngineFixture {
  readonly original: Record<'A' | 'B', RemoteSaveRecordV2>;
  /** Every save is seeded in English; this answers it in another language. */
  saveLanguage: 'en' | 'zh' = 'en';
  private readonly child: ChildProcess;
  readonly url: string;
  private readonly tokens: Record<'A' | 'B', string>;

  private constructor(child: ChildProcess, ready: { url: string; tokens: Record<'A' | 'B', string>; original: Record<'A' | 'B', RemoteSaveRecordV2> }) {
    this.child = child;
    this.url = ready.url;
    this.tokens = ready.tokens;
    this.original = ready.original;
    if (new URL(this.url).hostname !== '127.0.0.1') throw new Error('The Engine fixture must stay on loopback.');
  }

  static async start(): Promise<EngineFixture> {
    const child = fork(new URL('./engine-process.ts', import.meta.url), { cwd: new URL('../../../engine/', import.meta.url), execArgv: ['--experimental-strip-types'] });
    const exited = once(child, 'exit').then(() => { throw new Error('The Engine fixture exited before it was ready.'); });
    const [ready] = await Promise.race([once(child, 'message'), exited]);
    exited.catch(() => undefined);
    return new EngineFixture(child, ready as never);
  }

  async stop(): Promise<void> {
    const exit = once(this.child, 'exit');
    this.child.disconnect();
    await exit;
  }

  /** Republish a world, publish a draft that begins with a prologue, or let a world expire; resolves to every outbound origin the fixture has refused. */
  async republish(worldId: string, change: 'close' | 'move' | 'draft' | 'expire'): Promise<string[]> {
    return (await this.command({ command: 'republish', worldId, change })).refused;
  }

  /** Finish one synthetic media task in the account's active save, opening an adventure if none runs. */
  async completeMedia(uid: string, kind: 'image' | 'video'): Promise<FinishedMedia> {
    return (await this.command({ command: 'media', account: ACCOUNTS[uid], kind })).result as FinishedMedia;
  }

  /** While held, submitted renders keep running; letting go finishes them at Engine's next poll. */
  async holdRenders(hold: boolean): Promise<void> {
    await this.command({ command: 'hold', hold });
  }

  async endAdventure(uid: string): Promise<void> {
    await this.command({ command: 'end', account: ACCOUNTS[uid] });
  }

  /** Delete the stored file of a finished task while the task remains. */
  async loseFile({ taskId, kind }: FinishedMedia): Promise<void> {
    await this.command({ command: 'lose', taskId, kind });
  }

  private async command(message: Record<string, unknown>): Promise<{ refused: string[]; result?: unknown }> {
    const reply = once(this.child, 'message');
    this.child.send(message);
    const [answer] = await reply as [{ refused: string[]; result?: unknown; error?: string }];
    if (answer.error) throw new Error(answer.error);
    return answer;
  }

  async request(uid: string, method: string, path: string, body: unknown, key?: string): Promise<{ status: number; json: unknown }> {
    const response = await fetch(new URL(path, this.url), {
      method,
      headers: {
        authorization: `Bearer ${this.tokens[ACCOUNTS[uid]]}`,
        'content-type': 'application/json',
        ...(key ? { 'idempotency-key': key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    // The page may load media from one fixed origin only, as on a deployment.
    const json = JSON.parse((await response.text()).replaceAll(this.url, MEDIA_ORIGIN)) as { record?: RemoteSaveRecordV2 };
    if (json.record?.game) json.record.game.language = this.saveLanguage;
    return { status: response.status, json };
  }

  async save(uid: string): Promise<RemoteSaveRecordV2> {
    return ((await this.request(uid, 'GET', '/api/v1/player/save', null)).json as { record: RemoteSaveRecordV2 }).record;
  }

  async tool(uid: string, name: string, args: Record<string, unknown>, thread: string): Promise<void> {
    const response = await fetch(new URL('/mcp', this.url), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.tokens[ACCOUNTS[uid]]}`,
        'content-type': 'application/json',
        'x-anify-gm-thread-id': thread,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const payload = await response.json() as { error?: { message: string }; result?: { isError?: boolean; content: Array<{ text: string }> } };
    if (payload.error || payload.result?.isError) throw new Error(payload.error?.message ?? payload.result!.content[0].text);
  }
}
