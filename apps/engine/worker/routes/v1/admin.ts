import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { authMiddleware, bearerToken, type AuthPayload } from '../../auth.ts';
import { canonicalSaveEnvelope, parseCanonicalSaveReplacement } from '../../canonical-save.ts';
import { readUserState, requireIdempotencyKey, runOperationStage, StateConflict } from '../../operation-store.ts';
import { projectPlayerRecord } from '../../player-projection.ts';

const app = new Hono<{ Bindings: Env; Variables: { auth: AuthPayload } }>();

app.use('*', async (c, next) => {
  if (c.env.ENVIRONMENT !== 'preview' && c.env.ENVIRONMENT !== 'development') return c.json({ error: 'not_found' }, 404);
  await next();
});
app.use('*', async (c, next) => {
  if (c.env.ANIFY_E2E_AUTH_TOKEN && bearerToken(c.req.header('Authorization')) === c.env.ANIFY_E2E_AUTH_TOKEN) return c.json({ error: 'admin_requires_firebase_auth' }, 403);
  await next();
});
app.use('*', authMiddleware);
app.use('/players/:uid/save', async (c, next) => {
  const uid = c.req.param('uid');
  if (!uid || uid.length > 128 || /[\x00-\x1f\x7f]/u.test(uid)) return c.json({ error: 'invalid_player_uid' }, 400);
  if (!c.env.STUDIO_ADMIN_ACCESS) return c.json({ error: 'admin_access_unavailable' }, 503);
  try {
    const url = new URL('https://studio.internal/player-save-access');
    url.searchParams.set('actorUid', c.var.auth.uid);
    url.searchParams.set('playerUid', uid);
    const access = await c.env.STUDIO_ADMIN_ACCESS.fetch(url.toString());
    if (access.status === 403) return c.json({ error: 'admin_test_player_access_required' }, 403);
    if (access.status !== 204) return c.json({ error: 'admin_access_unavailable' }, 503);
  } catch {
    return c.json({ error: 'admin_access_unavailable' }, 503);
  }
  await next();
});

app.get('/players/:uid/save', async (c) => {
  const state = await readUserState(c.env.USER_STATE, c.req.param('uid'));
  return c.json({ ...canonicalSaveEnvelope(state.save ? projectPlayerRecord(state.save) : null), version: state.version });
});

app.put('/players/:uid/save', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || !('record' in body) || !('expectedVersion' in body)
    || typeof body.expectedVersion !== 'number' || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) {
    return c.json({ error: 'invalid_save_replacement' }, 400);
  }
  const parsed = parseCanonicalSaveReplacement(body.record, c.req.param('uid'));
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);
  let operationId: string;
  try { operationId = requireIdempotencyKey(c.req.header('Idempotency-Key') ?? null); }
  catch { return c.json({ error: 'invalid_idempotency_key' }, 400); }
  const expectedVersion = body.expectedVersion;
  const response = await runOperationStage({
    namespace: c.env.USER_STATE,
    uid: c.req.param('uid'),
    operationId,
    stage: `admin-save-replace:${c.var.auth.uid}`,
    arguments: { actorUid: c.var.auth.uid, expectedVersion, record: parsed.record },
    execute: async (state) => {
      if (state.version !== expectedVersion) throw new HTTPException(409, { message: 'save_version_conflict' });
      // An edit replaces the active save's progress, never which world or companion it belongs to.
      if (JSON.stringify(parsed.record.game.companion) !== JSON.stringify(state.save?.game.companion)
        || (state.active && parsed.record.game.worldId !== state.active.worldId)) {
        throw new HTTPException(409, { message: 'save_slot_mismatch' });
      }
      const record = structuredClone(parsed.record);
      const now = new Date().toISOString();
      record.game.lastSaved = now;
      record.updated_at = now;
      // Build the projection before committing so malformed nested state cannot
      // persist when the response itself cannot be produced.
      const projected = projectPlayerRecord(record);
      state.save = record;
      state.pending = null;
      return { ...canonicalSaveEnvelope(projected), version: state.version + 1 };
    },
  });
  return c.json(response);
});

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  if (error instanceof StateConflict) return c.json({ error: error.code }, 409);
  console.error('[admin-save] request failed', { actorUid: c.var.auth?.uid, method: c.req.method });
  return c.json({ error: 'admin_save_failed' }, 500);
});

export default app;
