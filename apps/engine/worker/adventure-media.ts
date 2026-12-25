import { promptRef } from './prompt-runtime.ts';
import { mediaResult } from './media-assets.ts';
import type { MediaInput } from './media-model.ts';
import { readUserState, requireOperationId } from './operation-store.ts';
import { adventureMediaUnlocked, nextShowcaseStep } from '../src/app/adventure/campaign-zero-showcase.ts';
import type { AdventureSession } from '../src/types.ts';
import { withPartyIdentity } from './party-context.ts';

// Campaign 0 shows fixed media from the public R2 bucket instead of rendering it.
const CAMPAIGN_ZERO_ILLUSTRATIONS = ['intro/immersive-1.png', 'intro/immersive-2.png', 'intro/immersive-3.png'];
const CAMPAIGN_ZERO_MEMORIES = { image: 'intro/gen-1.png', video: 'intro/gen-1.mp4' } as const;

function campaignZeroAsset(kind: 'image' | 'video', illustrated: boolean, adventure: AdventureSession): string {
  if (illustrated) {
    if (nextShowcaseStep(adventure) !== 'illustration') throw new Error('Campaign 0 illustrates only its three door scenes.');
    return CAMPAIGN_ZERO_ILLUSTRATIONS[adventure.showcase];
  }
  if (!adventureMediaUnlocked(adventure, kind)) {
    throw new Error(`Campaign 0 unlocks the ${kind === 'video' ? 'video' : 'album'} memory once the story guides the player to it.`);
  }
  return CAMPAIGN_ZERO_MEMORIES[kind];
}

/** A debug run shows the same prepared media in an ordinary adventure, so no render is paid for. */
function debugAsset(kind: 'image' | 'video', illustrated: boolean, adventure: AdventureSession): string {
  return illustrated
    ? CAMPAIGN_ZERO_ILLUSTRATIONS[adventure.turnCount % CAMPAIGN_ZERO_ILLUSTRATIONS.length]
    : CAMPAIGN_ZERO_MEMORIES[kind];
}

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
    if (!pending || pending.operation_id !== operationId
      || pending.check_result.adventure_session_id !== values.adventure_session_id
      || pending.check_result.revision !== save.game.resumeCheckpoint.revision) {
      throw new Error('An immersive illustration requires the current resolved D20 turn before its narrative commit.');
    }
    illustration = { operation_id: operationId, turn_number: save.game.adventure.turnCount + 1 };
  }
  if (!env.ANIFY_MEDIA_SIGNING_KEY || env.ANIFY_MEDIA_SIGNING_KEY.length < 32 || !env.ADVENTURE_MEDIA) throw new Error('Adventure media service is not configured.');
  const adventure = save.game.adventure;
  const pickAsset = adventure.campaignZero ? campaignZeroAsset : debug ? debugAsset : undefined;
  const fixedAsset = pickAsset?.(kind, illustration !== undefined, adventure);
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
