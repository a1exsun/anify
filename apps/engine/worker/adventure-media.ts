import { promptRef } from './prompt-runtime.ts';
import { mediaResult } from './media-assets.ts';
import type { MediaInput } from './media-model.ts';
import { readUserState, requireOperationId } from './operation-store.ts';
import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import { debugAsset, prologueAsset, runningPrologue } from '../src/app/adventure/prologue.ts';
import type { CoreSaveData } from '../src/types.ts';
import { withPartyIdentity } from './party-context.ts';

const inputProperties = {
  adventure_session_id: { type: 'string', minLength: 1, maxLength: 200 },
  summary: { type: 'string', minLength: 1, maxLength: 4000, description: promptRef('engine.media.001') },
  prompt: { type: 'string', minLength: 1, maxLength: 8000, description: promptRef('engine.media.002') },
} as const;

const generationTools = (['image', 'video'] as const).map((kind) => ({
  name: `anify_generate_adventure_${kind}`,
  description: promptRef('engine.media.003', { kind }),
  inputSchema: {
    type: 'object',
    properties: {
      ...inputProperties,
      ...(kind === 'image' ? { operation_id: {
        type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9._:-]+$',
      } } : {}),
    },
    required: Object.keys(inputProperties),
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      kind: { type: 'string', const: kind },
      task_id: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['queued', 'running', 'completed', 'failed'] },
      error: { type: ['string', 'null'] },
      summary: inputProperties.summary,
      prompt: inputProperties.prompt,
      url: { type: ['string', 'null'], description: promptRef('engine.media.004') },
    },
    required: ['task_id', 'kind', 'status', 'summary', 'prompt', 'url', 'error'],
    additionalProperties: false,
    oneOf: [
      { properties: { status: { enum: ['queued', 'running', 'failed'] }, url: { type: 'null' } } },
      { properties: { status: { const: 'completed' }, url: { type: 'string', minLength: 1 } } },
    ],
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
}));

/** The prologue and debug runs show prepared files instead of rendering. */
async function fixedAssetOf(game: CoreSaveData, kind: 'image' | 'video', illustrated: boolean, debug: boolean, env: Env): Promise<string | undefined> {
  if (game.adventure!.prologueStep === null && !debug) return undefined;
  const world = await new KvDataProvider(env.WORLD_DATA).loadWorld(game.worldId, game.language);
  const prologue = runningPrologue(world, game.adventure);
  if (prologue) return prologueAsset(prologue, world, game, kind, illustrated);
  return debug ? debugAsset(world, kind, illustrated) : undefined;
}

export async function generateAdventureMedia(
  kind: 'image' | 'video',
  args: Record<string, unknown>,
  uid: string,
  env: Env,
  origin: string,
  trustedOperationId: string | null = null,
  bindings: string[] = [],
  debug = false,
): Promise<Record<string, unknown>> {
  if (Object.keys(args).some((key) => !Object.hasOwn(inputProperties, key) && !(kind === 'image' && key === 'operation_id'))) {
    throw new Error('Unsupported adventure media input field.');
  }
  const values = {} as Record<keyof typeof inputProperties, string>;
  for (const key of Object.keys(inputProperties) as Array<keyof typeof inputProperties>) {
    const value = args[key];
    if (typeof value !== 'string' || !value.trim() || value.length > inputProperties[key].maxLength) {
      throw new Error(`Invalid adventure media ${key}.`);
    }
    values[key] = value.trim();
  }
  const { save, pending } = await readUserState(env.USER_STATE, uid, bindings);
  if (!save?.game.adventure || save.game.adventure.phase !== 'active') {
    throw new Error('An active adventure is required for media generation.');
  }
  if (save.game.adventure.sessionId !== values.adventure_session_id) {
    throw new Error('Adventure session does not match the current save.');
  }
  let illustration: MediaInput['illustration'];
  if (Object.hasOwn(args, 'operation_id')) {
    const operationId = requireOperationId(args, trustedOperationId);
    if (pending?.operation_id !== operationId) {
      throw new Error('An immersive illustration requires the current resolved D20 turn before its narrative commit.');
    }
    illustration = { operation_id: operationId, turn_number: save.game.adventure.turnCount + 1 };
  }
  if (!env.ANIFY_MEDIA_SIGNING_KEY || env.ANIFY_MEDIA_SIGNING_KEY.length < 32 || !env.ADVENTURE_MEDIA) throw new Error('Adventure media service is not configured.');
  const fixedAsset = await fixedAssetOf(save.game, kind, illustration !== undefined, debug, env);
  const job = await env.ADVENTURE_MEDIA.getByName(uid).enqueue(kind, {
    ...values,
    prompt: withPartyIdentity(values.prompt, save),
    ...(illustration ? { illustration } : {}),
    ...(fixedAsset ? { fixed_asset: fixedAsset } : {}),
  });
  return mediaResult(job, uid, env.ANIFY_MEDIA_ORIGIN ?? origin, env.ANIFY_MEDIA_SIGNING_KEY);
}

export const adventureMediaTools = [...generationTools, {
  name: 'anify_adventure_media_status',
  description: promptRef('engine.media.005'),
  inputSchema: { type: 'object', properties: { task_id: { type: 'string', format: 'uuid' } }, required: ['task_id'], additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}];

export async function adventureMediaStatus(args: Record<string, unknown>, uid: string, env: Env, origin: string): Promise<Record<string, unknown>> {
  if (Object.keys(args).length !== 1 || typeof args.task_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(args.task_id)) throw new Error('Invalid media task ID.');
  if (!env.ANIFY_MEDIA_SIGNING_KEY || env.ANIFY_MEDIA_SIGNING_KEY.length < 32 || !env.ADVENTURE_MEDIA) throw new Error('Adventure media service is not configured.');
  const job = await env.ADVENTURE_MEDIA.getByName(uid).get(args.task_id);
  if (!job) throw new Error('Media task not found.');
  return mediaResult(job, uid, env.ANIFY_MEDIA_ORIGIN ?? origin, env.ANIFY_MEDIA_SIGNING_KEY);
}
