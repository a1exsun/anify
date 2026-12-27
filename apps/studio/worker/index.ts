import { createEmptyWorldSource, type WorldSource } from '@anify/module-contract/check'
import { Hono } from 'hono'
import { authMiddleware, type StudioWorkerContext } from './auth.ts'
import { worldKey } from '@anify/module-contract/publish-world'
import { moduleIssues } from '@anify/module-contract/modules'
import {
  ContentValidationError,
  validateWorldSource,
  worldName,
} from './content-contract.ts'
import { validateStackableItems } from './stackable-items.ts'
import { isStudioAdmin } from './admin-access.ts'
import { gameRoutes } from './game-packages/routes.ts'
import { mcp } from './modules/mcp.ts'
import { KEY, rooms, worlds } from './modules/phone.ts'
import { pushes } from './modules/publisher.ts'
import { offer, worldFiles } from './modules/submit.ts'
import { LICENCE } from './modules/tools.ts'
import type { ModulesEnv } from './modules/github.ts'

type WorldRow = {
  id: string
  owner_uid: string
  display_name: string
  current_revision: number
  created_at: string
  updated_at: string
  role?: 'editor' | 'owner'
}

type Access = { role: 'editor' | 'owner'; world: WorldRow }

const app = new Hono<StudioWorkerContext>()

function allowedOrigin(
  origin: string | undefined,
  env: { CORS_ORIGIN: string }
): string | null {
  if (!origin) return null
  const allowed = env.CORS_ORIGIN.split(',').map((item) => item.trim())
  return allowed.includes(origin) ? origin : null
}

// Before the rule below, because any origin may use these addresses.
// Whoever has the key can change the draft and run code in its page, so that is only on the isolated origin.
app.all(`/:kind{room|world}${KEY}/*`, (c) => c.json({ error: 'Not found' }, 404))
app.route('/room', rooms)
app.route('/world', worlds)

app.use('*', async (c, next) => {
  const origin = allowedOrigin(c.req.header('Origin'), c.env)
  if (c.req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: origin
        ? {
            'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
            'Access-Control-Allow-Methods': 'DELETE, GET, OPTIONS, POST, PUT',
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Max-Age': '86400',
            Vary: 'Origin',
          }
        : undefined,
    })
  }
  await next()
  if (origin) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Vary', 'Origin')
  }
})

app.get('/health', async (c) => {
  // Deployment credentials cannot read D1, so the check of a deployment learns here which migrations are applied.
  const { results } = await c.env.CONTENT_DB.prepare('SELECT name FROM d1_migrations').all<{ name: string }>()
  return c.json({
    environment: c.env.ENVIRONMENT,
    version: c.env.CF_VERSION_METADATA?.tag,
    migrations: results.map(({ name }) => name),
  })
})
app.route('/mcp', mcp)
app.route('/github', pushes)
app.use('/api/*', authMiddleware)
app.route('/api', gameRoutes)

app.get('/api/session', async (c) => {
  const user = c.get('auth')
  const admin = await isStudioAdmin(c.env.CONTENT_DB, user.uid)
  const { GITHUB_APP_ID, GITHUB_APP_KEY } = c.env as ModulesEnv
  return c.json({ uid: user.uid, role: admin ? 'admin' : 'member', repository: Boolean(GITHUB_APP_ID && GITHUB_APP_KEY) })
})

app.use('/api/admin/*', async (c, next) => {
  if (c.env.ENVIRONMENT !== 'preview') return c.json({ error: 'Not found' }, 404)
  const user = c.get('auth')
  if (!(await isStudioAdmin(c.env.CONTENT_DB, user.uid))) {
    return c.json({ error: 'Admin access required' }, 403)
  }
  await next()
})

app.post('/api/admin/worlds/:worldId/members/:userId/promote', async (c) => {
  const actor = c.get('auth')
  const worldId = c.req.param('worldId')
  const userId = c.req.param('userId')
  const access = await accessFor(c.env.CONTENT_DB, worldId, actor.uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  if (userId === actor.uid) {
    return c.json({ error: 'You cannot promote yourself' }, 400)
  }
  const result = await c.env.CONTENT_DB.prepare(
    `UPDATE users SET role = 'admin', updated_at = CURRENT_TIMESTAMP
     WHERE uid = ?1 AND EXISTS (
       SELECT 1 FROM world_members
       WHERE world_id = ?2 AND user_uid = users.uid AND role = 'editor'
     )`
  )
    .bind(userId, worldId)
    .run()
  if (!result.meta.changes) {
    return c.json({ error: 'Editor not found' }, 404)
  }
  return c.body(null, 204)
})

app.on(['GET', 'PUT', 'POST'], '/api/admin/prompts/*', async (c) => {
  const url = new URL(c.req.url)
  url.pathname = '/api/v1/prompts/admin/' + url.pathname.slice('/api/admin/prompts/'.length)
  return c.env.ANIFY_ENGINE.fetch(new Request(url, c.req.raw))
})

app.get('/api/admin/test-players', async (c) => {
  const players = await c.env.CONTENT_DB
    .prepare('SELECT uid FROM admin_test_players ORDER BY uid')
    .all<{ uid: string }>()
  return c.json({ players: players.results })
})

app.on(['GET', 'PUT'], '/api/admin/players/:uid/save', async (c) => {
  const url = new URL(c.req.url)
  url.pathname = `/api/v1/admin/players/${encodeURIComponent(c.req.param('uid'))}/save`
  // Forward the original bearer; Engine independently verifies the actor and role.
  return c.env.ANIFY_ENGINE.fetch(new Request(url, c.req.raw))
})

async function accessFor(
  db: D1Database,
  worldId: string,
  uid: string
): Promise<Access | null> {
  const row = await db
    .prepare(
      `SELECT
         w.id,
         w.owner_uid,
         w.display_name,
         w.current_revision,
         w.created_at,
         w.updated_at,
         CASE WHEN w.owner_uid = ?2 THEN 'owner' ELSE wm.role END AS role
       FROM worlds w
       LEFT JOIN world_members wm
         ON wm.world_id = w.id AND wm.user_uid = ?2
       WHERE w.id = ?1 AND (w.owner_uid = ?2 OR wm.user_uid = ?2)`
    )
    .bind(worldId, uid)
    .first<WorldRow>()
  return row?.role ? { role: row.role, world: row } : null
}

function worldResponse(row: WorldRow, homeWorldId: string): Record<string, unknown> {
  return {
    id: row.id,
    name: row.display_name,
    ownerUid: row.owner_uid,
    role: row.role,
    currentRevision: row.current_revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isDefault: row.id === homeWorldId,
  }
}

app.get('/api/worlds', async (c) => {
  const { uid } = c.get('auth')
  const result = await c.env.CONTENT_DB.prepare(
    `SELECT DISTINCT
       w.id,
       w.owner_uid,
       w.display_name,
       w.current_revision,
       w.created_at,
       w.updated_at,
       CASE WHEN w.owner_uid = ?1 THEN 'owner' ELSE wm.role END AS role
     FROM worlds w
     LEFT JOIN world_members wm ON wm.world_id = w.id
     WHERE w.owner_uid = ?1 OR wm.user_uid = ?1
     ORDER BY w.updated_at DESC`
  )
    .bind(uid)
    .all<WorldRow>()
  return c.json({ worlds: result.results.map((row) => worldResponse(row, c.env.HOME_WORLD_ID)) })
})

const MAX_OWNED_WORLDS = 20
const MAX_WORLD_REVISIONS = 500

app.post('/api/worlds', async (c) => {
  const { uid } = c.get('auth')
  const body = await c.req.json<{ name?: unknown }>()
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) return c.json({ error: 'World name is required' }, 400)

  // The first world that an admin makes is the one players start in, so that a new installation needs no other setting.
  const { CONTENT_DB: db, HOME_WORLD_ID: home } = c.env
  const isHome = await isStudioAdmin(db, uid)
    && !await db.prepare('SELECT 1 FROM worlds WHERE id = ?').bind(home).first()
  const worldId = isHome ? home : crypto.randomUUID()
  const source = createEmptyWorldSource(worldId, name)
  await c.env.CONTENT_DB.batch([
    c.env.CONTENT_DB.prepare(
      `INSERT INTO worlds (
         id, owner_uid, display_name, current_revision, created_at, updated_at
       ) SELECT ?1, ?2, ?3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
       WHERE (SELECT COUNT(*) FROM worlds WHERE owner_uid = ?2) < ?4`
    ).bind(worldId, uid, name, MAX_OWNED_WORLDS),
    c.env.CONTENT_DB.prepare(
      `INSERT INTO world_revisions (
         world_id, revision, source_json, created_by, created_at
       ) SELECT id, 1, ?2, ?3, CURRENT_TIMESTAMP FROM worlds WHERE id = ?1`
    ).bind(worldId, JSON.stringify(source), uid),
  ])
  const access = await accessFor(c.env.CONTENT_DB, worldId, uid)
  if (!access)
    return c.json({ error: `You already own ${MAX_OWNED_WORLDS} worlds, which is the limit. Delete one to create another.` }, 403)
  return c.json({ world: worldResponse(access.world, c.env.HOME_WORLD_ID) }, 201)
})

app.delete('/api/worlds/:worldId', async (c) => {
  const worldId = c.req.param('worldId')
  if (worldId === c.env.HOME_WORLD_ID) {
    return c.json({ error: 'The Engine world cannot be deleted' }, 409)
  }
  const access = await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  if (access.role !== 'owner')
    return c.json({ error: 'Owner access required' }, 403)
  // What players have stays, because it comes from the repository.
  await c.env.CONTENT_DB.prepare('DELETE FROM worlds WHERE id = ?1').bind(worldId).run()
  return c.body(null, 204)
})

app.get('/api/worlds/:worldId/source', async (c) => {
  const worldId = c.req.param('worldId')
  const access = await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  const revision = await c.env.CONTENT_DB.prepare(
    `SELECT source_json, created_by, created_at
     FROM world_revisions
     WHERE world_id = ?1 AND revision = ?2`
  )
    .bind(worldId, access.world.current_revision)
    .first<{ source_json: string; created_by: string; created_at: string }>()
  if (!revision) return c.json({ error: 'Current revision not found' }, 500)
  return c.json({
    baseRevision: access.world.current_revision,
    source: JSON.parse(revision.source_json) as WorldSource,
    updatedAt: revision.created_at,
    updatedBy: revision.created_by,
  })
})

app.put('/api/worlds/:worldId/source', async (c) => {
  const worldId = c.req.param('worldId')
  const { uid } = c.get('auth')
  const access = await accessFor(c.env.CONTENT_DB, worldId, uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  const body = await c.req.json<{
    baseRevision?: unknown
    source?: unknown
  }>()
  if (!Number.isInteger(body.baseRevision) || Number(body.baseRevision) < 1) {
    return c.json({ error: 'baseRevision must be a positive integer' }, 400)
  }
  const baseRevision = Number(body.baseRevision)
  if (baseRevision !== access.world.current_revision) {
    return c.json(
      {
        error: 'World changed since it was loaded',
        currentRevision: access.world.current_revision,
      },
      409
    )
  }
  // Revisions count up from 1 and none is ever deleted. Not 409, which Studio shows as an edit conflict.
  if (baseRevision >= MAX_WORLD_REVISIONS)
    return c.json({ error: `Not saved: this world already has ${MAX_WORLD_REVISIONS} saved versions, which is the limit. It can still be submitted.` }, 403)

  const source = validateWorldSource(body.source, { worldId })
  const last = await revisionSource(c.env.CONTENT_DB, worldId, baseRevision)
  if (last) validateStackableItems(source, last)
  const nextRevision = baseRevision + 1
  const displayName = worldName(source)
  try {
    await c.env.CONTENT_DB.batch([
      c.env.CONTENT_DB.prepare(
        `INSERT INTO world_revisions (
           world_id, revision, source_json, created_by, created_at
         ) VALUES (?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)`
      ).bind(worldId, nextRevision, JSON.stringify(source), uid),
      c.env.CONTENT_DB.prepare(
        `UPDATE worlds
         SET current_revision = ?2,
             display_name = ?3,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?1 AND current_revision = ?4`
      ).bind(worldId, nextRevision, displayName, baseRevision),
    ])
  } catch (error) {
    const current = await c.env.CONTENT_DB.prepare(
      'SELECT current_revision FROM worlds WHERE id = ?1'
    ).bind(worldId).first<{ current_revision: number }>()
    if (current && current.current_revision !== baseRevision) {
      return c.json({ error: 'World changed while it was being saved' }, 409)
    }
    throw error
  }
  return c.json({ revision: nextRevision })
})

async function revisionSource(db: D1Database, worldId: string, revision: number | string): Promise<WorldSource | null> {
  const row = await db.prepare('SELECT source_json FROM world_revisions WHERE world_id = ?1 AND revision = ?2')
    .bind(worldId, revision).first<{ source_json: string }>()
  return row && JSON.parse(row.source_json) as WorldSource
}

app.get('/api/worlds/:worldId/revisions', async (c) => {
  const worldId = c.req.param('worldId')
  if (!(await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid))) return c.json({ error: 'World not found' }, 404)
  const { results } = await c.env.CONTENT_DB.prepare(
    'SELECT revision, created_at AS createdAt FROM world_revisions WHERE world_id = ?1 ORDER BY revision DESC'
  ).bind(worldId).all()
  return c.json({ revisions: results })
})

app.get('/api/worlds/:worldId/revisions/:revision', async (c) => {
  const worldId = c.req.param('worldId')
  if (!(await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid))) return c.json({ error: 'World not found' }, 404)
  const source = await revisionSource(c.env.CONTENT_DB, worldId, c.req.param('revision'))
  return source ? c.json({ source }) : c.json({ error: 'Revision not found' }, 404)
})

/** What players get now, in the form of a draft. */
app.get('/api/worlds/:worldId/published', async (c) => {
  const worldId = c.req.param('worldId')
  if (!(await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid))) return c.json({ error: 'World not found' }, 404)
  const published = await c.env.WORLD_DATA.get<WorldSource>(worldKey(worldId), 'json')
  if (!published) return c.json({ error: 'Players do not have this world yet' }, 404)
  const { schemaVersion, locales } = published
  return c.json({ source: { schemaVersion, worldId, locales } satisfies WorldSource })
})

app.post('/api/worlds/:worldId/submit', async (c) => {
  const worldId = c.req.param('worldId')
  const { uid } = c.get('auth')
  const access = await accessFor(c.env.CONTENT_DB, worldId, uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  // It puts the whole world under a public licence for good.
  if (access.role !== 'owner') return c.json({ error: 'Only the owner can submit a world' }, 403)
  const body = await c.req.json<{ expectedRevision?: unknown; licence?: unknown }>()
  if (body.licence !== LICENCE) return c.json({ error: `Agree to the licence ${LICENCE} first` }, 400)
  const { current_revision: revision } = access.world
  if (body.expectedRevision !== revision) return c.json({ error: 'The requested revision is no longer current' }, 409)

  const files = await worldFiles(c.env, (await revisionSource(c.env.CONTENT_DB, worldId, revision))!)
  const issues = moduleIssues('world', worldId, files)
  if (issues.length > 0) throw new ContentValidationError(issues)
  const result = await offer(c.env, uid, { kind: 'world', id: worldId, files }, true)
  if (!result) return c.json({ error: 'This Studio has no repository. Publish the world with the command publish-module.' }, 422)
  return 'refused' in result ? c.json({ error: result.refused }, 422) : c.json(result)
})

app.get('/api/worlds/:worldId/members', async (c) => {
  const worldId = c.req.param('worldId')
  const access = await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  const members = await c.env.CONTENT_DB.prepare(
    `SELECT wm.user_uid, wm.role, wm.created_at, u.email, u.role AS account_role
     FROM world_members wm
     JOIN users u ON u.uid = wm.user_uid
     WHERE wm.world_id = ?1
     ORDER BY u.email`
  )
    .bind(worldId)
    .all<{
      user_uid: string
      role: 'editor'
      account_role: 'admin' | 'member'
      created_at: string
      email: string
    }>()
  return c.json({
    members: members.results.map((member) => ({
      userId: member.user_uid,
      email: member.email,
      role: member.role,
      accountRole: member.account_role,
      addedAt: member.created_at,
    })),
  })
})

app.post('/api/worlds/:worldId/members', async (c) => {
  const worldId = c.req.param('worldId')
  const access = await accessFor(c.env.CONTENT_DB, worldId, c.get('auth').uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  if (access.role !== 'owner')
    return c.json({ error: 'Owner access required' }, 403)
  const body = await c.req.json<{ email?: unknown }>()
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!email) return c.json({ error: 'Email is required' }, 400)
  const user = await c.env.CONTENT_DB.prepare(
    'SELECT uid, email FROM users WHERE email = ?1 COLLATE NOCASE'
  )
    .bind(email)
    .first<{ uid: string; email: string }>()
  if (!user) {
    return c.json(
      { error: 'This user must sign in to Studio once before being added' },
      404
    )
  }
  if (user.uid === access.world.owner_uid) {
    return c.json({ error: 'The owner is not an editor member' }, 409)
  }
  await c.env.CONTENT_DB.prepare(
    `INSERT INTO world_members (world_id, user_uid, role, created_at)
     VALUES (?1, ?2, 'editor', CURRENT_TIMESTAMP)
     ON CONFLICT(world_id, user_uid) DO NOTHING`
  )
    .bind(worldId, user.uid)
    .run()
  return c.json({ email: user.email, role: 'editor', userId: user.uid }, 201)
})

app.delete('/api/worlds/:worldId/members/:userId', async (c) => {
  const worldId = c.req.param('worldId')
  const { uid } = c.get('auth')
  const access = await accessFor(c.env.CONTENT_DB, worldId, uid)
  if (!access) return c.json({ error: 'World not found' }, 404)
  // An editor may leave.
  if (access.role !== 'owner' && c.req.param('userId') !== uid)
    return c.json({ error: 'Owner access required' }, 403)
  await c.env.CONTENT_DB.prepare(
    'DELETE FROM world_members WHERE world_id = ?1 AND user_uid = ?2'
  )
    .bind(worldId, c.req.param('userId'))
    .run()
  return c.body(null, 204)
})

app.onError((error, c) => {
  console.error(
    JSON.stringify({
      error: error.message,
      method: c.req.method,
      path: c.req.path,
      service: 'anify-studio-api',
    })
  )
  if (error instanceof ContentValidationError) {
    return c.json(
      { error: 'World content validation failed', issues: error.issues },
      400
    )
  }
  return c.json({ error: 'Internal server error' }, 500)
})

export { ModuleDraft } from './modules/draft.ts'
export { ModulePublisher } from './modules/publisher.ts'
export { AdminAccess } from './admin-access.ts'
export { GamePlayerEntrypoint, GameTicketEntrypoint } from './game-packages/entrypoints.ts'

export default app
