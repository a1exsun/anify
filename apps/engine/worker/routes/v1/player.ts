// Canonical authenticated player save and deterministic action API.

import { Hono, type Context } from 'hono';
import { authMiddleware, type AuthPayload } from '../../auth.ts';
import { KvDataProvider, PublishedWorldNotFound } from '../../../src/adapters/server/KvDataProvider.ts';
import { enterAdventureSlot, leaveAdventureSlot, NotAvailable } from '../../adventure-slots.ts';
import {
  canonicalSaveEnvelope,
} from '../../canonical-save.ts';
import { listMediaBookmarks, setMediaBookmark } from '../../media-bookmarks.ts';
import {
  dispatchCanonicalGameAction,
  initializeCanonicalGame,
  loadCanonicalWorld,
  REALITY_WORLD_ID,
  startCanonicalAdventure,
} from '../../game-runtime.ts';
import {
  readCompanions,
  readUserState,
  withUserStateStub,
  requireIdempotencyKey,
  runOperationStage,
  StateConflict,
} from '../../operation-store.ts';
import { projectPlayerGame, projectPlayerRecord } from '../../player-projection.ts';
import type { AdventureSlot, UserStateSnapshot } from '../../user-state-do.ts';

type PlayerEnv = { Bindings: Env; Variables: { auth: AuthPayload } };
type PlayerContext = Context<PlayerEnv>;

const app = new Hono<PlayerEnv>();

app.use('*', authMiddleware);
app.onError((error, c) => {
  if (error instanceof StateConflict) return c.json({ error: error.code }, 409);
  if (error instanceof PublishedWorldNotFound) return c.json({ error: 'world_not_available' }, 404);
  if (error instanceof NotAvailable) return c.json({ error: error.code }, 404);
  console.error('[player-api] unhandled request error', {
    method: c.req.method,
    path: c.req.path,
    uid: c.var.auth?.uid ?? null,
    error: error instanceof Error ? error.message : String(error),
  });
  return c.json({ error: 'internal_error' }, 500);
});

// Never infer progress by starting or loading a game. Old adventures, including battles,
// keep their exact session, turn log, thread and return town.
async function painting(state: UserStateSnapshot, uid: string, provider: KvDataProvider) {
  const { save } = state;
  if (state.active !== null || state.worldRevision !== null || !save || save.uid !== uid
    || save.schema_version !== 'anify-save-v2' || save.slot !== 'GM' || !save.profile.isInitialized
    || save.game.companion || save.game.worldId !== REALITY_WORLD_ID) return 'unavailable';
  const { game } = save;
  if (game.adventure || game.battleState || game.pendingAdventureOriginAreaId) return 'resume';
  if (state.pending !== null || game.adventure !== null || game.battleState !== null
    || game.pendingAdventureOriginAreaId !== null || game.resumeCheckpoint.stateNode !== 'town') return 'unavailable';
  const published = await provider.findEnterableWorld(REALITY_WORLD_ID, game.language);
  const intro = published?.world.world.campaignZero;
  if (!intro) return 'unavailable';
  if (game.narrative.adventureProgress[intro.areaId]?.completed) return 'completed';
  return game.currentAreaId === intro.originAreaId ? 'available' : 'unavailable';
}

async function currentSave(c: PlayerContext) {
  const state = await readUserState(c.env.USER_STATE, c.var.auth.uid);
  c.header('Cache-Control', 'private, no-store');
  if (!state.save) return c.json(canonicalSaveEnvelope(null));
  // A publication outage must not hide the player's existing save.
  const prologue = await painting(state, c.var.auth.uid, new KvDataProvider(c.env.WORLD_DATA)).catch(() => 'unavailable');
  return c.json({ ...canonicalSaveEnvelope(projectPlayerRecord(state.save)), pending: state.pending !== null, prologue });
}

app.post('/prologue', async (c) => {
  const body = await c.req.json<{ active?: unknown }>().catch(() => null);
  if (body?.active !== null || Object.keys(body).length !== 1) return c.json({ error: 'invalid_active' }, 400);
  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  const uid = c.var.auth.uid;
  await runOperationStage({
    namespace: c.env.USER_STATE, uid, operationId, stage: 'browser-prologue', arguments: body,
    expectedActive: null,
    shouldCommit: (started) => started === true,
    execute: async (state) => {
      const provider = new KvDataProvider(c.env.WORLD_DATA);
      const status = await painting(state, uid, provider);
      if (status === 'resume') return false;
      if (status !== 'available' || !state.save) throw new StateConflict('prologue_unavailable', 'No prologue is available.');
      // Reuse the same cached publication for the gate and the transition.
      const world = await provider.loadWorld(REALITY_WORLD_ID, state.save.game.language);
      const result = await startCanonicalAdventure({
        provider, record: state.save, areaId: world.world.campaignZero!.areaId, gmThreadId: null,
      });
      if (!result.success || !state.save.game.adventure?.campaignZero) {
        throw new StateConflict('prologue_unavailable', 'The prologue could not start.');
      }
      return true;
    },
  });
  // An old receipt must never send the client back to the opening.
  return currentSave(c);
});

// GET /save — fetch current player save
app.get('/save', async (c) => {
  try {
    return await currentSave(c);
  } catch (error) {
    console.error('[player-api] canonical save read failed', {
      uid: c.var.auth.uid,
      error: error instanceof Error ? error.message : String(error),
    });
    return c.json({ error: 'save_read_failed' }, 503);
  }
});

// POST /save — create the player's only reality save; replacing one takes an explicit DELETE first
// Body shape (from anify-web/src/routes/landing.tsx):
//   { name: string, worldId?: string, language?: 'en' | 'zh' }
// Other worlds are entered with a companion through /adventure/enter.
app.post('/save', async (c) => {
  let body: { name?: string; worldId?: string; language?: 'en' | 'zh' } = {};
  try {
    body = await c.req.json() as typeof body;
  } catch {
    return c.json({ error: 'invalid_json_body' }, 400);
  }
  const name = body.name?.trim() ?? '';
  if (!name || name.length > 20) {
    return c.json({ error: 'invalid_name' }, 400);
  }
  const worldId = body.worldId ?? REALITY_WORLD_ID;
  const language: 'en' | 'zh' = body.language === 'en' ? 'en' : 'zh';
  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  const envelope = await runOperationStage({
    namespace: c.env.USER_STATE,
    uid: c.var.auth.uid,
    operationId,
    stage: 'browser-save-initialize',
    arguments: body,
    expectedActive: null,
    execute: async (state) => {
      if (state.save) throw new StateConflict('save_already_initialized', 'A reality save already exists; reset it explicitly before creating another.');
      if (worldId !== REALITY_WORLD_ID) throw new StateConflict('world_switch_requires_enter', 'Reality exists only in the default world.');
      const provider = new KvDataProvider(c.env.WORLD_DATA);
      if (!await provider.findEnterableWorld(worldId)) throw new NotAvailable('world_not_available');
      const record = await initializeCanonicalGame({
        provider,
        uid: c.var.auth.uid,
        worldId,
        language,
        profile: { name, profession: '', gender: '', other: '' },
      });
      state.save = record;
      state.pending = null;
      const prologue = await painting(state, c.var.auth.uid, provider);
      return { ...canonicalSaveEnvelope(projectPlayerRecord(record)), pending: false, prologue };
    },
  });
  return c.json(envelope);
});

// DELETE /save — clear all canonical user state (frontend settings.tsx uses this method)
app.delete('/save', async (c) => {
  return clearCanonicalUserState(c);
});

app.post('/action', async (c) => {
  const body = await c.req.json<{ command?: string; active?: unknown }>().catch(() => null);
  if (!body) return c.json({ error: 'invalid_json_body' }, 400);
  const expectedActive = parseActive(body.active);
  if (expectedActive === undefined) return c.json({ error: 'invalid_active' }, 400);
  const command = body.command?.trim() ?? '';
  if (!command) return c.json({ error: 'missing_command' }, 400);

  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  const response = await runOperationStage({
    namespace: c.env.USER_STATE,
    uid: c.var.auth.uid,
    operationId,
    stage: 'browser-game-action',
    arguments: body,
    expectedActive,
    execute: async (state) => {
      const record = state.save;
      if (!record) {
        return {
          success: false,
          message: 'Canonical save is not initialized.',
          stateChanged: false,
          data: { errorCode: 'E_SAVE_NOT_INITIALIZED' },
        };
      }
      const result = await dispatchCanonicalGameAction({
        worldData: c.env.WORLD_DATA,
        record,
        command,
      });
      state.save = record;
      return {
        ...result,
        data: {
          ...result.data,
          record: projectPlayerRecord(record),
          save: projectPlayerGame(record.game),
        },
      };
    },
  });
  if (!response.success) return c.json(response, 409);
  return c.json(response);
});

app.post('/world', async (c) => {
  const body = await c.req.json<{ worldId?: string; language?: 'en' | 'zh'; active?: unknown }>().catch(() => null);
  if (!body) return c.json({ error: 'invalid_json_body' }, 400);
  const expectedActive = parseActive(body.active);
  if (expectedActive === undefined) return c.json({ error: 'invalid_active' }, 400);
  const worldId = body.worldId?.trim() ?? '';
  if (!worldId) return c.json({ error: 'missing_world_id' }, 400);

  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  const response = await runOperationStage({
    namespace: c.env.USER_STATE,
    uid: c.var.auth.uid,
    operationId,
    stage: 'browser-world-load',
    arguments: body,
    expectedActive,
    execute: async (state) => {
      const record = state.save;
      if (!record) {
        return {
          success: false,
          message: 'Canonical save is not initialized.',
          stateChanged: false,
          data: { errorCode: 'E_SAVE_NOT_INITIALIZED' },
        };
      }
      if (record.game.worldId !== worldId) {
        throw new StateConflict('world_switch_requires_enter', 'Another world never replaces an existing save.');
      }
      if (!await new KvDataProvider(c.env.WORLD_DATA).findEnterableWorld(worldId)) throw new NotAvailable('world_not_available');
      const result = await loadCanonicalWorld({
        worldData: c.env.WORLD_DATA,
        record,
        language: body.language === 'en' ? 'en' : 'zh',
      });
      state.save = record;
      return {
        ...result,
        data: {
          ...result.data,
          record: projectPlayerRecord(record),
          save: projectPlayerGame(record.game),
          sessionState: 'resumed',
          worldLoaded: worldId,
        },
      };
    },
  });
  if (!response.success) return c.json(response, 409);
  return c.json(response);
});

app.get('/companions', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  return c.json(await readCompanions(c.env.USER_STATE, c.var.auth.uid));
});

app.post('/companions', async (c) => {
  const body = await c.req.json<{ name?: unknown; description?: unknown } | null>().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (!name || name.length > 40 || !description || description.length > 500) return c.json({ error: 'invalid_companion' }, 400);
  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  return c.json(await runOperationStage({
    namespace: c.env.USER_STATE,
    uid: c.var.auth.uid,
    operationId,
    stage: 'companion-create',
    scope: 'account',
    arguments: { name, description },
    execute: async (state) => {
      const companion = { id: `companion-${crypto.randomUUID()}`, name, description };
      state.addCompanion(companion);
      return { companion };
    },
  }));
});

app.post('/adventure/:action{enter|leave}', async (c) => {
  const body = await c.req.json<{ language?: unknown } | null>().catch(() => null);
  const slot = parseActive(body);
  const language = body?.language;
  const entering = c.req.param('action') === 'enter';
  if (!slot || (entering && language !== 'zh' && language !== 'en')) return c.json({ error: 'invalid_adventure' }, 400);
  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  const request = { namespace: c.env.USER_STATE, worldData: c.env.WORLD_DATA, uid: c.var.auth.uid, operationId, slot };
  return c.json(entering
    ? await enterAdventureSlot({ ...request, language: language as 'zh' | 'en' })
    : await leaveAdventureSlot(request));
});

app.use('/media-bookmarks', async (c, next) => {
  if (!c.env.ADVENTURE_MEDIA || (c.env.ANIFY_MEDIA_SIGNING_KEY?.length ?? 0) < 32) return c.json({ error: 'media_unavailable' }, 503);
  c.header('Cache-Control', 'private, no-store');
  await next();
});

app.get('/media-bookmarks', async (c) => c.json(await listMediaBookmarks(c.env, c.var.auth.uid, new URL(c.req.url).origin)));

app.post('/media-bookmarks', async (c) => {
  const body = await c.req.json<Record<string, unknown> | null>().catch(() => null);
  // Titles, links and ownership come from the task, so any other field is refused instead of ignored.
  if (!body || typeof body !== 'object' || Object.keys(body).some((key) => !['active', 'sourceSessionId', 'taskId', 'saved'].includes(key))) {
    return c.json({ error: 'invalid_media_bookmark' }, 400);
  }
  const active = body.active === undefined ? undefined : parseActive(body.active);
  if (active === undefined) return c.json({ error: 'invalid_active' }, 400);
  const { sourceSessionId, taskId, saved } = body;
  if (typeof sourceSessionId !== 'string' || !sourceSessionId || sourceSessionId.length > 200
    || typeof taskId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(taskId) || typeof saved !== 'boolean') {
    return c.json({ error: 'invalid_media_bookmark' }, 400);
  }
  const operationId = requestIdempotencyKey(c.req.header('Idempotency-Key'));
  if (!operationId) return c.json({ error: 'invalid_idempotency_key' }, 400);
  return c.json(await setMediaBookmark(c.env, c.var.auth.uid, operationId, { active, sourceSessionId, taskId, saved }));
});

/** The save a request was made for; a missing value means reality and undefined means malformed. */
function parseActive(value: unknown): AdventureSlot | null | undefined {
  if (value === undefined || value === null) return null;
  const { worldId, companionId } = value as Partial<AdventureSlot>;
  return typeof worldId === 'string' && worldId && typeof companionId === 'string' && companionId
    ? { worldId, companionId }
    : undefined;
}

function requestIdempotencyKey(value: string | undefined): string | null {
  try {
    return requireIdempotencyKey(value ?? null);
  } catch {
    return null;
  }
}

async function clearCanonicalUserState(c: PlayerContext) {
  if (!requestIdempotencyKey(c.req.header('Idempotency-Key'))) {
    return c.json({ error: 'invalid_idempotency_key' }, 400);
  }
  await withUserStateStub(c.env.USER_STATE, c.var.auth.uid, (stub) => stub.clearUserData());
  return c.json(canonicalSaveEnvelope(null));
}

export default app;
