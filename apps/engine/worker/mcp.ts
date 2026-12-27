import type { PromptBundle } from './prompt-contract.ts';
import { promptRef, loadPrompts, resolvePromptReferences } from './prompt-runtime.ts';
import { generateAdventureMedia, adventureMediaStatus } from './adventure-media.ts';
import { bearerToken, resolveAuthPayloadFromToken, type AuthPayload } from './auth.ts';
import { readUserState } from './operation-store.ts';
import type { CanonicalSaveRecord } from './canonical-save.ts';
import { partyContext } from './party-context.ts';
import { getContext } from './story-context.ts';
import { calculatePlayerCharacterStats } from '../src/character-stats.ts';
import { json, empty, corsHeaders, unauthorized, authRefused } from './http.ts';
import { type ToolResult, objectParam } from './tool-args.ts';
import { initializeSave, getSave, gameAction, rememberCharacterMemory, searchCharacterMemory } from './save-tools.ts';
import { listTools } from './tool-list.ts';
import {
  GmResolutionRejected,
  startAdventure,
  beginOperation,
  resolveTrustedOperationId,
  getPendingTurn,
  rollCheck,
  applyGmResolution,
} from './gm-turns.ts';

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

export async function handleMcp(request: Request, env: Env): Promise<Response> {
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

  let message: JsonRpcRequest | null;
  try {
    message = await readOptionalJson<JsonRpcRequest>(request);
  } catch {
    return json(jsonRpcError(null, -32700, 'Parse error'), 400, corsHeaders(env, request.headers.get('origin')));
  }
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

async function readOptionalJson<T>(request: Request): Promise<T | null> {
  const text = await request.text();
  if (!text.trim()) {
    return null;
  }
  return JSON.parse(text) as T;
}
