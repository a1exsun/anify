import assert from 'node:assert/strict';

import { ENGINE_MCP_CONTRACT_VERSION } from '../worker/contract.ts';

type JsonObject = { [key: string]: JsonValue };
type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
type HeaderMap = Record<string, string>;

const baseUrl = process.env.E2E_BASE_URL?.trim();
assert.ok(baseUrl, 'E2E_BASE_URL is required');

const worldId = process.env.E2E_WORLD_ID?.trim() || 'anthromyth';
const readyTimeoutMs = parsePositiveInt(process.env.E2E_READY_TIMEOUT_MS) ?? 120_000;
const readyIntervalMs = parsePositiveInt(process.env.E2E_READY_INTERVAL_MS) ?? 5_000;
const staticAuthToken = process.env.E2E_AUTH_TOKEN?.trim();
const DURABLE_OBJECT_DEPLOYMENT_RESET_MESSAGE = 'Durable Object reset because its code was updated.';
const expectedEngineTools = [
  'anify_prompt_get',
  'anify_auth_status',
  'anify_begin_operation',
  'anify_pending_turn_get',
  'anify_save_initialize',
  'anify_save_get',
  'anify_start_adventure',
  'anify_get_context',
  'anify_generate_adventure_image',
  'anify_generate_adventure_video',
  'anify_adventure_media_status',
  'roll_check',
  'anify_apply_gm_resolution',
  'anify_game_action',
  'anify_memory_remember',
  'anify_memory_search',
];

function checkContext(value: JsonValue): JsonObject {
  const save = expectJsonObject(value, 'check needs the last committed save');
  const game = expectJsonObject(save.game, 'save must return game');
  const adventure = expectJsonObject(game.adventure, 'check needs an active adventure');
  const checkpoint = expectJsonObject(game.resumeCheckpoint, 'game must return checkpoint');
  return {
    adventure_session_id: expectStringField(adventure, 'sessionId', 'adventure must return sessionId'),
    revision: expectNumberField(checkpoint, 'revision', 'checkpoint must return revision'),
  };
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonRaw(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: JsonValue; text: string }> {
  const url = new URL(path, baseUrl);
  const response = await fetch(url, init);
  const text = await response.text();

  let data: JsonValue = text;
  try {
    data = text ? JSON.parse(text) as JsonValue : null;
  } catch {
    data = text;
  }

  return { status: response.status, data, text };
}

async function fetchJson(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: JsonValue; text: string }> {
  const result = await fetchJsonRaw(path, init);

  if (result.status < 200 || result.status >= 300) {
    const url = new URL(path, baseUrl);
    throw new Error(`${init.method ?? 'GET'} ${url.pathname} failed (${result.status}): ${result.text}`);
  }

  return result;
}

async function postMcp(
  token: string,
  payload: JsonObject,
  trustedOperationId?: string,
): Promise<JsonObject> {
  for (let attempt = 0; attempt <= 1; attempt += 1) {
    const response = await fetchJson('/mcp', {
      method: 'POST',
      headers: withJsonHeaders({
        ...withBearerToken(token),
        ...(trustedOperationId ? { 'x-anify-operation-id': trustedOperationId } : {}),
      }),
      body: JSON.stringify(payload),
    });
    const body = expectJsonObject(response.data, 'MCP response must return an object');
    if (!body.error) return body;

    const error = expectJsonObject(body.error, 'MCP error must return an object');
    if (
      attempt === 0
      && payload.method === 'tools/call'
      && error.message === DURABLE_OBJECT_DEPLOYMENT_RESET_MESSAGE
    ) {
      console.warn('[e2e-cloud] retrying one MCP tool call after a deployment reset');
      continue;
    }

    throw new Error(`MCP ${payload.method} failed: ${error.message ?? JSON.stringify(error)}`);
  }

  throw new Error('MCP deployment reset retry exhausted');
}

interface AuthContext {
  token: string;
  mode: 'bearer-token';
}

function expectJsonObject(value: JsonValue, message: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(message);
  }
  return value;
}

function expectJsonArray(value: JsonValue, message: string): JsonValue[] {
  if (!Array.isArray(value)) {
    throw new Error(message);
  }
  return value;
}

function expectStringField(value: JsonObject, key: string, message: string): string {
  const field = value[key];
  if (typeof field !== 'string') {
    throw new Error(message);
  }
  return field;
}

function expectNumberField(value: JsonObject, key: string, message: string): number {
  const field = value[key];
  if (typeof field !== 'number') {
    throw new Error(message);
  }
  return field;
}

function withJsonHeaders(headers: HeaderMap = {}): HeaderMap {
  return {
    'Content-Type': 'application/json',
    ...headers,
  };
}

function withBearerToken(token: string): HeaderMap {
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + readyTimeoutMs;
  let lastError: Error | null = null;

  while (Date.now() < deadline) {
    try {
      const { data } = await fetchJson('/health');
      const health = expectJsonObject(data, '/health must return an object');
      assert.equal(health.status, 'ok');
      assert.equal(
        health.contract_version,
        ENGINE_MCP_CONTRACT_VERSION,
        'deployed Engine contract version is not current yet',
      );
      console.log(`[e2e-cloud] health ready at ${baseUrl}`);
      return;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.log(`[e2e-cloud] waiting for health: ${lastError.message}`);
      await sleep(readyIntervalMs);
    }
  }

  throw new Error(`Cloud worker did not become healthy within ${readyTimeoutMs}ms: ${lastError?.message ?? 'unknown error'}`);
}

async function resolveAuthContext(): Promise<AuthContext> {
  if (staticAuthToken) {
    return { token: staticAuthToken, mode: 'bearer-token' };
  }

  throw new Error('Missing E2E auth configuration. Set E2E_AUTH_TOKEN.');
}

async function assertMcpRequiresAuth(): Promise<void> {
  const response = await fetchJsonRaw('/mcp', {
    method: 'POST',
    headers: withJsonHeaders(),
    body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'ping' }),
  });
  assert.equal(response.status, 401);
  const body = expectJsonObject(response.data, '/mcp unauthorized response must return an object');
  assert.equal(body.error, 'invalid_token');
  console.log('[e2e-cloud] MCP endpoint requires bearer auth');
}

async function beginOperation(
  auth: AuthContext,
  requestId: number,
  trustedOperationId?: string,
): Promise<string> {
  const response = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: requestId,
    method: 'tools/call',
    params: { name: 'anify_begin_operation', arguments: {} },
  }, trustedOperationId);
  const content = expectJsonObject(
    expectJsonObject(response.result, 'anify_begin_operation must return result').structuredContent,
    'anify_begin_operation must return structuredContent',
  );
  return expectStringField(content, 'operation_id', 'anify_begin_operation must return operation_id');
}

async function runGameAction(
  auth: AuthContext,
  requestId: number,
  operationId: string,
  command: string,
): Promise<JsonObject> {
  const response = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: requestId,
    method: 'tools/call',
    params: {
      name: 'anify_game_action',
      arguments: { operation_id: operationId, command },
    },
  });
  return expectJsonObject(
    expectJsonObject(response.result, `${command} must return result`).structuredContent,
    `${command} must return structuredContent`,
  );
}

async function assertMcpContract(auth: AuthContext): Promise<void> {
  const initializeResponse = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {},
  });
  const initResult = expectJsonObject(initializeResponse.result, 'initialize must return a result object');
  const serverInfo = expectJsonObject(initResult.serverInfo, 'initialize must return serverInfo');
  assert.equal(expectStringField(serverInfo, 'name', 'serverInfo must return name'), 'anify');
  console.log('[e2e-cloud] MCP initialize succeeded');

  const toolList = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
  });
  const toolListResult = expectJsonObject(toolList.result, 'tools/list must return a result object');
  const tools = expectJsonArray(toolListResult.tools, 'tools/list must return tools');
  const toolNames = tools.map((tool) => (
    expectStringField(expectJsonObject(tool, 'tool entry must be an object'), 'name', 'tool entry must return name')
  ));
  assert.deepEqual(toolNames, expectedEngineTools, 'tools/list must expose the final Engine MCP tool surface');
  console.log('[e2e-cloud] MCP tools/list exposes the final Engine tool surface');
  const published = await fetchJson('/api/v1/prompts/latest', { headers: withBearerToken(auth.token) });
  const bundle = expectJsonObject(published.data, 'published prompts must return a bundle');
  assert.ok(expectNumberField(bundle, 'revision', 'prompt revision is required') >= 1);
  const documents = expectJsonArray(bundle.documents, 'published prompts must contain documents');
  assert.ok(documents.some(document => expectJsonObject(document, 'prompt document').id === 'host.base'));
  assert.ok(documents.some(document => expectJsonObject(document, 'prompt document').id === 'gm-adventure'));
  console.log('[e2e-cloud] Published prompt registry is initialized and readable');


  const authStatus = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'anify_auth_status', arguments: {} },
  });
  const authStatusResult = expectJsonObject(authStatus.result, 'anify_auth_status must return a result object');
  const authStatusContent = expectJsonObject(
    authStatusResult.structuredContent,
    'anify_auth_status must return structuredContent',
  );
  assert.equal(authStatusContent.authenticated, true);
  // The smoke test replaces its own synthetic save. Never do that with a Firebase credential.
  assert.ok(authStatusContent.uid === 'e2e-user', 'Synthetic Preview identity required');
  console.log('[e2e-cloud] MCP auth status succeeded');

  const context = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'anify_get_context',
      arguments: { world_id: worldId, language: 'zh' },
    },
  });
  const contextResult = expectJsonObject(context.result, 'anify_get_context must return a result object');
  const contextContent = expectJsonObject(
    contextResult.structuredContent,
    'anify_get_context must return structuredContent',
  );
  assert.equal(expectStringField(contextContent, 'world_id', 'anify_get_context must return world_id'), worldId);
  expectJsonObject(contextContent.world, 'anify_get_context must return world');
  expectJsonObject(contextContent.active_area, 'anify_get_context must return active_area');
  expectJsonArray(contextContent.connected_areas, 'anify_get_context must return connected_areas');
  console.log(`[e2e-cloud] MCP world context succeeded for ${worldId}`);

  const setupOperationId = await beginOperation(auth, 5);
  const saveInitializeResponse = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'anify_save_initialize',
      arguments: {
        operation_id: setupOperationId,
        name: 'E2E Mira',
        profession: 'Ranger',
        gender: 'Female',
        other: 'Cloud E2E profile.',
        world_id: worldId,
        language: 'zh',
        force: true,
      },
    },
  });
  const initializedContent = expectJsonObject(
    expectJsonObject(saveInitializeResponse.result, 'anify_save_initialize must return result').structuredContent,
    'anify_save_initialize must return structuredContent',
  );
  assert.equal(initializedContent.initialized, true);
  const initializedSave = expectJsonObject(initializedContent.save, 'anify_save_initialize must return save');
  assert.equal(expectJsonObject(initializedSave.game, 'initialized save must return game').adventure, null);
  assert.deepEqual(initializedSave.turn_log, []);
  const opened = await fetchJson('/api/v1/player/prologue', {
    method: 'POST',
    headers: withJsonHeaders({ ...withBearerToken(auth.token), 'Idempotency-Key': crypto.randomUUID() }),
    body: JSON.stringify({ active: null }),
  });
  const record = expectJsonObject(expectJsonObject(opened.data, 'painting response').record, 'painting save');
  const campaignZero = expectJsonObject(expectJsonObject(record.game, 'painting game').adventure, 'painting must start Campaign 0');
  assert.equal(campaignZero.campaignZero, true);
  assert.equal(campaignZero.phase, 'active', 'Engine must commit the pre-authored Campaign 0 opening');
  assert.equal(
    expectJsonArray(record.turn_log, 'painting save must include turn_log').length,
    1,
    'the Campaign 0 opening must be the first committed turn',
  );
  console.log('[e2e-cloud] Painting started Campaign 0');

  const loaded = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: {
      name: 'anify_save_get',
      arguments: {},
    },
  });
  const loadedContent = expectJsonObject(
    expectJsonObject(loaded.result, 'anify_save_get must return result').structuredContent,
    'anify_save_get must return structuredContent',
  );
  assert.equal(loadedContent.initialized, true);
  expectJsonObject(loadedContent.save, 'anify_save_get must return save');
  console.log('[e2e-cloud] MCP remote save get succeeded');

  const check = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: {
      name: 'roll_check',
      arguments: {
        ...checkContext(loadedContent.save),
        action: 'Search the corrupted sentries for supplies',
        actor: 'E2E Mira',
        ability: 'WIS(Investigation)',
        advantage: 'normal',
        dc: 12,
        modifier: 3,
        stakes: 'Find the courier cache before the ruined gate becomes unsafe.',
        secret: false,
      },
    },
  });
  const checkContent = expectJsonObject(
    expectJsonObject(check.result, 'roll_check must return result').structuredContent,
    'roll_check must return structuredContent',
  );
  const turnOperationId = expectStringField(checkContent, 'operation_id', 'combined check must return operation_id');
  assert.equal(checkContent.status, 'resolved');
  assert.ok(['critical_success', 'success', 'failure', 'critical_failure'].includes(
    expectStringField(checkContent, 'outcome', 'roll_check must return outcome'),
  ));
  console.log('[e2e-cloud] MCP D20 roll succeeded');

  const resolvedContent = expectJsonObject(
    expectJsonObject(check.result, 'roll_check must return result').structuredContent,
    'roll_check must return structuredContent',
  );
  assert.equal(expectStringField(resolvedContent, 'actionKind', 'roll_check must classify action'), 'investigate');
  const resolvedOutcome = expectStringField(resolvedContent, 'outcome', 'roll_check must report outcome');
  assert.ok(
    ['critical_success', 'success', 'failure', 'critical_failure'].includes(resolvedOutcome),
    `outcome ${resolvedOutcome} must be one of the known outcomes`,
  );
  assert.equal(Object.hasOwn(resolvedContent, 'resolution'), false, 'Engine resolution state must remain server-owned');
  assert.equal(Object.hasOwn(resolvedContent, 'resolution_packet'), false, 'Engine must not require packet echoing');
  console.log('[e2e-cloud] MCP action resolution succeeded');

  const pendingResolution = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 13,
    method: 'tools/call',
    params: {
      name: 'anify_pending_turn_get',
      arguments: {},
    },
  });
  const pendingResolutionContent = expectJsonObject(
    expectJsonObject(pendingResolution.result, 'pending turn must return result').structuredContent,
    'pending turn must return structuredContent',
  );
  assert.equal(pendingResolutionContent.pending, true);
  const pendingTurn = expectJsonObject(pendingResolutionContent.turn, 'pending turn must return turn');
  assert.equal(pendingTurn.kind, 'resolution');

  const recoveryRunId = `cloud-recovery-${crypto.randomUUID()}`;
  const recoveredOperationId = await beginOperation(auth, 14, recoveryRunId);
  assert.equal(recoveredOperationId, turnOperationId, 'Shell recovery must retain the pending operation ID');
  const turnResolution = {
    type: 'adventure',
    narrative: 'The sentry line breaks and reveals a wounded courier beside the ruined gate.',
    choices: ['Help the courier', 'Search the sentries', 'Secure the gate'],
    items: [{ itemId: 'healing-potion', quantity: 1 }],
    questOffers: [{
      id: 'e2e-restore-sigil',
      name: 'Restore the Gate Sigil',
      description: 'Stabilize the damaged sigil at the ruined gate.',
      category: 'side',
      objectives: [{ id: 'stabilize-sigil', description: 'Restore the damaged sigil' }],
      rewards: [{ type: 'gold', amount: 35 }],
      completionConditions: [{ type: 'flag_set', target: 'e2e-sigil-restored' }],
    }],
  };
  const featureless = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 15,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: turnOperationId,
        resolution: { type: turnResolution.type, narrative: turnResolution.narrative, choices: turnResolution.choices },
      },
    },
  }, recoveryRunId);
  const featurelessResult = expectJsonObject(featureless.result, 'featureless Campaign 0 commit must return result');
  assert.equal(featurelessResult.isError, true, 'Campaign 0 must reject a turn without an Anify feature');
  assert.equal(
    expectJsonObject(
      expectJsonObject(featurelessResult.structuredContent, 'feature rejection must return structuredContent').error,
      'feature rejection must return error',
    ).code,
    'GM_FEATURE_REQUIRED',
  );
  const committed = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 15,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: turnOperationId,
        resolution: turnResolution,
      },
    },
  }, recoveryRunId);
  const committedContent = expectJsonObject(
    expectJsonObject(committed.result, 'anify_apply_gm_resolution must return result').structuredContent,
    'anify_apply_gm_resolution must return structuredContent',
  );
  assert.equal(committedContent.committed, true);
  const committedSave = expectJsonObject(
    committedContent.save,
    'anify_apply_gm_resolution must return save',
  );
  const committedTurnLog = expectJsonArray(
    committedSave.turn_log,
    'committed save must include turn_log array',
  );
  assert.equal(committedTurnLog.length, 2, 'opening and D20 action must each commit one turn');
  const lastTurn = expectJsonObject(
    committedTurnLog[committedTurnLog.length - 1],
    'turn_log last entry must be an object',
  );
  const turnValidation = expectJsonObject(lastTurn._validation, 'last turn must include validation');
  assert.equal(turnValidation.valid, true, 'last turn must satisfy anify-turn-entry-v1');
  const playerAction = expectJsonObject(lastTurn.player_action, 'last turn must record player_action');
  assert.equal(
    expectStringField(playerAction, 'text', 'last turn player_action must include text'),
    'Search the corrupted sentries for supplies',
  );
  const turnCheck = expectJsonObject(lastTurn.check, 'last turn must record the D20 check');
  assert.equal(
    expectStringField(turnCheck, 'action', 'last turn check must include action'),
    'Search the corrupted sentries for supplies',
  );
  assert.equal(Object.hasOwn(turnCheck, 'operation_id'), false, 'turn check must exclude internal operation metadata');

  const committedGame = expectJsonObject(committedSave.game, 'committed save must return game');
  const committedFlags = expectJsonObject(committedGame.flags, 'committed game must return flags');
  const expectedEngineFlag = ['critical_success', 'success'].includes(resolvedOutcome)
    ? 'clue-found'
    : 'investigation-cost';
  assert.equal(committedFlags[expectedEngineFlag], true, 'Engine-owned rule delta must be committed atomically');
  const committedInventory = expectJsonArray(committedGame.inventory, 'committed game must return inventory');
  assert.ok(committedInventory.some((entry) => {
    const item = expectJsonObject(entry, 'inventory entry must be an object');
    return item.itemId === 'healing-potion' && typeof item.quantity === 'number' && item.quantity >= 1;
  }), 'GM-granted healing potion must be committed to inventory');
  const pendingQuestOffers = expectJsonArray(
    committedGame.pendingQuestOffers,
    'committed game must return pending quest offers',
  );
  assert.ok(pendingQuestOffers.some((entry) => (
    expectJsonObject(entry, 'quest offer must be an object').id === 'e2e-restore-sigil'
  )), 'GM-proposed quest must be persisted for player choice');

  const repeatedRecoveryOperationId = await beginOperation(auth, 16, recoveryRunId);
  assert.equal(
    repeatedRecoveryOperationId,
    turnOperationId,
    'Shell recovery operation ID must remain stable after the pending turn commits',
  );
  const replayedCommit = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 17,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: turnOperationId,
        resolution: turnResolution,
      },
    },
  }, recoveryRunId);
  assert.deepEqual(
    expectJsonObject(
      expectJsonObject(replayedCommit.result, 'replayed GM commit must return result').structuredContent,
      'replayed GM commit must return structuredContent',
    ),
    committedContent,
    'matching GM commit retries must replay the original Engine receipt',
  );
  console.log('[e2e-cloud] MCP atomic GM resolution commit succeeded');

  const clearedPending = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 15,
    method: 'tools/call',
    params: { name: 'anify_pending_turn_get', arguments: {} },
  });
  const clearedPendingContent = expectJsonObject(
    expectJsonObject(clearedPending.result, 'cleared pending turn must return result').structuredContent,
    'cleared pending turn must return structuredContent',
  );
  assert.equal(clearedPendingContent.pending, false);

  const acceptQuestOperationId = await beginOperation(auth, 16);
  const acceptedQuest = await runGameAction(
    auth,
    17,
    acceptQuestOperationId,
    'quest.offer-accept e2e-restore-sigil',
  );
  const acceptedQuestSave = expectJsonObject(acceptedQuest.save, 'accepted quest action must return save');
  const acceptedQuestGame = expectJsonObject(acceptedQuestSave.game, 'accepted quest save must return game');
  const acceptedQuestState = expectJsonObject(
    acceptedQuestGame.dynamicQuests,
    'accepted quest game must return dynamicQuests',
  );
  assert.ok(
    expectJsonArray(acceptedQuestState.activeQuestIds, 'dynamicQuests must return activeQuestIds')
      .includes('e2e-restore-sigil'),
    'accepted quest must become active',
  );
  const goldBeforeQuestReward = expectNumberField(
    expectJsonObject(acceptedQuestGame.player, 'accepted quest game must return player'),
    'gold',
    'accepted quest player must return gold',
  );

  const completeQuestOperationId = await beginOperation(auth, 18);
  await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 19,
    method: 'tools/call',
    params: {
      name: 'roll_check',
      arguments: {
        operation_id: completeQuestOperationId,
        ...checkContext(acceptedQuest.save),
        action: 'Restore the damaged gate sigil',
        actor: 'E2E Mira',
        ability: 'INT(Arcana)',
        advantage: 'normal',
        dc: 12,
        modifier: 3,
        stakes: 'Stabilize the damaged sigil before the gate collapses.',
        secret: false,
      },
    },
  });
  const completedQuest = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 21,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: completeQuestOperationId,
        resolution: {
          type: 'adventure',
          narrative: 'The restored sigil steadies and the ruined gate stops trembling.',
          choices: ['Inspect the restored sigil', 'Help the wounded courier', 'Secure the gate'],
          flags: ['e2e-sigil-restored'],
          items: [{ itemId: 'healing-potion', quantity: 1 }],
        },
      },
    },
  });
  const completedQuestContent = expectJsonObject(
    expectJsonObject(completedQuest.result, 'completed quest commit must return result').structuredContent,
    'completed quest commit must return structuredContent',
  );
  assert.equal(completedQuestContent.committed, true);
  const completedQuestSave = expectJsonObject(completedQuestContent.save, 'completed quest commit must return save');
  const completedQuestGame = expectJsonObject(completedQuestSave.game, 'completed quest save must return game');
  const completedQuestState = expectJsonObject(
    completedQuestGame.dynamicQuests,
    'completed quest game must return dynamicQuests',
  );
  assert.ok(
    expectJsonArray(completedQuestState.completedQuestIds, 'dynamicQuests must return completedQuestIds')
      .includes('e2e-restore-sigil'),
    'quest must auto-complete after its Engine flag condition is satisfied',
  );
  assert.equal(
    expectNumberField(
      expectJsonObject(completedQuestGame.player, 'completed quest game must return player'),
      'gold',
      'completed quest player must return gold',
    ),
    goldBeforeQuestReward + 35,
    'quest completion must atomically grant the configured gold reward',
  );
  console.log('[e2e-cloud] MCP inventory, quest acceptance, completion, and rewards succeeded');

  const memoryOperationId = await beginOperation(auth, 22);
  await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 23,
    method: 'tools/call',
    params: {
      name: 'anify_memory_remember',
      arguments: {
        operation_id: memoryOperationId,
        character: 'Lynn',
        memory: 'Cloud E2E Mira likes quiet tea.',
        source: 'cloud-e2e',
      },
    },
  });
  const searched = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 24,
    method: 'tools/call',
    params: {
      name: 'anify_memory_search',
      arguments: {
        character: 'Lynn',
        query: 'quiet tea',
      },
    },
  });
  const searchedContent = expectJsonObject(
    expectJsonObject(searched.result, 'anify_memory_search must return result').structuredContent,
    'anify_memory_search must return structuredContent',
  );
  const memories = expectJsonArray(searchedContent.memories, 'anify_memory_search must return memories');
  assert.ok(memories.length > 0, 'anify_memory_search must find remembered memory');
  console.log('[e2e-cloud] MCP character memory succeeded');

  const battleOperationId = await beginOperation(auth, 25);
  const battleAction = 'Attack the corrupted forest wolf';
  const battleCheck = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 26,
    method: 'tools/call',
    params: {
      name: 'roll_check',
      arguments: {
        operation_id: battleOperationId,
        ...checkContext(completedQuestContent.save),
        action: battleAction,
        actor: 'E2E Mira',
        ability: 'STR(Athletics)',
        advantage: 'normal',
        dc: 12,
        modifier: 3,
        stakes: 'Commit to the fight before the wolf breaks through the gate.',
        secret: false,
      },
    },
  });
  expectJsonObject(
    expectJsonObject(battleCheck.result, 'battle roll_check must return result').structuredContent,
    'battle roll_check must return structuredContent',
  );
  const battleResolvedContent = expectJsonObject(
    expectJsonObject(battleCheck.result, 'battle action resolution must return result').structuredContent,
    'battle action resolution must return structuredContent',
  );
  assert.equal(
    expectStringField(battleResolvedContent, 'actionKind', 'battle action must be classified'),
    'combat',
  );
  const battleCommitted = await postMcp(auth.token, {
    jsonrpc: '2.0',
    id: 28,
    method: 'tools/call',
    params: {
      name: 'anify_apply_gm_resolution',
      arguments: {
        operation_id: battleOperationId,
        resolution: {
          type: 'adventure',
          narrative: 'The corrupted forest wolf surges through the gate and the party commits to battle.',
          choices: [],
          battle: { enemyId: 'corrupted-forest-wolf' },
        },
      },
    },
  });
  const battleCommittedContent = expectJsonObject(
    expectJsonObject(battleCommitted.result, 'battle commit must return result').structuredContent,
    'battle commit must return structuredContent',
  );
  const battleCommittedSave = expectJsonObject(
    battleCommittedContent.save,
    'battle commit must return save',
  );
  const battleCommittedGame = expectJsonObject(
    battleCommittedSave.game,
    'battle commit save must return game',
  );
  const battleState = expectJsonObject(
    battleCommittedGame.battleState,
    'combat resolution must create canonical battle state',
  );
  assert.ok(
    expectJsonArray(battleState.enemies, 'battle state must return enemies').some((entry) => (
      expectJsonObject(entry, 'battle enemy must be an object').id === 'corrupted-forest-wolf'
    )),
    'combat resolution must start the requested corrupted forest wolf battle',
  );
  console.log('[e2e-cloud] MCP canonical battle commit succeeded');
}

async function main(): Promise<void> {
  console.log(`[e2e-cloud] base URL: ${baseUrl}`);
  console.log(`[e2e-cloud] world: ${worldId}`);

  await waitForHealth();

  const worlds = await fetchJson('/api/v1/worlds');
  const worldList = expectJsonArray(worlds.data, '/api/v1/worlds must return an array');
  assert.ok(worldList.some((entry) => (
    entry
    && typeof entry === 'object'
    && !Array.isArray(entry)
    && entry.id === worldId
  )), `world "${worldId}" must exist in /api/v1/worlds`);
  console.log(`[e2e-cloud] worlds index contains ${worldId}`);

  const worldSummary = await fetchJson(`/api/v1/worlds/${worldId}`);
  const worldSummaryData = expectJsonObject(worldSummary.data, '/api/v1/worlds/:worldId must return an object');
  assert.equal(expectStringField(worldSummaryData, 'id', '/api/v1/worlds/:worldId must return id'), worldId);
  console.log(`[e2e-cloud] world metadata endpoint is reachable`);

  const worldMetadata = await fetchJson(`/api/v1/worlds/${worldId}/metadata`);
  const worldMetadataData = expectJsonObject(
    worldMetadata.data,
    '/api/v1/worlds/:worldId/metadata must return an object',
  );
  expectJsonObject(worldMetadataData.world, '/api/v1/worlds/:worldId/metadata must return world');
  console.log(`[e2e-cloud] world full metadata endpoint is reachable`);

  const auth = await resolveAuthContext();
  console.log(`[e2e-cloud] auth mode: ${auth.mode}`);

  await assertMcpRequiresAuth();
  await assertMcpContract(auth);

  console.log('[e2e-cloud] smoke test completed successfully');
}

main().catch((error) => {
  const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
  console.error(`[e2e-cloud] FAILED\n${message}`);
  process.exit(1);
});
