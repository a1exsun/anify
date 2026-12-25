// Player directory and launch of published games. Studio owns the games, Engine owns who may play.

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { authMiddleware, bearerToken, type AuthPayload } from '../auth.ts';
import { readUserState } from '../operation-store.ts';
import type { UserStateSnapshot } from '../user-state-do.ts';

interface PublishedGame {
  title: string;
  sha256: string;
}

type GameContext = {
  Bindings: Env & { GAME_STUDIO?: GameStudio; GAME_ORIGIN?: string };
  Variables: { auth: AuthPayload; games: { studio: GameStudio; origin: string } };
};

const REALITY_WORLD_ID = 'anthromyth';
const STUDIO_TIMEOUT_MS = 5_000;
const POINT_ID = /^game:[0-9a-f]{32}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const GAME_ORIGIN = /^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1))(?::\d+)?$/;
// Studio's player ticket: /player/<uploadId>.<launchId>.<epoch>.<expiry>.<signature>/<sha256>/index.html
const ENTRY_PATH = /^\/player\/([0-9a-f]{32})\.([0-9a-f-]{36})\.[1-9][0-9]{0,14}\.([0-9]{10})\.[A-Za-z0-9_-]{43}\/([0-9a-f]{64})\/index\.html$/;
// One hour, plus a minute so that a slow Engine clock cannot refuse a new ticket. The game origin enforces expiry.
const MAX_TICKET_SECONDS = 60 * 60 + 60;

const app = new Hono<GameContext>().basePath('/api/game-points');

app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  // Preview enables a shared synthetic token; it must never open games.
  if (c.env.ANIFY_E2E_AUTH_TOKEN && bearerToken(c.req.header('Authorization')) === c.env.ANIFY_E2E_AUTH_TOKEN) {
    return c.json({ error: 'game_requires_firebase_auth' }, 403);
  }
  await next();
});
app.use('*', authMiddleware);
app.use('*', async (c, next) => {
  const { GAME_STUDIO: studio, GAME_ORIGIN: origin } = c.env;
  if (!studio || !origin || !GAME_ORIGIN.test(origin)) return c.json({ error: 'games_unavailable' }, 503);
  c.set('games', { studio, origin });
  await next();
});
// Only the error name is logged: upstream messages may carry a signed URL.
app.onError((error, c) => {
  console.error('[game-points] request failed', { method: c.req.method, error: error.name });
  return c.json({ error: 'games_unavailable' }, 503, { 'Cache-Control': 'no-store' });
});

/**
 * Returns the state version while the reality save is idle in town or waiting for a choice, otherwise null.
 * Anything this does not recognise, including new snapshot fields, is refused.
 */
async function explorationVersion(env: Env, uid: string): Promise<number | null> {
  const world = await new KvDataProvider(env.WORLD_DATA).findWorld(REALITY_WORLD_ID);
  // Read last, so that no later await can make this snapshot stale.
  const snapshot: UserStateSnapshot & { active?: unknown; worldRevision?: unknown } = await readUserState(env.USER_STATE, uid);
  const { version, save, pending, active, worldRevision = null, ...unknown } = snapshot;
  // A missing `active` means the state object cannot rule out an activity, so only null passes.
  // `worldRevision` belongs to an activity and is null in reality.
  if (active !== null || worldRevision !== null || pending !== null || !save
    || Object.keys(unknown).length > 0 || !Number.isSafeInteger(version)) return null;
  const { game } = save;
  const area = world?.areas.find(({ id }) => id === game.currentAreaId);
  if (save.schema_version !== 'anify-save-v2' || save.slot !== 'GM' || save.uid !== uid
    || save.profile.isInitialized !== true || game.worldId !== REALITY_WORLD_ID || game.companion
    || game.battleState !== null || game.pendingAdventureOriginAreaId !== null) return null;
  const node = game.resumeCheckpoint.stateNode;
  const adventure = game.adventure;
  if (adventure === null) return node === 'town' && area?.type === 'town' ? version : null;
  // Returning to the apartment does not mutate the adventure. Only a settled choice
  // permits play, and the original return town must still exist in this publication.
  return node === 'adventure.await_choice' && adventure?.phase === 'active'
    && typeof adventure.sessionId === 'string' && adventure.sessionId.length > 0
    && area?.type === 'adventure' && area.id === adventure.areaId && area.unlocked === true
    && world?.areas.some((town) => town.id === adventure.returnTownAreaId && town.type === 'town')
    ? version : null;
}

async function withinTimeout<T>(call: Promise<T>): Promise<T> {
  let timer: number | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Studio timed out')), STUDIO_TIMEOUT_MS);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function publishedGames(studio: GameStudio): Promise<Map<string, PublishedGame>> {
  const entries = await withinTimeout(studio.listPublished());
  if (!Array.isArray(entries)) throw new Error('Invalid game directory');
  const games = new Map<string, PublishedGame>();
  for (const entry of entries as Array<Record<string, unknown> | null>) {
    if (
      typeof entry?.pointId !== 'string' || !POINT_ID.test(entry.pointId) || games.has(entry.pointId)
      || entry.kind !== 'game'
      || typeof entry.title !== 'string' || !entry.title.trim()
      || typeof entry.sha256 !== 'string' || !SHA256.test(entry.sha256)
    ) throw new Error('Invalid game directory');
    games.set(entry.pointId, { title: entry.title, sha256: entry.sha256 });
  }
  return games;
}

/** Accepts only the current ticket of exactly this launch and package on the configured game origin. */
function checkedEntryUrl(
  launch: unknown,
  origin: string,
  expected: { pointId: string; sha256: string; launchId: string },
): string {
  const entryUrl = (launch as { entryUrl?: unknown }).entryUrl;
  if (typeof entryUrl === 'string' && entryUrl.startsWith(`${origin}/`)) {
    const [, uploadId, launchId, expiry, sha256] = ENTRY_PATH.exec(entryUrl.slice(origin.length)) ?? [];
    const secondsLeft = Number(expiry) - Date.now() / 1000;
    if (
      `game:${uploadId}` === expected.pointId
      && launchId === expected.launchId
      && sha256 === expected.sha256
      && secondsLeft > 0 && secondsLeft <= MAX_TICKET_SECONDS
    ) return entryUrl;
  }
  throw new Error('Invalid game launch');
}

app.get('/', async (c) => {
  const { uid } = c.var.auth;
  const version = await explorationVersion(c.env, uid);
  if (version === null) return c.json({ error: 'not_exploring' }, 409);
  const games = await publishedGames(c.var.games.studio);
  if (await explorationVersion(c.env, uid) !== version) return c.json({ error: 'state_changed' }, 409);
  return c.json({ points: [...games].map(([pointId, { title }]) => ({ pointId, kind: 'game', title })) });
});

app.post(
  '/launch',
  bodyLimit({ maxSize: 1024, onError: (c) => c.json({ error: 'request_too_large' }, 413) }),
  async (c) => {
    if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return c.json({ error: 'json_required' }, 415);
    }
    const body = await c.req.json<{ pointId?: unknown } | null>().catch(() => null);
    const pointId = body?.pointId;
    if (typeof pointId !== 'string' || !POINT_ID.test(pointId) || Object.keys(body!).length !== 1) {
      return c.json({ error: 'invalid_launch_request' }, 400);
    }

    const { uid } = c.var.auth;
    const { studio, origin } = c.var.games;
    const version = await explorationVersion(c.env, uid);
    if (version === null) return c.json({ error: 'not_exploring' }, 409);
    const game = (await publishedGames(studio)).get(pointId);
    if (!game) return c.json({ error: 'game_not_found' }, 404);
    // The directory RPC can outlive a switch to an adventure. Check before asking Studio to sign.
    if (await explorationVersion(c.env, uid) !== version) return c.json({ error: 'state_changed' }, 409);
    const ticket = { pointId, sha256: game.sha256, launchId: crypto.randomUUID() };
    const launch = await withinTimeout(studio.launchPublished(ticket));
    if (launch === null) return c.json({ error: 'game_not_found' }, 404);
    const entryUrl = checkedEntryUrl(launch, origin, ticket);
    // The URL is withheld when anything changed the player while Studio was working.
    if (await explorationVersion(c.env, uid) !== version) return c.json({ error: 'state_changed' }, 409);
    return c.json({ entryUrl });
  },
);

export default app;
