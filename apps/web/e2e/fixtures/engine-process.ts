// Hosts the isolated fixture of apps/engine. Tokens travel only over the parent's IPC channel.
import { pathToFileURL } from 'node:url';

import type { RemoteSaveRecordV2 } from '@/lib/remote-save-v2';
import type { FinishedMedia } from './engineFixture';

type Account = 'A' | 'B';
type Kind = FinishedMedia['kind'];

// Engine is type-checked by itself. These are the parts of its helpers used here.
interface World { world: { available?: boolean }; areas: { id: string; connectedAreas: string[] }[] }
interface Engine {
  url: URL;
  tokens: Record<string, string>;
  refused: string[];
  renders: unknown[];
  save(account: Account): Promise<RemoteSaveRecordV2>;
  seedReality(account: Account): Promise<RemoteSaveRecordV2>;
  tool(account: Account, name: string, args: Record<string, unknown>, run: { thread?: string | null }): Promise<{ operation_id: string }>;
  publish(key: string, value: string): Promise<void>;
  unpublish(key: string): Promise<void>;
  loseAssets(bucket: 'ANIFY_MEDIA_ASSETS', keys: string[]): Promise<void>;
  dispose(): Promise<void>;
}

type WorldChange = 'close' | 'move' | 'draft' | 'expire';
type Command =
  | { command: 'republish'; worldId: string; change: WorldChange }
  | { command: 'media'; account: Account; kind: Kind }
  | { command: 'hold'; hold: boolean }
  | { command: 'end'; account: Account }
  | { command: 'lose'; taskId: string; kind: Kind };

const helper = (name: string) => import(pathToFileURL(`${process.cwd()}/tests/helpers/${name}.ts`).href);
const { startLocalEngine }: { startLocalEngine(options: { port: number; worlds: { key: string; value: string }[] }): Promise<Engine> } = await helper('local-engine');
const { companionWorld, publishedCharacter, publishedWorld }: { publishedCharacter(id: string, changes: Record<string, unknown>): [string, string]; companionWorld(id: string, options?: { prologue?: boolean }): World; publishedWorld(world: World, revision: number): [string, string] } = await helper('companion-worlds');
const { completeMedia }: { completeMedia(engine: Engine, account: Account, kind: Kind): Promise<FinishedMedia> } = await helper('engine-client');

// Beside the characters of the fixture, one whom none of its worlds has.
const [key, value] = publishedCharacter('mira', { name: { zh: 'Mira', en: 'Mira' } });
const engine = await startLocalEngine({ port: 0, worlds: [{ key, value }] });
const original = { A: await engine.seedReality('A'), B: await engine.seedReality('B') };

// The fixture calls a render finished as soon as it is in this list, so keeping it out leaves the real task running.
const append = Array.prototype.push;
const held: unknown[] = [];
let holding = false;
engine.renders.push = (render: unknown) => append.call(holding ? held : engine.renders, render);

/** Finish the running adventure through the GM tools, as an ordinary ending does. */
async function endAdventure(account: Account) {
  const { adventure, resumeCheckpoint } = (await engine.save(account)).game;
  const run = { thread: adventure!.gmThreadId };
  const { operation_id } = await engine.tool(account, 'roll_check', { adventure_session_id: adventure!.sessionId,
    revision: resumeCheckpoint.revision, action: 'Go home', action_kind: 'movement', ability: 'INT', dc: 10, stakes: 'None.' }, run);
  await engine.tool(account, 'anify_apply_gm_resolution', { operation_id,
    resolution: { type: 'adventure', narrative: 'Home.', choices: [], adventureEnd: { reason: 'completed' } } }, run);
}

async function republish(worldId: string, change: WorldChange) {
  if (change === 'expire') return engine.unpublish(`trials:worlds:${worldId}`);
  const world = companionWorld(worldId, { prologue: change === 'draft' });
  if (change === 'close') world.world.available = false;
  if (change === 'move') {
    for (const area of world.areas) if (area.id === 'town') area.id = 'harbor';
    for (const area of world.areas) area.connectedAreas = area.connectedAreas.map((area) => area === 'town' ? 'harbor' : area);
  }
  await engine.publish(...publishedWorld(world, 2));
}

process.on('message', async (input: Command) => {
  let result;
  try {
    if (input.command === 'republish') await republish(input.worldId, input.change);
    if (input.command === 'media') {
      // The signed link stays in this process.
      const { active, sourceSessionId, taskId, kind } = await completeMedia(engine, input.account, input.kind);
      result = { active, sourceSessionId, taskId, kind };
    }
    if (input.command === 'hold') {
      holding = input.hold;
      if (!holding) append.apply(engine.renders, held.splice(0));
    }
    if (input.command === 'end') await endAdventure(input.account);
    if (input.command === 'lose') await engine.loseAssets('ANIFY_MEDIA_ASSETS', [`private-adventure-media/${input.taskId}.${input.kind === 'image' ? 'png' : 'mp4'}`]);
    process.send!({ refused: engine.refused, result });
  } catch (error) {
    process.send!({ refused: engine.refused, error: String(error) });
  }
});
process.on('disconnect', () => void engine.dispose().finally(() => process.exit()));
process.send!({ url: engine.url.origin, tokens: engine.tokens, original });
