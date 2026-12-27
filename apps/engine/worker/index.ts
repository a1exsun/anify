import type { PromptBundle } from './prompt-contract.ts';
import { promptRef, loadPrompts, resolvePromptReferences } from './prompt-runtime.ts';
import { mediaResult, verifyMediaAsset } from './media-assets.ts';
import type { MediaJob } from './media-model.ts';
import { adventureMediaTools, generateAdventureMedia, adventureMediaStatus } from './adventure-media.ts';
import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import { resolveWorldDefaultAreaId } from '../src/app/world/resolveWorldDefaultArea.ts';
import type { AdventureResolution, AdventureRuleDelta } from '../src/types.ts';
import { currentPrologueStep, type PrologueStep, prologueResolution, runningPrologue } from '../src/app/adventure/prologue.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { bearerToken, EMAIL_NOT_VERIFIED, resolveAuthPayloadFromToken, type AuthPayload } from './auth.ts';
import { isFirebaseFunctionsApiPath, proxyFirebaseFunctionsRequest } from './firebase-api.ts';
import {
  applyCanonicalGmResolution,
  dispatchCanonicalGameAction,
  initializeCanonicalGame,
  startCanonicalAdventure,
} from './game-runtime.ts';
import {
  beginOperationId,
  openingOf,
  OperationIdMismatch,
  readUserCharacterMemories,
  readUserState,
  withUserStateStub,
  requireOperationId,
  runOperationStage,
  type PendingTurn,
} from './operation-store.ts';
import playerRoutes from './routes/v1/player.ts';
import adminRoutes from './routes/v1/admin.ts';
import worldsRoutes from './routes/v1/worlds.ts';
import roomRoutes from './routes/v1/rooms.ts';
import { stampTurnEntry, normalTurnEntry, openingTurnEntry, turnEntryErrors } from './turn-entry.ts';
import { changedFields, type CanonicalSaveRecord } from './canonical-save.ts';
import { partyContext } from './party-context.ts';
import { CHARACTERS_NOTE, findCampaign, MAX_CHARACTER_TEXT, refuseOtherTasks, storyContext } from './story-context.ts';
import { calculatePlayerCharacterStats } from '../src/character-stats.ts';

const MCP_PATH = '/mcp';
const DEFAULT_LANGUAGE = 'zh';
const QUEST_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GM_THREAD_ID_PATTERN = /^gm:[A-Za-z0-9:._+-]{1,157}$/u;
const OPERATION_TOOL_NAMES = new Set([
  'anify_start_adventure',
  'anify_apply_gm_resolution',
  'anify_game_action',
  'anify_save_initialize',
  'anify_memory_remember',
  'anify_generate_adventure_image',
]);

type JsonRpcRequest = {
  id?: unknown;
  jsonrpc?: string;
  method?: unknown;
  params?: unknown;
};

type ToolResult = Record<string, unknown>;

class GmResolutionRejected extends Error {
  readonly details: {
    code: string;
    message: string;
    operation_id: string;
    pending_kind?: PendingTurn['kind'] | null;
    next_step: { tool?: string; arguments?: Record<string, unknown>; instruction: string };
  };

  constructor(details: GmResolutionRejected['details']) {
    super(details.message);
    this.name = 'GmResolutionRejected';
    this.details = details;
  }
}

const AWAITING_PLAYER = 'The opening is saved and the player has not acted yet. Reply now with the saved narration and choices, then stop.';
const ATTACHED_OPENING = 'The opening is saved. If the player has not acted yet, reply now with the saved narration and choices, then stop. Only a message with the player\'s own action is played as a turn.';
const PARTIAL_SAVE = 'save lists only the fields this call changed, null for a removed one. Every other field of the last save you read still holds.';
const OPENING_FIELDS = ['type', 'narrative', 'choices'];

function awaitingPlayer(operationId: string, opening: 'opened' | 'attached' = 'opened'): GmResolutionRejected {
  return new GmResolutionRejected({
    code: 'GM_AWAIT_PLAYER',
    message: `${opening === 'opened' ? AWAITING_PLAYER : ATTACHED_OPENING} Nothing was rolled or committed.`,
    operation_id: operationId,
    next_step: {
      instruction: opening === 'opened'
        ? 'Do not call roll_check or anify_apply_gm_resolution again in this run; reply now. After the player\'s next message, call roll_check without an operation_id.'
        : 'Do not commit the opening again. A bare Anify-GM invocation is not a player action: reply now. If the message does contain the player\'s action, that action still needs its own check before a commit.',
    },
  });
}

function adventureSetupRequired(save: CanonicalSaveRecord, operationId: string, message?: string): GmResolutionRejected {
  return new GmResolutionRejected({
    code: 'GM_ADVENTURE_REQUIRED',
    message: message ?? `No active adventure exists. The initialized save's selected area is ${save.game.currentAreaId}; no opening or player action has been committed for a new adventure.`,
    operation_id: operationId,
    pending_kind: null,
    next_step: {
      tool: 'anify_start_adventure',
      arguments: save.game.adventure
        ? { operation_id: operationId, session_intent: 'resume' }
        : { operation_id: operationId, session_intent: 'new', area_id: save.game.currentAreaId },
      instruction: save.game.adventure
        ? promptRef('engine.protocol.001')
        : promptRef('engine.protocol.002'),
    },
  });
}

type RollCheckInput = {
  dc?: unknown;
  modifier?: unknown;
  advantage?: unknown;
  actor?: unknown;
  action?: unknown;
  ability?: unknown;
  stakes?: unknown;
  secret?: unknown;
};

type SaveInitializeInput = {
  name?: unknown;
  profession?: unknown;
  gender?: unknown;
  other?: unknown;
  world_id?: unknown;
  language?: unknown;
  force?: unknown;
};

type CharacterMemoryInput = {
  character?: unknown;
  memory?: unknown;
  source?: unknown;
  query?: unknown;
  limit?: unknown;
};

// 500 records of this length still fit in one 2 MB row.
const MAX_MEMORY_LENGTH = 1000;
const MAX_MEMORY_SOURCE_LENGTH = 100;

type CharacterMemoryRecord = {
  id: string;
  character: string;
  memory: string;
  source: string;
  created_at: string;
};

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};

export default worker;

/** Append CORS headers to browser-facing route responses. */
function withCors(response: Response, request: Request, env: Pick<Env, 'CORS_ORIGIN'>): Response {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(env, request.headers.get('origin'));
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** @internal Exported only to exercise the Worker boundary without a network listener. */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS' && isCorsPath(url.pathname)) {
    return empty(204, corsHeaders(env, request.headers.get('origin')));
  }

  if (request.method === 'GET' && url.pathname === '/health') {
    return json({
      status: 'ok',
      service: 'anify-engine-mcp',
      version: env.CF_VERSION_METADATA?.tag,
    });
  }

  if (request.method === 'GET' && url.pathname === '/api/v1/adventure-media') {
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return authRefused(error, env); }
    const sessionId = url.searchParams.get('adventure_session_id') ?? '';
    const limitText = url.searchParams.get('limit') ?? '40';
    const limit = Number(limitText);
    if (!sessionId || sessionId.length > 200 || !/^[1-9]\d{0,2}$/.test(limitText) || limit > 100
      || [...url.searchParams.keys()].some((key) => !['adventure_session_id', 'limit'].includes(key))
      || url.searchParams.getAll('adventure_session_id').length !== 1
      || url.searchParams.getAll('limit').length > 1)
      return withCors(json({ error: 'Invalid media history query.' }, 400), request, env);
    if (!env.ADVENTURE_MEDIA || !env.ANIFY_MEDIA_SIGNING_KEY || env.ANIFY_MEDIA_SIGNING_KEY.length < 32)
      return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    const jobs: MediaJob[] = await env.ADVENTURE_MEDIA.getByName(user.uid).recent(sessionId, limit);
    const tasks = await Promise.all(jobs.map(async (job) => ({
      ...await mediaResult(job, user.uid, env.ANIFY_MEDIA_ORIGIN ?? url.origin, env.ANIFY_MEDIA_SIGNING_KEY!),
      ...(job.illustration ? { illustration: job.illustration } : {}),
      adventure_session_id: job.adventure_session_id,
      created_at: job.created_at,
      updated_at: job.updated_at,
    })));
    return withCors(json({ tasks }, 200, { 'Cache-Control': 'private, no-store' }), request, env);
  }

  const mediaPath = /^\/api\/v1\/adventure-media\/([0-9a-f-]{36})(\/asset)?$/.exec(url.pathname);
  if (mediaPath && ['GET', 'HEAD'].includes(request.method)) {
    if (!env.ADVENTURE_MEDIA) return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    if (mediaPath[2]) {
      const uid = url.searchParams.get('uid');
      const secondsLeft = uid && uid.length <= 128 ? await verifyMediaAsset(uid, mediaPath[1], url, env.ANIFY_MEDIA_SIGNING_KEY ?? '') : 0;
      if (!uid || !secondsLeft) return new Response('Not found', { status: 404 });
      const job = await env.ADVENTURE_MEDIA.getByName(uid).get(mediaPath[1]);
      const [type, extension] = job?.kind === 'video' ? ['video/mp4', 'mp4'] : ['image/png', 'png'];
      if (!job || job.status !== 'completed' || job.asset_key !== `private-adventure-media/${job.task_id}.${extension}`) return new Response('Not found', { status: 404 });
      const file = await env.ANIFY_MEDIA_ASSETS?.head(job.asset_key);
      if (!file || file.httpMetadata?.contentType !== type) return new Response('Not found', { status: 404 });
      const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      // An If-Range condition that names another file asks for the whole one.
      const range = job.kind === 'video' && request.method === 'GET' && [null, file.httpEtag].includes(request.headers.get('if-range'))
        ? byteRange(request.headers.get('range'), file.size) : undefined;
      if (range === null) {
        headers.set('Content-Range', `bytes */${file.size}`);
        return new Response('Range not satisfiable', { status: 416, headers });
      }
      const object = request.method === 'HEAD' ? null : await env.ANIFY_MEDIA_ASSETS!.get(job.asset_key, { range });
      if (request.method === 'GET' && !object) return new Response('Not found', { status: 404 });
      headers.set('Cache-Control', `private, max-age=${secondsLeft}, immutable`);
      headers.set('Content-Type', type);
      headers.set('Content-Length', String(range?.length ?? file.size));
      if (job.kind === 'video') {
        headers.set('Accept-Ranges', 'bytes');
        // Chrome keeps parts of a file only when they carry a strong validator.
        headers.set('ETag', file.httpEtag);
      }
      if (range) headers.set('Content-Range', contentRange(range, file.size));
      // The signature is the authorization, so a page isolated by COEP may embed the verified file.
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      return withCors(new Response(object?.body ?? null, { status: range ? 206 : 200, headers }), request, env);
    }
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return authRefused(error, env); }
    try { return withCors(json(await adventureMediaStatus({ task_id: mediaPath[1] }, user.uid, env, url.origin), 200, { 'Cache-Control': 'private, no-store' }), request, env); }
    catch { return withCors(json({ error: 'Media task not found.' }, 404), request, env); }
  }

  const mediaCancelPath = /^\/api\/v1\/adventure-media\/([0-9a-f-]{36})\/cancel$/.exec(url.pathname);
  if (mediaCancelPath && request.method === 'POST') {
    if (!env.ADVENTURE_MEDIA || !env.ANIFY_MEDIA_SIGNING_KEY) {
      return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    }
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return authRefused(error, env); }
    const job = await env.ADVENTURE_MEDIA.getByName(user.uid).cancel(mediaCancelPath[1]);
    if (!job) return withCors(json({ error: 'Media task not found.' }, 404), request, env);
    return withCors(
      json(await mediaResult(job, user.uid, env.ANIFY_MEDIA_ORIGIN ?? url.origin, env.ANIFY_MEDIA_SIGNING_KEY), 200, { 'Cache-Control': 'private, no-store' }),
      request,
      env,
    );
  }

  // Serve canonical R2 object keys through the same-origin asset gateway.
  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/r2/')) {
    if (!env.GS_ASSETS) {
      console.error('[R2] GS_ASSETS not configured');
      return new Response('R2 not configured', { status: 500 });
    }
    let key: string;
    try {
      key = decodeURIComponent(url.pathname.slice('/r2/'.length));
    } catch {
      return new Response('Invalid asset path encoding', { status: 400 });
    }
    if (key.startsWith('private-adventure-media/')) return new Response('Not found', { status: 404 });
    try {
      // Byte ranges let browsers stream media; Safari only plays video from ranged responses.
      const object = await env.GS_ASSETS.get(key, { range: request.headers });
      if (!object) return new Response(`Not found: ${key}`, { status: 404 });
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('Cache-Control', 'public, max-age=31536000');
      // Studio reads Live2D files from another host. Nothing here is private or depends on the caller.
      headers.set('Access-Control-Allow-Origin', '*');
      headers.set('Accept-Ranges', 'bytes');
      // This is the origin of the website, so a file opened as a page must not run as one.
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Content-Security-Policy', 'sandbox');
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/octet-stream');
      }
      const body = object.body;
      if (!body) return new Response(`File body empty for: ${key}`, { status: 500 });
      const range = request.headers.has('range') ? object.range : undefined;
      if (range) headers.set('Content-Range', contentRange(range, object.size));
      return new Response(request.method === 'HEAD' ? null : body, { status: range ? 206 : 200, headers });
    } catch (e) {
      console.error('[R2] error:', e);
      return new Response(`R2 error: ${e}`, { status: 500 });
    }
  }

  if (url.pathname === '/api/v1/worlds' || url.pathname.startsWith('/api/v1/worlds/')) {
    return withCors(await handleWorldsRoute(request, env), request, env);
  }

  if (url.pathname === '/api/v1/rooms') {
    return withCors(await roomRoutes.fetch(request, env), request, env);
  }

  if (url.pathname.startsWith('/api/v1/admin/')) {
    url.pathname = url.pathname.slice('/api/v1/admin'.length);
    return withCors(await adminRoutes.fetch(new Request(url, request), env), request, env);
  }

  if (url.pathname.startsWith('/api/v1/player/')) {
    return withCors(await handlePlayerRoute(request, env), request, env);
  }

  if (isFirebaseFunctionsApiPath(url.pathname)) {
    return withCors(await proxyFirebaseFunctionsRequest(request, env.FIREBASE_PROJECT_ID), request, env);
  }

  if (url.pathname === MCP_PATH) {
    return handleMcp(request, env);
  }

  return withCors(json({ error: 'Not found.' }, 404), request, env);
}

/** The single byte range to serve: undefined when the header must be ignored, null when it cannot be satisfied. */
function byteRange(header: string | null, size: number): { offset: number; length: number } | null | undefined {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/i.exec(header ?? '') ?? [];
  if ((!first && !last) || (first && last && Number(last) < Number(first))) return undefined;
  const offset = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return offset < size ? { offset, length: end - offset + 1 } : null;
}

// R2 resolves served ranges to offset and length and still reports an undefined suffix key.
function contentRange(range: R2Range, size: number): string {
  const { offset, length, suffix } = range as { offset?: number; length?: number; suffix?: number };
  const start = suffix === undefined ? offset ?? 0 : size - suffix;
  const end = suffix === undefined && length !== undefined ? start + length - 1 : size - 1;
  return `bytes ${start}-${end}/${size}`;
}

async function handleWorldsRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  url.pathname = url.pathname.slice('/api/v1/worlds'.length) || '/';
  return await worldsRoutes.fetch(new Request(url, request), env);
}

async function handlePlayerRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  url.pathname = url.pathname.slice('/api/v1/player'.length) || '/';
  return await playerRoutes.fetch(new Request(url, request), env);
}

async function handleMcp(request: Request, env: Env): Promise<Response> {
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) {
    return unauthorized('Missing or invalid access token', env);
  }

  let user: AuthPayload;
  try {
    user = await resolveAuthPayloadFromToken(token, env);
  } catch (error) {
    return authRefused(error, env);
  }

  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405, corsHeaders(env, request.headers.get('origin')));
  }

  const message = await readOptionalJson<JsonRpcRequest>(request);
  if (!message || typeof message !== 'object') {
    return json(jsonRpcError(null, -32600, 'message must be an object'), 200, corsHeaders(env, request.headers.get('origin')));
  }

  let prompts: PromptBundle | undefined;
  try {
    if (message.method === 'tools/list' || message.method === 'tools/call') prompts = await loadPrompts(env);
    const result = await handleJsonRpc(
      message,
      user,
      env,
      request.headers.get('x-anify-operation-id')?.trim() || null,
      new URL(request.url).origin,
      request.headers.get('x-anify-gm-thread-id'),
      request.headers.get('x-anify-debug') === '1',
      prompts,
    );
    return result ? json(result, 200, corsHeaders(env, request.headers.get('origin'))) : empty(202, corsHeaders(env, request.headers.get('origin')));
  } catch (error) {
    reportMcpFailure(
      message,
      request.headers.get('x-anify-operation-id')?.trim() || null,
      error,
    );
    if (error instanceof GmResolutionRejected) {
      return json(jsonRpcResult(message.id ?? null, {
        ...toolResponse(resolvePromptReferences({
          committed: false,
          error: {
            ...error.details,
            retry_instruction: promptRef('engine.protocol.003'),
          },
        }, prompts!)),
        isError: true,
      }), 200, corsHeaders(env, request.headers.get('origin')));
    }
    return json(
      jsonRpcError(message.id ?? null, -32603, error instanceof Error ? error.message : String(error)),
      200,
      corsHeaders(env, request.headers.get('origin')),
    );
  }
}

function reportMcpFailure(
  message: JsonRpcRequest,
  operationId: string | null,
  error: unknown,
): void {
  const params = objectParam(message.params);
  const tool = typeof params.name === 'string' && params.name.trim() ? params.name.trim() : null;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMessage = rawMessage
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/gu, '[REDACTED_KEY]')
    .replace(/\bBearer\s+\S+/giu, 'Bearer [REDACTED]')
    .replace(/\b(api[_-]?key|token|secret)\s*[=:]\s*\S+/giu, '$1=[REDACTED]')
    .slice(0, 512);
  console.error(JSON.stringify({
    code: 'ANIFY_MCP_CALL_FAILED',
    method: typeof message.method === 'string' ? message.method : null,
    tool,
    operationId,
    errorName: error instanceof Error ? error.name : 'Error',
    message: safeMessage,
  }));
}

async function handleJsonRpc(
  message: JsonRpcRequest,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  origin: string,
  gmThreadHeader: string | null,
  debug: boolean,
  prompts?: PromptBundle,
): Promise<Record<string, unknown> | null> {
  const requestId = message.id ?? null;
  const method = typeof message.method === 'string' ? message.method : '';

  if (method === 'notifications/initialized') {
    return null;
  }
  if (method === 'initialize') {
    return jsonRpcResult(requestId, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: {
        name: 'anify',
        version: '1.0.0',
      },
    });
  }
  if (method === 'ping') {
    return jsonRpcResult(requestId, {});
  }
  if (method === 'tools/list') {
    return jsonRpcResult(requestId, resolvePromptReferences(listTools(env.HOME_WORLD_ID), prompts!));
  }
  if (method === 'tools/call') {
    const params = objectParam(message.params);
    const name = typeof params.name === 'string' ? params.name : '';
    const args = objectParam(params.arguments);
    const bindings = gmThreadHeader?.trim() ? [`thread:${gmThreadHeader.trim()}`] : [];
    const logicalTrustedOperationId = OPERATION_TOOL_NAMES.has(name)
      ? await resolveTrustedOperationId(user, env, trustedOperationId)
      : trustedOperationId;
    let result: ToolResult | null = null;
    if (name === 'anify_prompt_get') {
      const ids = Array.isArray(args.ids) ? args.ids : [];
      const unknown = ids.filter(id => !prompts!.documents.some(d => d.id === id && d.filePath));
      if (!ids.length || unknown.length) throw new Error(`Unknown prompt ID ${unknown.map(id => JSON.stringify(id)).join(', ') || '(none given)'}.`);
      result = { documents: prompts!.documents.filter(d => ids.includes(d.id)) };
    } else if (name === 'anify_auth_status') {
      result = authStatus(user, env);
    } else if (name === 'anify_begin_operation') {
      result = await beginOperation(user, env, trustedOperationId, bindings);
    } else if (name === 'anify_pending_turn_get') {
      result = await getPendingTurn(user, env, bindings);
    } else if (name === 'anify_start_adventure') {
      result = await startAdventure(args, user, env, logicalTrustedOperationId, gmThreadHeader);
    } else if (name === 'anify_get_context') {
      result = await getContext(args, (await readUserState(env.USER_STATE, user.uid, bindings)).save, env);
    } else if (name === 'anify_generate_adventure_image' || name === 'anify_generate_adventure_video') {
      result = await generateAdventureMedia(name.endsWith('_image') ? 'image' : 'video', args, user.uid, env, origin, logicalTrustedOperationId, bindings, debug);
    } else if (name === 'anify_adventure_media_status') {
      result = await adventureMediaStatus(args, user.uid, env, origin);
    } else if (name === 'roll_check') {
      result = await rollCheck(args, user, env, trustedOperationId, gmThreadHeader);
    } else if (name === 'anify_apply_gm_resolution') {
      result = await applyGmResolution(args, user, env, logicalTrustedOperationId, bindings);
    } else if (name === 'anify_game_action') {
      result = await gameAction(args, user, env, logicalTrustedOperationId, bindings);
    } else if (name === 'anify_save_initialize') {
      result = await initializeSave(args, user, env, logicalTrustedOperationId, bindings);
    } else if (name === 'anify_save_get') {
      result = await getSave(user, env, bindings);
    } else if (name === 'anify_memory_remember') {
      result = await rememberCharacterMemory(args, user, env, logicalTrustedOperationId, bindings);
    } else if (name === 'anify_memory_search') {
      result = await searchCharacterMemory(args, user, env, bindings);
    }
    if (result === null) {
      return jsonRpcError(requestId, -32602, `unknown tool: ${name}`);
    }
    return jsonRpcResult(requestId, toolResponse(resolvePromptReferences(result, prompts!)));
  }
  if (method === 'shutdown') {
    return jsonRpcResult(requestId, {});
  }

  return jsonRpcError(requestId, -32601, `method not found: ${method}`);
}

// Codex runs a tool without asking the player only when these hints allow it.
/** The handler writes nothing at all, not even a receipt. */
const READ_ONLY = { readOnlyHint: true };
/** The handler records something for the player's own turn, but changes and removes nothing they have. */
const ONLY_ADDS = { destructiveHint: false, openWorldHint: false };

function listTools(homeWorldId: string): ToolResult {
  return {
    tools: [
      { name: 'anify_prompt_get', description: promptRef('engine.prompts.tool'), inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50 } }, required: ['ids'], additionalProperties: false }, annotations: READ_ONLY },
      {
        name: 'anify_auth_status',
        description: promptRef('engine.protocol.004'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_begin_operation',
        description: promptRef('engine.protocol.005'),
        inputSchema: emptySchema(),
        annotations: ONLY_ADDS,
      },
      {
        name: 'anify_pending_turn_get',
        description: promptRef('engine.protocol.006'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_save_initialize',
        description: promptRef('engine.protocol.007'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            name: { type: 'string' },
            profession: { type: 'string' },
            gender: { type: 'string' },
            other: { type: 'string' },
            world_id: { const: homeWorldId, type: 'string' },
            language: { enum: ['zh', 'en'], type: 'string' },
            force: { type: 'boolean' },
          },
          required: ['operation_id', 'name', 'profession', 'gender'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_save_get',
        description: promptRef('engine.protocol.008'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_start_adventure',
        description: promptRef('engine.protocol.009'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            session_intent: { enum: ['new', 'resume'], type: 'string' },
            area_id: { type: 'string' },
            gm_thread_id: { type: 'string' },
          },
          required: ['operation_id', 'session_intent'],
          oneOf: [
            {
              properties: { session_intent: { const: 'new' } },
              required: ['area_id'],
            },
            {
              properties: { session_intent: { const: 'resume' } },
              not: {
                anyOf: [
                  { required: ['area_id'] },
                  { required: ['gm_thread_id'] },
                ],
              },
            },
          ],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_get_context',
        description: promptRef('engine.protocol.010'),
        inputSchema: {
          type: 'object',
          properties: {
            world_id: { type: 'string' },
            area_id: { type: 'string' },
            language: { enum: ['zh', 'en'], type: 'string' },
            catalog_query: { type: 'string', minLength: 1, maxLength: 120 },
            campaign_id: { type: 'string', minLength: 1 },
          },
          additionalProperties: false,
        },
        annotations: READ_ONLY,
      },
      ...adventureMediaTools,
      {
        name: 'roll_check',
        description: promptRef('engine.protocol.011'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string', description: promptRef('engine.protocol.012') },
            adventure_session_id: { type: 'string', minLength: 1 },
            revision: { type: 'integer', minimum: 0 },
            action: { type: 'string' },
            actor: { type: 'string' },
            ability: { type: 'string' },
            advantage: { enum: ['normal', 'advantage', 'disadvantage'], type: 'string' },
            dc: { maximum: 40, minimum: 1, type: 'integer' },
            modifier: { maximum: 20, minimum: -20, type: 'integer' },
            secret: { type: 'boolean' },
            stakes: { type: 'string' },
          },
          required: ['adventure_session_id', 'revision', 'dc', 'action', 'ability', 'stakes'],
          additionalProperties: false,
        },
        annotations: ONLY_ADDS,
      },
      {
        name: 'anify_apply_gm_resolution',
        description:
          promptRef('engine.protocol.013'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            resolution: {
              type: 'object',
              description: promptRef('engine.protocol.014'),
              properties: {
                type: { const: 'adventure', type: 'string' },
                narrative: { type: 'string' },
                choices: { type: 'array', items: { type: 'string' } },
                flags: {
                  type: 'array',
                  items: { type: 'string', minLength: 1 },
                  uniqueItems: true,
                },
                items: {
                  description:
                    promptRef('engine.protocol.015'),
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      itemId: { type: 'string', minLength: 1 },
                      quantity: { type: 'integer', minimum: 1 },
                      name: { type: 'string', minLength: 1 },
                      description: { type: 'string', minLength: 1 },
                      icon: { type: 'string', minLength: 1 },
                    },
                    required: ['itemId', 'quantity'],
                    additionalProperties: false,
                  },
                },
                questOffers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', pattern: QUEST_ID_PATTERN.source },
                      name: { type: 'string', minLength: 1 },
                      description: { type: 'string', minLength: 1 },
                      category: { type: 'string', enum: ['main', 'side'] },
                      giver: { type: 'string', minLength: 1 },
                      location: { type: 'string', minLength: 1 },
                      campaignId: { type: 'string', minLength: 1 },
                      objectives: {
                        type: 'array',
                        items: {
                          oneOf: [
                            { type: 'string', minLength: 1 },
                            {
                              type: 'object',
                              properties: {
                                id: { type: 'string', minLength: 1 },
                                description: { type: 'string', minLength: 1 },
                              },
                              required: ['id', 'description'],
                              additionalProperties: false,
                            },
                          ],
                        },
                      },
                      rewards: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            type: {
                              type: 'string',
                              enum: ['exp', 'gold', 'item', 'equipment', 'skill'],
                            },
                            id: { type: 'string', minLength: 1 },
                            amount: { type: 'integer', minimum: 1 },
                          },
                          required: ['type', 'amount'],
                          additionalProperties: false,
                        },
                      },
                      completionConditions: {
                        type: 'array',
                        minItems: 1,
                        items: {
                          type: 'object',
                          properties: {
                            type: {
                              type: 'string',
                              enum: [
                                'item_acquired',
                                'stat_condition',
                                'adventure_completed',
                                'enemy_defeated',
                                'flag_set',
                              ],
                            },
                            target: { type: 'string', minLength: 1 },
                            operator: { type: 'string', enum: ['>=', '<=', '==', '>'] },
                            value: { type: 'number' },
                            count: { type: 'integer', minimum: 1 },
                          },
                          required: ['type', 'target'],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ['id', 'name', 'description', 'completionConditions'],
                    additionalProperties: false,
                  },
                },
                relationChanges: { type: 'array', items: { type: 'object' } },
                battle: {
                  type: 'object',
                  properties: {
                    enemyId: { type: 'string', minLength: 1 },
                  },
                  required: ['enemyId'],
                  additionalProperties: false,
                },
                adventureEnd: {
                  type: 'object',
                  properties: {
                    reason: {
                      type: 'string',
                      enum: ['completed', 'death'],
                    },
                    destinationAreaId: { type: 'string', minLength: 1 },
                    flagsSet: {
                      type: 'array',
                      items: { type: 'string', minLength: 1 },
                      uniqueItems: true,
                    },
                  },
                  required: ['reason'],
                  additionalProperties: false,
                },
                gold: { type: 'integer', minimum: 1, maximum: 999999 },
              },
              required: ['type', 'narrative', 'choices'],
              additionalProperties: false,
            },
          },
          required: ['operation_id', 'resolution'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_game_action',
        description: promptRef('engine.protocol.016'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            command: { type: 'string' },
          },
          required: ['operation_id', 'command'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_memory_remember',
        description: promptRef('engine.protocol.017'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            character: { type: 'string' },
            memory: { maxLength: MAX_MEMORY_LENGTH, type: 'string' },
            source: { maxLength: MAX_MEMORY_SOURCE_LENGTH, type: 'string' },
          },
          required: ['operation_id', 'character', 'memory'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_memory_search',
        description: promptRef('engine.protocol.018'),
        inputSchema: {
          type: 'object',
          properties: {
            character: { type: 'string' },
            query: { type: 'string' },
            limit: { minimum: 1, maximum: 20, type: 'integer' },
          },
          required: ['character'],
          additionalProperties: false,
        },
        annotations: READ_ONLY,
      },
    ],
  };
}

function authStatus(user: AuthPayload, env: Env): ToolResult {
  return {
    authenticated: true,
    project_id: env.FIREBASE_PROJECT_ID,
    uid: user.uid,
    emailVerified: user.emailVerified,
    authMode: 'firebase_bearer',
    message: 'Anify Firebase bearer session is active.',
  };
}

async function startAdventure(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  gmThreadHeader: string | null,
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const shellGmThreadId = gmThreadHeader?.trim() ?? null;
  if (shellGmThreadId !== null && !GM_THREAD_ID_PATTERN.test(shellGmThreadId)) {
    throw new Error('Invalid Shell GM thread id.');
  }
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'start-adventure',
    bindings: shellGmThreadId ? [`thread:${shellGmThreadId}`] : [],
    arguments: { ...args, ...(shellGmThreadId ? { shell_gm_thread_id: shellGmThreadId } : {}) },
    execute: async (state) => {
      const supportedFields = new Set(['operation_id', 'session_intent', 'area_id', 'gm_thread_id']);
      const unsupportedFields = Object.keys(args).filter((field) => !supportedFields.has(field));
      if (unsupportedFields.length > 0) {
        throw new Error(`anify_start_adventure contains unsupported fields: ${unsupportedFields.join(', ')}.`);
      }
      const save = state.save;
      if (!save) {
        throw new Error('Canonical save is not initialized. Run anify_save_initialize first.');
      }
      // A companion adventure only accepts the thread Engine reserved for it, so a late run from another save cannot claim it.
      if (save.game.companion && shellGmThreadId && !save.game.adventure?.gmThreadId && shellGmThreadId !== save.game.pendingGmThreadId) {
        throw new Error('Shell GM thread is not the one reserved for this companion adventure. Start the run with save.game.pendingGmThreadId.');
      }
      const intent = stringArg(args.session_intent, '');
      if (intent === 'resume') {
        if (!save.game.adventure) throw adventureSetupRequired(save, operationId);
        const forbiddenResumeFields = ['area_id', 'gm_thread_id'];
        if (forbiddenResumeFields.some((field) => args[field] !== undefined)) {
          throw new Error('Resume must not override the active adventure fields.');
        }
        // The run that attaches the prologue usually only presents its opening, but it carries the player's action if that run failed.
        const presentsOpening = save.game.adventure.prologueStep !== null && shellGmThreadId !== null
          && !save.game.adventure.gmThreadId && !state.pending;
        if (shellGmThreadId) {
          if (save.game.adventure.gmThreadId && save.game.adventure.gmThreadId !== shellGmThreadId) {
            throw new Error('Shell GM thread does not match the active adventure.');
          }
          if (!save.game.adventure.gmThreadId) {
            save.game.adventure.gmThreadId = shellGmThreadId;
            delete save.game.pendingGmThreadId;
            save.updated_at = new Date().toISOString();
          }
        }
        const { adventure, resumeCheckpoint } = save.game;
        const prologue = await loadPrologue(save, env);
        return {
          resumed: true,
          ...(presentsOpening ? { awaiting_player: ATTACHED_OPENING } : {}),
          ...(prologue ? { prologueGuide: prologue.prologueGuide } : {}),
          save_note: PARTIAL_SAVE,
          save: { game: { resumeCheckpoint, adventure } },
        };
      }
      if (intent !== 'new') throw new Error('session_intent must be new or resume.');

      const worldId = save.game.worldId;
      const language = save.game.language;
      const areaId = typeof args.area_id === 'string' ? args.area_id.trim() : '';
      if (!areaId) throw adventureSetupRequired(save, operationId);
      const requestedGmThreadId = typeof args.gm_thread_id === 'string' && args.gm_thread_id.trim()
        ? args.gm_thread_id.trim()
        : null;
      if (shellGmThreadId && requestedGmThreadId && shellGmThreadId !== requestedGmThreadId) {
        throw new Error('gm_thread_id does not match the Shell GM thread.');
      }
      const before = structuredClone(save.game);
      const enterResult = await startCanonicalAdventure({
        provider: new KvDataProvider(env.WORLD_DATA),
        record: save,
        areaId,
        gmThreadId: shellGmThreadId ?? requestedGmThreadId,
      });
      if (!enterResult.success) {
        throw adventureSetupRequired(save, operationId, `${enterResult.message} Follow next_step using canonical identifiers, not display names.`);
      }

      const context = await getContext({ world_id: worldId, area_id: areaId, language }, save, env);
      const now = new Date().toISOString();
      save.updated_at = now;
      state.save = save;
      const opened = save.game.adventure?.phase === 'active';
      const party = partyContext(save);
      const prologue = await loadPrologue(save, env);
      return {
        started: true,
        operation_id: operationId,
        ...(opened ? { awaiting_player: AWAITING_PLAYER } : {}),
        ...(party ? { party } : {}),
        ...(prologue ? { prologueGuide: prologue.prologueGuide } : {}),
        save_note: PARTIAL_SAVE,
        // Only Engine knows the opening it committed itself; the GM writes every other turn.
        save: { game: changedFields(before, save.game), ...(opened ? { turn_log: save.turn_log.slice(-1) } : {}) },
        context,
      };
    },
  });
}

/**
 * The step that the current player turn plays with the guide of its prologue, or null in any other adventure.
 * The guide is long, so a run gets it only where a conversation can begin: on a start, a resume or a turn that another run left unfinished.
 */
async function loadPrologue(save: CanonicalSaveRecord | null, env: Env): Promise<{ prologueStep: PrologueStep; prologueGuide: string } | null> {
  if (typeof save?.game.adventure?.prologueStep !== 'number') return null;
  const prologue = runningPrologue(await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language), save.game.adventure);
  return prologue && { prologueStep: currentPrologueStep(prologue, save.game), prologueGuide: prologue.guide };
}

async function getContext(args: Record<string, unknown>, save: CanonicalSaveRecord | null, env: Env): Promise<ToolResult> {
  const provider = new KvDataProvider(env.WORLD_DATA);
  const worldId = stringArg(args.world_id, save?.game.worldId ?? env.HOME_WORLD_ID);
  // The progress of the player says nothing about another world.
  const game = save?.game.worldId === worldId ? save.game : null;
  const language = languageArg(args.language ?? game?.language);
  const world = await provider.loadWorld(worldId, language);
  const campaignId = stringArg(args.campaign_id, '');
  if (campaignId) return { world_id: worldId, language, campaign: findCampaign(world, game, campaignId) };
  const areaId = stringArg(args.area_id, game?.currentAreaId ?? resolveWorldDefaultAreaId(world));
  const area = world.areas.find((entry) => entry.id === areaId) ?? null;
  const catalogQuery = stringArg(args.catalog_query, '').trim();

  return {
    world_id: worldId,
    language,
    world: projectWorld(world),
    active_area: area ? { ...projectArea(area), encounterEnemyIds: area.encounterEnemyIds ?? [] } : null,
    connected_areas: area ? projectConnectedAreas(world, area.connectedAreas ?? []) : [],
    characters: hereFirst(world.characters, area).slice(0, 12).map(projectCharacter),
    characters_note: CHARACTERS_NOTE,
    quests: hereFirst(world.quests, area).slice(0, 12).map(projectQuest),
    ...storyContext(world, area, game),
    catalog_matches: catalogQuery ? searchCatalog(world, catalogQuery) : [],
  };
}

async function initializeSave(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const input = args as SaveInitializeInput;
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'save-initialize',
    arguments: args,
    bindings,
    execute: async (state) => {
      if (state.active) throw new Error('A companion adventure is active; its save cannot be initialized. Leave the adventure first.');
      // force authorizes replacing reality's progress, never moving reality to another world.
      if (input.world_id !== undefined && input.world_id !== env.HOME_WORLD_ID) {
        throw new Error(`Reality exists only in ${env.HOME_WORLD_ID}. Other worlds are entered with a companion from the game client.`);
      }
      const existing = state.save;
      if (existing && input.force !== true) {
        throw new Error('Canonical save already exists. Pass force=true only after explicit user confirmation.');
      }
      const provider = new KvDataProvider(env.WORLD_DATA);
      if (!await provider.findEnterableWorld(env.HOME_WORLD_ID)) throw new Error(`World is not available: ${env.HOME_WORLD_ID}`);
      const record = await initializeCanonicalGame({
        provider,
        uid: user.uid,
        worldId: env.HOME_WORLD_ID,
        language: languageArg(input.language),
        profile: {
          name: requiredString(input.name, 'name'),
          profession: requiredString(input.profession, 'profession'),
          gender: requiredString(input.gender, 'gender'),
          other: stringArg(input.other, 'None provided.'),
        },
      });
      state.save = record;
      state.pending = null;
      state.clearMediaBookmarks();
      return { initialized: true, save: record };
    },
  });
}

async function getSave(user: AuthPayload, env: Env, bindings: string[]): Promise<ToolResult> {
  const save = (await readUserState(env.USER_STATE, user.uid, bindings)).save;
  return save ? { initialized: true, save } : { initialized: false, save: null };
}

async function beginOperation(
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = beginOperationId(trustedOperationId);
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'begin-operation',
    arguments: {},
    bindings,
    execute: async (state) => ({
      operation_id: state.pending?.operation_id ?? operationId,
      initialized: state.save !== null,
      ...await projectPendingTurn(state, env),
      save: state.save,
    }),
  });
}

async function resolveTrustedOperationId(
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
): Promise<string | null> {
  if (trustedOperationId === null) return null;
  return withUserStateStub(env.USER_STATE, user.uid, async (stub) => {
    for (const stage of ['roll-check', 'begin-operation']) {
      const receiptJson = await stub.getReceiptJson(trustedOperationId, stage);
      if (receiptJson === null) continue;
      const receipt = JSON.parse(receiptJson) as { result_json: string };
      const result = JSON.parse(receipt.result_json) as { operation_id?: unknown };
      if (typeof result.operation_id === 'string') return result.operation_id;
    }
    return trustedOperationId;
  });
}

async function getPendingTurn(user: AuthPayload, env: Env, bindings: string[]): Promise<ToolResult> {
  return projectPendingTurn(await readUserState(env.USER_STATE, user.uid, bindings), env);
}

async function projectPendingTurn({ pending, save }: { pending: PendingTurn | null; save: CanonicalSaveRecord | null }, env: Env): Promise<ToolResult> {
  if (pending === null) return { pending: false, turn: null };
  return {
    pending: true,
    turn: {
      kind: pending.kind,
      operation_id: pending.operation_id,
      action: pending.action,
      check_result: pending.check_result,
      action_kind: pending.turn_context.action_kind,
      outcome: pending.turn_context.outcome,
      ruleAdvice: buildRuleAdvice(pending.turn_context.action_kind, pending.turn_context.outcome),
      ...await loadPrologue(save, env),
    },
  };
}

async function applyGmResolution(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = await requireCurrentOrPendingOperationId(
    args,
    trustedOperationId,
    user,
    env,
    'resolution',
    bindings,
  );
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'apply-gm-resolution',
    arguments: args,
    bindings,
    onReused: (first: ToolResult) => {
      if (!first.awaiting_player) return undefined;
      // A reworded opening is still the same opening; anything more is a turn the player never took.
      if (Object.keys(objectParam(args.resolution)).every((key) => OPENING_FIELDS.includes(key))) return first;
      throw awaitingPlayer(operationId);
    },
    execute: async (state) => {
      const supportedFields = new Set(['operation_id', 'resolution']);
      const unsupportedFields = Object.keys(args).filter((field) => !supportedFields.has(field));
      if (unsupportedFields.length > 0) {
        throw new Error(`anify_apply_gm_resolution contains unsupported fields: ${unsupportedFields.join(', ')}.`);
      }
      const save = state.save;
      if (!save) throw new Error('Canonical save is not initialized. Run anify_save_initialize first.');
      if (!save.game.adventure) throw adventureSetupRequired(save, operationId);
      if (!args.resolution || typeof args.resolution !== 'object' || Array.isArray(args.resolution)) {
        throw new Error('resolution must be a JSON object. Pass {"type":"adventure","narrative":"...","choices":["...","...","..."]} directly as resolution.');
      }
      const resolutionInput = objectParam(args.resolution);
      if (resolutionInput.type !== 'adventure') {
        throw new Error('Only canonical adventure resolutions are accepted from the GM.');
      }
      const engineOwnedFields = ['revision', 'ruleDelta'].filter((field) => Object.hasOwn(resolutionInput, field));
      if (engineOwnedFields.length > 0) {
        throw new Error(`resolution contains Engine-owned fields: ${engineOwnedFields.join(', ')}.`);
      }
      const openingPending = save.game.adventure.phase === 'opening';
      const revision = save.game.resumeCheckpoint.revision;
      const turnAreaId = save.game.adventure.areaId;
      const narrative = requiredString(resolutionInput.narrative, 'resolution.narrative');
      const prologueStep = (await loadPrologue(save, env))?.prologueStep;
      const stepEndsTurn = Boolean(prologueStep?.effects.battle || prologueStep?.effects.end);
      // Such a step leaves nothing to choose, whatever the GM wrote.
      const choices = stepEndsTurn ? [] : Array.isArray(resolutionInput.choices)
        ? resolutionInput.choices.map(String).map((value) => value.trim()).filter(Boolean)
        : [];
      const storyFlags = optionalStringArray(resolutionInput.flags, 'resolution.flags');
      const items = optionalItemGrants(resolutionInput.items, 'resolution.items');
      const questOffers = optionalQuestOffers(resolutionInput.questOffers, 'resolution.questOffers');
      const gold = resolutionInput.gold === undefined
        ? undefined
        : integerArg(resolutionInput.gold, 'resolution.gold');
      const battle = objectParam(resolutionInput.battle);
      const adventureEnd = objectParam(resolutionInput.adventureEnd);
      const pending = state.pending;
      if (openingPending && (choices.length !== 3 || Object.keys(resolutionInput).some((key) => !OPENING_FIELDS.includes(key)))) {
        throw new GmResolutionRejected({
          code: 'GM_OPENING_REQUIRED',
          message: 'This is the opening, not a completed player action. Establish the scene and exactly three choices; do not end the adventure, start combat, or grant effects during the opening.',
          operation_id: operationId,
          pending_kind: pending?.kind ?? null,
          next_step: {
            tool: 'anify_apply_gm_resolution',
            arguments: { operation_id: operationId, resolution: { type: 'adventure', narrative } },
            instruction: promptRef('engine.protocol.019'),
          },
        });
      }
      const startsBattle = Object.keys(battle).length > 0;
      const endsAdventure = Object.keys(adventureEnd).length > 0;
      if (
        pending?.kind === 'resolution'
        && pending.turn_context.action_kind === 'combat'
        && !startsBattle
        // Without any enemy no battle can start, so the story must be able to end the turn.
        && (await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language)).enemies?.length
      ) {
        throw new Error('Combat resolutions must start an Engine battle. Provide resolution.battle and no choices.');
      }
      if (prologueStep && pending?.operation_id === operationId && (items?.length || gold !== undefined || questOffers?.length || startsBattle || endsAdventure)) {
        throw new GmResolutionRejected({
          code: 'GM_PROLOGUE_EFFECTS',
          message: `This is step ${prologueStep.step} of ${prologueStep.of} of the prologue, and Engine itself carries out its effects: ${JSON.stringify(prologueStep.effects)}. The GM cannot add items, gold, questOffers, battle or adventureEnd.`,
          operation_id: operationId,
          pending_kind: pending.kind,
          next_step: {
            tool: 'anify_apply_gm_resolution',
            arguments: { operation_id: operationId, resolution: { type: 'adventure', narrative, choices } },
            instruction: promptRef('engine.protocol.028'),
          },
        });
      }
      const endsTurn = startsBattle || endsAdventure || stepEndsTurn;
      if ((!endsTurn && choices.length !== 3) || (endsTurn && choices.length !== 0)) {
        throw new Error('Adventure resolution choices must contain exactly three entries, or zero for battle/end.');
      }

      let turnEntryInput: Record<string, unknown>;
      let engineRuleDelta: unknown;
      if (openingPending) {
        turnEntryInput = openingTurnEntry(save, narrative, choices);
      } else {
        if (!pending) {
          const opening = await state.opening();
          if (opening) throw awaitingPlayer(operationId, opening);
          throw new GmResolutionRejected({
            code: 'GM_CHECK_REQUIRED',
            message: 'The opening is already committed and the adventure is active. This player action has no Engine check or resolution, so its narration cannot be committed.',
            operation_id: operationId,
            pending_kind: null,
            next_step: {
              tool: 'roll_check',
              arguments: { operation_id: operationId, adventure_session_id: save.game.adventure.sessionId, revision },
              instruction: promptRef('engine.protocol.020'),
            },
          });
        }
        if (pending.operation_id !== operationId) {
          throw new GmResolutionRejected({
            code: 'GM_OPERATION_MISMATCH',
            message: 'A different operation has an unfinished Engine turn. This commit cannot consume that turn.',
            operation_id: operationId,
            pending_kind: pending.kind,
            next_step: {
              tool: 'anify_pending_turn_get',
              arguments: {},
              instruction: promptRef('engine.protocol.021'),
            },
          });
        }
        if (prologueStep?.effects.picture
          && !await env.ADVENTURE_MEDIA?.getByName(user.uid).illustration(save.game.adventure.sessionId, operationId)) {
          throw new Error('This step of the prologue needs its illustration first: call anify_generate_adventure_image with this operation_id, then commit again.');
        }
        engineRuleDelta = pending.resolution.ruleDelta;
        turnEntryInput = normalTurnEntry(save, pending.turn_context, narrative, choices);
      }

      const turnEntry = stampTurnEntry(turnEntryInput);
      const entryErrors = turnEntryErrors(turnEntry);
      if (entryErrors.length) throw new Error(`Engine produced an invalid turn entry: ${entryErrors.join('; ')}`);

      let normalizedAdventureEnd: AdventureResolution['adventureEnd'];
      if (endsAdventure) {
        const reason = requiredString(adventureEnd.reason, 'resolution.adventureEnd.reason');
        if (reason !== 'completed' && reason !== 'death') {
          throw new Error('resolution.adventureEnd.reason must be completed or death.');
        }
        normalizedAdventureEnd = {
          reason,
          destinationAreaId: typeof adventureEnd.destinationAreaId === 'string'
            ? adventureEnd.destinationAreaId.trim() || undefined
            : undefined,
          flagsSet: optionalStringArray(adventureEnd.flagsSet, 'resolution.adventureEnd.flagsSet'),
        };
      }

      const authoredFlags = [...storyFlags ?? [], ...normalizedAdventureEnd?.flagsSet ?? []];
      if (authoredFlags.length) {
        refuseOtherTasks(await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language), save.game, authoredFlags);
      }

      const resolution = {
        ...resolutionInput,
        type: 'adventure',
        ruleDelta: engineRuleDelta,
        narrative,
        choices,
        flags: [...prologueStep?.effects.flags ?? [], ...storyFlags ?? []],
        items,
        questOffers,
        gold,
        battle: startsBattle
          ? { enemyId: requiredString(battle.enemyId, 'resolution.battle.enemyId') }
          : undefined,
        adventureEnd: normalizedAdventureEnd,
        ...(prologueStep ? prologueResolution(prologueStep.effects) : {}),
      } as AdventureResolution;
      const seenRevision = pending ? pending.check_result.revision : await revisionAtStart(user, env, operationId);
      const before = structuredClone(save.game);
      const result = await applyCanonicalGmResolution({
        worldData: env.WORLD_DATA,
        record: save,
        resolution,
      });
      if (!result.success) throw new Error(result.message);

      save.turn_log = [...save.turn_log, turnEntry].slice(-200);
      save.updated_at = new Date().toISOString();
      state.save = save;
      state.pending = null;
      // The GM wrote this narration itself.
      before.narrative.adventureProgress[turnAreaId]!.lastNarrative = narrative;
      return {
        committed: true,
        operation_id: operationId,
        ...(openingPending ? { awaiting_player: AWAITING_PLAYER } : {}),
        next_turn: save.game.adventure ? {
          adventure_session_id: save.game.adventure.sessionId,
          revision: save.game.resumeCheckpoint.revision,
        } : null,
        // A player command since the start or the check changed fields the GM has not read yet.
        ...(seenRevision === revision
          ? { save_note: PARTIAL_SAVE, save: { game: changedFields(before, save.game) } }
          : { save }),
      };
    },
  });
}

/** The save revision this operation read when it started or resumed the adventure. */
async function revisionAtStart(user: AuthPayload, env: Env, operationId: string): Promise<number | undefined> {
  const receiptJson = await withUserStateStub(env.USER_STATE, user.uid, (stub) => stub.getReceiptJson(operationId, 'start-adventure'));
  if (receiptJson === null) return undefined;
  const { result_json } = JSON.parse(receiptJson) as { result_json: string };
  return (JSON.parse(result_json) as { save: CanonicalSaveRecord }).save.game.resumeCheckpoint.revision;
}

async function gameAction(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const command = requiredString(args.command, 'command');
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'game-action',
    arguments: args,
    bindings,
    execute: async (state) => {
      const save = state.save;
      if (!save) throw new Error('Canonical save is not initialized.');
      const before = structuredClone(save.game);
      const result = await dispatchCanonicalGameAction({
        worldData: env.WORLD_DATA,
        record: save,
        command,
      });
      if (!result.success) throw new Error(result.message);
      state.save = save;
      return { operation_id: operationId, result, save_note: PARTIAL_SAVE, save: { game: changedFields(before, save.game) } };
    },
  });
}

async function rememberCharacterMemory(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const input = args as CharacterMemoryInput;
  const character = requiredSafeName(input.character, 'character');
  const memory = requiredString(input.memory, 'memory');
  const source = stringArg(input.source, 'codex');
  if (memory.length > MAX_MEMORY_LENGTH || source.length > MAX_MEMORY_SOURCE_LENGTH) {
    throw new Error(`Not stored: memory holds at most ${MAX_MEMORY_LENGTH} characters and source at most ${MAX_MEMORY_SOURCE_LENGTH}. Shorten it and store it again.`);
  }
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: `memory-remember-${character}`,
    arguments: args,
    bindings,
    execute: async (state) => {
      const records = await state.getCharacterMemories<CharacterMemoryRecord>(character);
      const record: CharacterMemoryRecord = {
        id: crypto.randomUUID(),
        character,
        memory,
        source,
        created_at: new Date().toISOString(),
      };
      state.setCharacterMemories(character, [...records, record].slice(-500));
      return { stored: true, operation_id: operationId, character, memory: record };
    },
  });
}

async function searchCharacterMemory(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  bindings: string[],
): Promise<ToolResult> {
  const input = args as CharacterMemoryInput;
  const character = requiredSafeName(input.character, 'character');
  const query = stringArg(input.query, '');
  const limit = memoryLimit(input.limit);
  const records = await readUserCharacterMemories<CharacterMemoryRecord>(env.USER_STATE, user.uid, character, bindings);
  return {
    character,
    query,
    memories: rankCharacterMemories(records, query).slice(0, limit),
  };
}

async function rollCheck(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  gmThreadHeader: string | null,
): Promise<ToolResult> {
  let operationId: string;
  try {
    operationId = args.operation_id === undefined
      ? beginOperationId(trustedOperationId)
      : requireOperationId(args, trustedOperationId);
  } catch (error) {
    if (!(error instanceof OperationIdMismatch)) throw error;
    if (await withUserStateStub(env.USER_STATE, user.uid, (stub) => openingOf(stub, error.expectedOperationId)) === 'opened') {
      throw awaitingPlayer(error.expectedOperationId);
    }
    throw new GmResolutionRejected({
      code: 'GM_OPERATION_MISMATCH',
      message: 'This new action used a previous Shell run\'s operation_id. No check was rolled.',
      operation_id: error.expectedOperationId,
      next_step: {
        tool: 'roll_check',
        arguments: { ...args, operation_id: error.expectedOperationId },
        instruction: promptRef('engine.protocol.022'),
      },
    });
  }
  const supported = new Set(['operation_id', 'adventure_session_id', 'revision', 'action', 'actor', 'ability', 'advantage', 'dc', 'modifier', 'secret', 'stakes']);
  const unsupported = Object.keys(args).filter((key) => !supported.has(key));
  if (unsupported.length > 0) throw new Error(`roll_check contains unsupported fields: ${unsupported.join(', ')}.`);
  const input = args as RollCheckInput;
  const dc = integerArg(input.dc, 'dc');
  const modifier = integerArg(input.modifier ?? 0, 'modifier');
  const advantage = stringArg(input.advantage, 'normal');
  if (!['normal', 'advantage', 'disadvantage'].includes(advantage)) {
    throw new Error('advantage must be normal, advantage, or disadvantage.');
  }
  if (dc < 1 || dc > 40) {
    throw new Error('dc must be between 1 and 40.');
  }
  if (modifier < -20 || modifier > 20) {
    throw new Error('modifier must be between -20 and 20.');
  }

  const sessionId = requiredString(args.adventure_session_id, 'adventure_session_id');
  const revision = integerArg(args.revision, 'revision');
  if (revision < 0) throw new Error('revision must be non-negative.');
  const action = requiredString(input.action, 'action');
  const ability = requiredString(input.ability, 'ability');
  const stakes = requiredString(input.stakes, 'stakes');
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'roll-check',
    bindings: [`session:${sessionId}`, ...(gmThreadHeader?.trim() ? [`thread:${gmThreadHeader.trim()}`] : [])],
    arguments: { ...args, operation_id: operationId, ...(gmThreadHeader ? { shell_gm_thread_id: gmThreadHeader } : {}) },
    shouldCommit: (result) => result.status !== 'state_changed',
    execute: async (state) => {
      const save = state.save;
      if (gmThreadHeader && (!GM_THREAD_ID_PATTERN.test(gmThreadHeader)
        || save?.game.adventure?.gmThreadId !== gmThreadHeader)) {
        throw new Error('Shell GM thread does not match the active adventure. Resume the canonical session before rolling.');
      }
      if (state.pending) {
        return {
          status: 'recovered',
          operation_id: state.pending.operation_id,
          ...state.pending.check_result,
          actionKind: state.pending.turn_context.action_kind,
          ruleAdvice: buildRuleAdvice(state.pending.turn_context.action_kind, state.pending.turn_context.outcome),
          ...await loadPrologue(save, env),
          save,
        };
      }
      if (await state.opening() === 'opened') throw awaitingPlayer(operationId);
      if (!save?.game.adventure || save.game.adventure.sessionId !== sessionId
        || save.game.resumeCheckpoint.revision !== revision) {
        return {
          status: 'state_changed',
          operation_id: operationId,
          next_step: save?.game.adventure?.phase === 'active' ? {
            tool: 'roll_check',
            arguments: {
              ...args,
              operation_id: operationId,
              adventure_session_id: save.game.adventure.sessionId,
              revision: save.game.resumeCheckpoint.revision,
            },
            instruction: promptRef('engine.protocol.023'),
          } : {
            tool: 'anify_begin_operation',
            arguments: {},
            instruction: promptRef('engine.protocol.024'),
          },
          initialized: save !== null,
          save,
        };
      }
      if (save.game.adventure.phase === 'opening') throw new Error('Commit the one-time opening before rolling.');
      if (save.game.battleState) throw new Error('Use deterministic battle actions during an active battle.');
      const rolls = advantage === 'normal' ? [rollD20()] : [rollD20(), rollD20()];
      const kept = advantage === 'advantage'
        ? Math.max(...rolls)
        : advantage === 'disadvantage'
          ? Math.min(...rolls)
          : rolls[0];
      const total = kept + modifier;
      const result = {
        operation_id: operationId,
        check_id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        uid: user.uid,
        adventure_session_id: save.game.adventure.sessionId,
        revision: save.game.resumeCheckpoint.revision,
        actor: stringArg(input.actor, 'party'),
        action,
        ability,
        stakes,
        secret: input.secret === true,
        dc,
        modifier,
        advantage,
        rolls,
        kept_roll: kept,
        total,
        margin: total - dc,
        outcome: classifyOutcome(kept, total, dc),
      };
      const { outcome } = result;
      const prologueStep = (await loadPrologue(save, env))?.prologueStep;
      const kind = classifyAction(action);
      // Only a step of the prologue starts its battles, whatever the player tries.
      const actionKind = prologueStep && kind === 'combat' ? 'general' : kind;
      state.pending = {
        kind: 'resolution',
        operation_id: operationId,
        action,
        check_result: result,
        resolution: { type: 'adventure', narrative: '', choices: [], ruleDelta: buildRuleDeltas(actionKind, outcome) },
        turn_context: { action, action_kind: actionKind, outcome, check: result },
      };
      const party = partyContext(save);
      return { ...result, status: 'resolved', actionKind, ruleAdvice: buildRuleAdvice(actionKind, outcome),
        ...(prologueStep ? { prologueStep } : {}), ...(party ? { party } : {}) };
    },
  });
}

function projectWorld(world: WorldMetadata): ToolResult {
  return {
    id: world.world.id,
    name: world.world.name,
    description: world.world.description ?? '',
    defaultAreaId: resolveWorldDefaultAreaId(world),
  };
}

function searchCatalog(world: WorldMetadata, query: string): ToolResult[] {
  const terms = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return [
    ...world.items.map((item) => ({ item, kind: 'item' as const })),
    ...world.equipment.map((item) => ({ item, kind: 'equipment' as const })),
  ]
    .filter(({ item }) => {
      const searchable = [item.id, item.name, item.description, item.type, item.rarity]
        .join(' ')
        .toLocaleLowerCase();
      return terms.every((term) => searchable.includes(term));
    })
    .slice(0, 20)
    .map(({ item, kind }) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      type: item.type,
      rarity: item.rarity,
      kind,
    }));
}

function projectArea(area: WorldMetadata['areas'][number]): ToolResult {
  return {
    id: area.id,
    name: area.name,
    type: area.type,
    dangerLevel: area.dangerLevel ?? null,
  };
}

function projectConnectedAreas(world: WorldMetadata, ids: string[]): ToolResult[] {
  return ids
    .map((id) => world.areas.find((area) => area.id === id))
    .filter((area): area is WorldMetadata['areas'][number] => Boolean(area))
    .map(projectArea);
}

/** Those of the current area first, because the context holds only the start of a long list. Otherwise in the order of the author. */
function hereFirst<T extends { location?: string | null }>(entries: T[], area: WorldMetadata['areas'][number] | null): T[] {
  const isHere = ({ location }: T) => area !== null && location === area.id;
  return [...entries.filter(isHere), ...entries.filter((entry) => !isHere(entry))];
}

/** The author may write any length, and up to 12 characters are in every context. */
function shortened(text = ''): string {
  const letters = [...text];
  return letters.length > MAX_CHARACTER_TEXT ? `${letters.slice(0, MAX_CHARACTER_TEXT).join('')}…` : text;
}

function projectCharacter(character: WorldMetadata['characters'][number]): ToolResult {
  return {
    id: character.id,
    name: character.name,
    title: character.title ?? '',
    role: character.role ?? '',
    location: character.location ?? '',
    personality: character.personality ?? '',
    description: shortened(character.description),
    backstory: shortened(character.backstory),
    greeting: shortened(character.greeting),
  };
}

function projectQuest(quest: WorldMetadata['quests'][number]): ToolResult {
  return {
    id: quest.id,
    name: quest.name,
    description: quest.description ?? '',
    category: quest.category ?? '',
    objectives: quest.objectives?.map((objective) => objective.description ?? objective.type) ?? [],
  };
}

function classifyAction(action: string): string {
  const normalized = action.toLowerCase();
  const combatVerb = /\b(?:attack(?:s|ed|ing)?|fight(?:s|ing)?|fought|strike(?:s|ing)?|struck|battle(?:s|d|ing)?|combat|kill(?:s|ed|ing)?|slash(?:es|ed|ing)?|cast(?:s|ing)?)\b/;
  const hostileActor = /\b(?:enemy|enemies|foe|foes|monster|monsters|beast|beasts|wolf|wolves|goblin|goblins|raider|raiders)\b/;
  const hostileMove = /\b(?:rush(?:es|ed|ing)?|charge(?:s|d|ing)?|lunge(?:s|d|ing)?|ambush(?:es|ed|ing)?)\b/;
  if (combatVerb.test(normalized) || (hostileActor.test(normalized) && hostileMove.test(normalized))) return 'combat';
  if (/\b(?:search(?:es|ed|ing)?|investigat(?:e|es|ed|ing)|inspect(?:s|ed|ing)?|look(?:s|ed|ing)?|stud(?:y|ies|ied|ying)|track(?:s|ed|ing)?|listen(?:s|ed|ing)?)\b/.test(normalized)) return 'investigate';
  if (/\b(?:talk(?:s|ed|ing)?|ask(?:s|ed|ing)?|persuad(?:e|es|ed|ing)|negotiat(?:e|es|ed|ing)|comfort(?:s|ed|ing)?|threaten(?:s|ed|ing)?)\b/.test(normalized)) return 'social';
  if (/\b(?:rest(?:s|ed|ing)?|heal(?:s|ed|ing)?|recover(?:s|ed|ing)?|camp(?:s|ed|ing)?|sleep(?:s|ing)?|slept)\b/.test(normalized)) return 'recover';
  if (/\b(?:travel(?:s|ed|ing)?|move(?:s|d|ing)?|enter(?:s|ed|ing)?|leave(?:s|d|ing)?|left|go|goes|went|going|cross(?:es|ed|ing)?|climb(?:s|ed|ing)?|sneak(?:s|ed|ing)?|snuck)\b/.test(normalized)) return 'movement';
  return 'general';
}

async function requireCurrentOrPendingOperationId(
  args: Record<string, unknown>,
  trustedOperationId: string | null,
  user: AuthPayload,
  env: Env,
  pendingKind: PendingTurn['kind'],
  bindings: string[],
): Promise<string> {
  const operations = [args.operation_id, trustedOperationId].filter((id) => typeof id === 'string').map((id) => `op:${id.trim()}`);
  const snapshot = await readUserState(env.USER_STATE, user.uid, [...bindings, ...operations]);
  const resumableOperationId = snapshot.pending?.kind === pendingKind
    ? snapshot.pending.operation_id
    : null;
  const suppliedOperationId = requireOperationId(args, null);
  if (trustedOperationId !== null && suppliedOperationId !== trustedOperationId && suppliedOperationId !== resumableOperationId) {
    const currentOperationId = beginOperationId(trustedOperationId);
    const adventure = snapshot.save?.game.adventure;
    const opening = snapshot.pending ? null
      : await withUserStateStub(env.USER_STATE, user.uid, (stub) => openingOf(stub, currentOperationId));
    if (opening) throw awaitingPlayer(currentOperationId, opening);
    throw new GmResolutionRejected({
      code: 'GM_OPERATION_MISMATCH',
      message: 'operation_id does not match the trusted Shell operation. A previous turn\'s id cannot be reused for this action.',
      operation_id: currentOperationId,
      pending_kind: snapshot.pending?.kind ?? null,
      next_step: snapshot.pending ? {
        tool: 'anify_pending_turn_get', arguments: {},
        instruction: promptRef('engine.protocol.025'),
      } : adventure?.phase === 'active' ? {
        tool: 'roll_check',
        arguments: { operation_id: currentOperationId, adventure_session_id: adventure.sessionId, revision: snapshot.save!.game.resumeCheckpoint.revision },
        instruction: promptRef('engine.protocol.026'),
      } : {
        tool: 'anify_begin_operation', arguments: {},
        instruction: promptRef('engine.protocol.027'),
      },
    });
  }
  return requireOperationId(args, trustedOperationId, resumableOperationId);
}

/** The publication check of worlds refuses these flags for a task (`ENGINE_FLAG` in module-contract), so add a new one there too. */
function buildRuleDeltas(actionKind: string, outcome: string): AdventureRuleDelta {
  const success = outcome === 'success' || outcome === 'critical_success';
  const critical = outcome === 'critical_success';
  if (actionKind === 'combat') {
    return success
      ? {
        player: { exp: critical ? 25 : 10, gold: critical ? 20 : 8 },
        inventory: [],
        flags: ['combat-progressed'],
      }
      : {
        player: { hp: -10 },
        inventory: [],
        flags: ['combat-complication'],
      };
  }
  if (actionKind === 'recover') {
    return {
      player: { hp: critical ? 30 : 15, mp: success ? 10 : 0 },
      inventory: [],
      flags: ['recovered'],
    };
  }
  if (actionKind === 'investigate') {
    return success
      ? {
        player: {},
        inventory: [],
        flags: ['clue-found'],
      }
      : {
        player: {},
        inventory: [],
        flags: ['investigation-cost'],
      };
  }
  return {
    player: {},
    inventory: [],
    flags: success ? ['action-progressed'] : ['action-complication'],
  };
}

function buildRuleAdvice(actionKind: string, outcome: string) {
  if (outcome === 'critical_success') return promptRef('engine.rule.critical_success', { actionKind });
  if (outcome === 'critical_failure') return promptRef('engine.rule.critical_failure', { actionKind });
  if (outcome === 'failure') return promptRef('engine.rule.failure', { actionKind });
  return promptRef('engine.rule.success', { actionKind });
}

function emptySchema(): ToolResult {
  return { type: 'object', properties: {}, additionalProperties: false };
}

function toolResponse(result: ToolResult): ToolResult {
  // Hosts can truncate large tool responses. Keep the current state ahead of
  // growing narrative history so stale revisions cannot masquerade as current.
  const save = result.save as CanonicalSaveRecord | null | undefined;
  if (save && !result.save_note) {
    const { resumeCheckpoint, currentAreaId, adventure, ...otherGameState } = save.game;
    const party = partyContext(save);
    result = { ...(party ? { party } : {}), ...result, save: { ...save, game: {
      resumeCheckpoint,
      currentAreaId,
      adventure,
      characterStats: calculatePlayerCharacterStats(save.game),
      ...otherGameState,
    } } };
  }
  return {
    // MCP asks for this copy because some clients read only text; Codex gives the model structuredContent alone.
    content: [{ type: 'text', text: JSON.stringify(result) }],
    structuredContent: result,
    isError: false,
  };
}

function jsonRpcResult(id: unknown, result: unknown): ToolResult {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id: unknown, code: number, message: string): ToolResult {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function objectParam(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function optionalStringArray(value: unknown, name: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of non-empty strings.`);
  }
  const strings = value.map((entry, index) => requiredString(entry, `${name}[${index}]`));
  if (new Set(strings).size !== strings.length) {
    throw new Error(`${name} must not contain duplicates.`);
  }
  return strings;
}

function optionalItemGrants(
  value: unknown,
  name: string,
): AdventureResolution['items'] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of world item grants.`);
  }
  return value.map((entry, index) => {
    const item = objectParam(entry);
    const supported = new Set(['itemId', 'quantity', 'name', 'description', 'icon']);
    const unexpected = Object.keys(item).filter((key) => !supported.has(key));
    if (unexpected.length > 0) {
      throw new Error(`${name}[${index}] contains unsupported fields: ${unexpected.join(', ')}.`);
    }
    const quantity = integerArg(item.quantity, `${name}[${index}].quantity`);
    if (quantity < 1) {
      throw new Error(`${name}[${index}].quantity must be a positive integer.`);
    }
    // The GM writes this and the player's browser loads it, so it may only name our own files. Web shows anything but a path as text.
    if (item.icon !== undefined && !(
      /^\/r2\/(?!\S*\.\.)\S+$/u.test(String(item.icon))
      || (/\p{Extended_Pictographic}/u.test(String(item.icon)) && [...new Intl.Segmenter().segment(String(item.icon))].length === 1)
    )) {
      throw new Error(`${name}[${index}].icon must be a /r2/ path or a single emoji; omit it when unknown.`);
    }
    return {
      itemId: requiredString(item.itemId, `${name}[${index}].itemId`),
      quantity,
      name: item.name === undefined ? undefined : requiredString(item.name, `${name}[${index}].name`),
      description: item.description === undefined
        ? undefined
        : requiredString(item.description, `${name}[${index}].description`),
      icon: item.icon === undefined ? undefined : requiredString(item.icon, `${name}[${index}].icon`),
    };
  });
}

function optionalQuestOffers(
  value: unknown,
  name: string,
): AdventureResolution['questOffers'] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of quest offers.`);
  }
  const offers = value.map((entry, offerIndex) => {
    const offerName = `${name}[${offerIndex}]`;
    const offer = objectParam(entry);
    const supportedOfferFields = new Set([
      'id',
      'name',
      'description',
      'category',
      'giver',
      'location',
      'campaignId',
      'objectives',
      'rewards',
      'completionConditions',
    ]);
    const unsupportedOfferFields = Object.keys(offer).filter((key) => !supportedOfferFields.has(key));
    if (unsupportedOfferFields.length > 0) {
      throw new Error(`${offerName} contains unsupported fields: ${unsupportedOfferFields.join(', ')}.`);
    }
    const questId = requiredString(offer.id, `${offerName}.id`);
    // Web dispatches `quest.offer-accept <id>` as a whitespace-separated command.
    if (!QUEST_ID_PATTERN.test(questId)) {
      throw new Error(`${offerName}.id must be lowercase-hyphenated, for example "missing-courier".`);
    }

    let category: 'main' | 'side' | undefined;
    if (offer.category !== undefined) {
      if (offer.category !== 'main' && offer.category !== 'side') {
        throw new Error(`${offerName}.category must be main or side.`);
      }
      category = offer.category;
    }

    let objectives: NonNullable<AdventureResolution['questOffers']>[number]['objectives'];
    if (offer.objectives !== undefined) {
      if (!Array.isArray(offer.objectives)) {
        throw new Error(`${offerName}.objectives must be an array.`);
      }
      objectives = offer.objectives.map((entry, objectiveIndex) => {
        const objectiveName = `${offerName}.objectives[${objectiveIndex}]`;
        if (typeof entry === 'string') return requiredString(entry, objectiveName);
        const objective = objectParam(entry);
        const unsupportedObjectiveFields = Object.keys(objective)
          .filter((key) => key !== 'id' && key !== 'description');
        if (unsupportedObjectiveFields.length > 0) {
          throw new Error(`${objectiveName} contains unsupported fields: ${unsupportedObjectiveFields.join(', ')}.`);
        }
        return {
          id: requiredString(objective.id, `${objectiveName}.id`),
          description: requiredString(objective.description, `${objectiveName}.description`),
        };
      });
    }

    let rewards: NonNullable<AdventureResolution['questOffers']>[number]['rewards'];
    if (offer.rewards !== undefined) {
      if (!Array.isArray(offer.rewards)) {
        throw new Error(`${offerName}.rewards must be an array.`);
      }
      rewards = offer.rewards.map((entry, rewardIndex) => {
        const rewardName = `${offerName}.rewards[${rewardIndex}]`;
        const reward = objectParam(entry);
        const unsupportedRewardFields = Object.keys(reward)
          .filter((key) => key !== 'type' && key !== 'id' && key !== 'amount');
        if (unsupportedRewardFields.length > 0) {
          throw new Error(`${rewardName} contains unsupported fields: ${unsupportedRewardFields.join(', ')}.`);
        }
        if (
          reward.type !== 'exp'
          && reward.type !== 'gold'
          && reward.type !== 'item'
          && reward.type !== 'equipment'
          && reward.type !== 'skill'
        ) {
          throw new Error(`${rewardName}.type is invalid.`);
        }
        const amount = integerArg(reward.amount, `${rewardName}.amount`);
        if (amount < 1) throw new Error(`${rewardName}.amount must be a positive integer.`);
        const id = reward.id === undefined ? undefined : requiredString(reward.id, `${rewardName}.id`);
        if ((reward.type === 'item' || reward.type === 'equipment' || reward.type === 'skill') && !id) {
          throw new Error(`${rewardName}.id is required for ${reward.type} rewards.`);
        }
        return { type: reward.type, amount, ...(id ? { id } : {}) };
      });
    }

    if (!Array.isArray(offer.completionConditions) || offer.completionConditions.length === 0) {
      throw new Error(`${offerName}.completionConditions must list at least one condition Engine can evaluate, such as a flag_set flag the GM commits when the fiction completes the quest.`);
    }
    const completionConditions: NonNullable<AdventureResolution['questOffers']>[number]['completionConditions'] = offer.completionConditions.map((entry, conditionIndex) => {
      const conditionName = `${offerName}.completionConditions[${conditionIndex}]`;
      const condition = objectParam(entry);
      const unsupportedConditionFields = Object.keys(condition)
        .filter((key) => !['type', 'target', 'operator', 'value', 'count'].includes(key));
      if (unsupportedConditionFields.length > 0) {
        throw new Error(`${conditionName} contains unsupported fields: ${unsupportedConditionFields.join(', ')}.`);
      }
      if (
        condition.type !== 'item_acquired'
        && condition.type !== 'stat_condition'
        && condition.type !== 'adventure_completed'
        && condition.type !== 'enemy_defeated'
        && condition.type !== 'flag_set'
      ) {
        throw new Error(`${conditionName}.type is invalid.`);
      }
      let operator: '>=' | '<=' | '==' | '>' | undefined;
      if (condition.operator !== undefined) {
        if (
          condition.operator !== '>='
          && condition.operator !== '<='
          && condition.operator !== '=='
          && condition.operator !== '>'
        ) {
          throw new Error(`${conditionName}.operator is invalid.`);
        }
        operator = condition.operator;
      }
      let conditionValue: number | undefined;
      if (condition.value !== undefined) {
        if (typeof condition.value !== 'number' || !Number.isFinite(condition.value)) {
          throw new Error(`${conditionName}.value must be a finite number.`);
        }
        conditionValue = condition.value;
      }
      let count: number | undefined;
      if (condition.count !== undefined) {
        count = integerArg(condition.count, `${conditionName}.count`);
        if (count < 1) throw new Error(`${conditionName}.count must be a positive integer.`);
      }
      return {
        type: condition.type,
        target: requiredString(condition.target, `${conditionName}.target`),
        ...(operator ? { operator } : {}),
        ...(conditionValue !== undefined ? { value: conditionValue } : {}),
        ...(count !== undefined ? { count } : {}),
      };
    });

    const optionalString = (field: 'giver' | 'location' | 'campaignId') => (
      offer[field] === undefined ? undefined : requiredString(offer[field], `${offerName}.${field}`)
    );
    const giver = optionalString('giver');
    const location = optionalString('location');
    const campaignId = optionalString('campaignId');
    return {
      id: questId,
      name: requiredString(offer.name, `${offerName}.name`),
      description: requiredString(offer.description, `${offerName}.description`),
      ...(category ? { category } : {}),
      ...(giver ? { giver } : {}),
      ...(location ? { location } : {}),
      ...(campaignId ? { campaignId } : {}),
      ...(objectives ? { objectives } : {}),
      ...(rewards ? { rewards } : {}),
      completionConditions,
    };
  });
  const ids = offers.map((offer) => offer.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error(`${name} must not contain duplicate quest ids.`);
  }
  return offers;
}

function stringArg(value: unknown, defaultValue: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : defaultValue;
}

function requiredString(value: unknown, name: string): string {
  const cleaned = stringArg(value, '').trim();
  if (!cleaned) {
    throw new Error(`${name} is required.`);
  }
  return cleaned;
}

function requiredSafeName(value: unknown, name: string): string {
  const cleaned = requiredString(value, name);
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(cleaned)) {
    throw new Error(`${name} must be a simple Anify identifier.`);
  }
  return cleaned;
}

function languageArg(value: unknown): 'en' | 'zh' {
  return value === 'en' ? 'en' : DEFAULT_LANGUAGE;
}

function integerArg(value: unknown, name: string): number {
  if (!Number.isInteger(value)) {
    throw new Error(`${name} must be an integer.`);
  }
  return value as number;
}

function memoryLimit(value: unknown): number {
  if (value === undefined) {
    return 8;
  }
  if (!Number.isInteger(value)) {
    throw new Error('limit must be an integer.');
  }
  return Math.min(Math.max(value as number, 1), 20);
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

function classifyOutcome(keptRoll: number, total: number, dc: number): string {
  if (keptRoll === 20) return 'critical_success';
  if (keptRoll === 1) return 'critical_failure';
  return total >= dc ? 'success' : 'failure';
}

function rankCharacterMemories(records: CharacterMemoryRecord[], query: string): CharacterMemoryRecord[] {
  const terms = query.toLowerCase().split(/\s+/u).filter(Boolean);
  return [...records]
    .map((record) => ({
      record,
      score: terms.length === 0
        ? 0
        : terms.filter((term) => record.memory.toLowerCase().includes(term)).length,
    }))
    .filter((entry) => terms.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score || b.record.created_at.localeCompare(a.record.created_at))
    .map((entry) => entry.record);
}

async function readOptionalJson<T>(request: Request): Promise<T | null> {
  const text = await request.text();
  if (!text.trim()) {
    return null;
  }
  return JSON.parse(text) as T;
}

function authRefused(error: unknown, env: Env): Response {
  return error instanceof Error && error.message === EMAIL_NOT_VERIFIED
    ? json({ error: EMAIL_NOT_VERIFIED }, 403, noStoreHeaders(env))
    : unauthorized('Missing or invalid access token', env);
}

function unauthorized(description: string, env: Env): Response {
  return json(
    { error: 'invalid_token', error_description: description },
    401,
    {
      ...noStoreHeaders(env),
      'WWW-Authenticate': `Bearer realm="Anify Engine MCP", error="invalid_token", error_description="${description}"`,
    },
  );
}

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

function empty(status: number, headers: HeadersInit = {}): Response {
  return new Response(null, { status, headers });
}

/** Resolve the single allowed origin from a comma-separated list, matching
 * the request Origin header if present. This lets multiple trusted web
 * origins (e.g. the Cloudflare worker URL and a custom domain) both reach
 * the engine over CORS without the browser rejecting the response. */
function corsOrigin(originHeader: string | null | undefined, env: Partial<Pick<Env, 'CORS_ORIGIN'>>): string {
  const origins = env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean) ?? [];
  if (originHeader && origins.some((o) => o === originHeader)) {
    return originHeader;
  }
  return origins[0] ?? '*';
}

function corsHeaders(env: Partial<Pick<Env, 'CORS_ORIGIN'>> = {}, originHeader?: string | null): HeadersInit {
  return {
    'access-control-allow-origin': corsOrigin(originHeader, env),
    'access-control-allow-methods': 'DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT',
    'access-control-allow-headers': 'authorization, content-type, idempotency-key, mcp-protocol-version',
  };
}

function noStoreHeaders(env: Env): HeadersInit {
  return {
    ...corsHeaders(env),
    'cache-control': 'no-store',
  };
}

function isCorsPath(pathname: string): boolean {
  return pathname === MCP_PATH
    || pathname === '/api/v1/adventure-media'
    || pathname.startsWith('/api/v1/adventure-media/')
    || pathname === '/api/v1/worlds'
    || pathname === '/api/v1/rooms'
    || pathname.startsWith('/api/v1/worlds/')
    || pathname.startsWith('/api/v1/player/')
    || isFirebaseFunctionsApiPath(pathname);
}
