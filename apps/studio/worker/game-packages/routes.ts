import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { StudioWorkerContext } from '../auth.ts'
import { GamePackageError, type GameManifest } from './manifest.ts'
import {
  findOwned,
  gamePoint,
  listOwned,
  mayPublish,
  publish,
  readPointId,
  unpublish,
} from './store.ts'
import { createEntryUrl, gameConfig, type GameConfig } from './tickets.ts'
import { validateGamePackage, type PackageFiles } from './validate.ts'
import { MAX_ARCHIVE_BYTES } from './zip.ts'

type GameContext = {
  Bindings: StudioWorkerContext['Bindings'] & GameConfig
  Variables: StudioWorkerContext['Variables'] & {
    games: NonNullable<ReturnType<typeof gameConfig>>
  }
}

const MULTIPART_OVERHEAD = 64 * 1024

// The author API, mounted under /api after the Studio auth middleware. Players
// never come here: Engine reaches published games through GamePlayerEntrypoint.
export const gameRoutes = new Hono<GameContext>()

for (const path of ['/game-packages', '/game-points/*']) {
  gameRoutes.use(path, async (c, next) => {
    c.header('Cache-Control', 'no-store')
    // Bearer tokens already stop CSRF; this also refuses a leaked token replayed
    // from a foreign page or from a sandboxed game, whose Origin is "null".
    const origin = c.req.header('Origin')
    const allowed = c.env.CORS_ORIGIN.split(',').map((item) => item.trim())
    if (origin !== undefined && !allowed.includes(origin)) {
      return c.json({ error: 'Origin is not allowed' }, 403)
    }
    const games = gameConfig(c.env, c.req.url)
    if (!games) return c.json({ error: 'Game packages are not configured' }, 503)
    c.set('games', games)
    await next()
  })
}

async function sha256(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Hashes what is published, so re-zipping identical content is the same package. */
async function hashContent(
  manifest: GameManifest,
  files: PackageFiles
): Promise<string> {
  const lines = await Promise.all(
    [...files.keys()].sort().map(async (path) => `${path} ${await sha256(files.get(path)!)}`)
  )
  const { schemaVersion, id, version, title, entry } = manifest
  const header = JSON.stringify([schemaVersion, id, version, title, entry])
  return sha256(new TextEncoder().encode([header, ...lines].join('\n')))
}

/**
 * Versions only go up within one author's game. Returns null when the version is
 * free, the stored upload when this is a repeated request, or 'taken'.
 */
async function findExisting(
  db: D1Database,
  uid: string,
  { id, version }: { id: string; version: number[] },
  contentHash: string
): Promise<{ uploadId: string } | 'taken' | null> {
  const { results } = await db
    .prepare(
      `SELECT upload_id, content_hash = ?6 AND (major, minor, patch) = (?3, ?4, ?5) AS repeated
       FROM game_packages
       WHERE owner_uid = ?1 AND game_id = ?2 AND (major, minor, patch) >= (?3, ?4, ?5)`
    )
    .bind(uid, id, ...version, contentHash)
    .all<{ upload_id: string; repeated: number }>()
  const repeated = results.find((row) => row.repeated)
  return repeated ? { uploadId: repeated.upload_id } : results.length ? 'taken' : null
}

gameRoutes.post(
  '/game-packages',
  bodyLimit({
    maxSize: MAX_ARCHIVE_BYTES + MULTIPART_OVERHEAD,
    onError: (c) => c.json({ error: 'The ZIP exceeds 10 MiB' }, 413),
  }),
  async (c) => {
    const { uid } = c.get('auth')
    const db = c.env.CONTENT_DB
    const creator = await db
      .prepare(
        `SELECT 1 FROM worlds WHERE owner_uid = ?1
         UNION ALL SELECT 1 FROM world_members WHERE user_uid = ?1 LIMIT 1`
      )
      .bind(uid)
      .first()
    if (!creator) {
      return c.json({ error: 'Only world owners and editors can upload games' }, 403)
    }

    if (!c.req.header('Content-Type')?.startsWith('multipart/form-data')) {
      return c.json({ error: 'Send one ZIP as the multipart field "file"' }, 415)
    }
    const form = await c.req.formData().catch(() => null)
    const parts: Array<[string, unknown]> = []
    form?.forEach((value, name) => parts.push([name, value]))
    const file = parts[0]?.[1]
    if (parts.length !== 1 || parts[0][0] !== 'file' || !(file instanceof File)) {
      return c.json({ error: 'Send one ZIP as the multipart field "file"' }, 400)
    }

    let valid: Awaited<ReturnType<typeof validateGamePackage>>
    try {
      valid = await validateGamePackage(new Uint8Array(await file.arrayBuffer()))
    } catch (error) {
      if (!(error instanceof GamePackageError)) throw error
      return c.json({ error: error.message, issues: error.issues }, 400)
    }
    const { manifest, files } = valid
    const version = manifest.version.split('.').map(Number)
    const contentHash = await hashContent(manifest, files)
    const answer = (existing: { uploadId: string } | 'taken') =>
      existing === 'taken'
        ? c.json(
            { error: `Version ${manifest.version} must be newer than your uploaded versions` },
            409
          )
        : c.json(gamePoint(existing.uploadId, manifest.title))
    const target = { id: manifest.id, version }
    const before = await findExisting(db, uid, target, contentHash)
    if (before) return answer(before)

    // Every upload writes to its own folder, so cleanup cannot touch another
    // upload. Nothing can reach the folder until the single INSERT below.
    const { bucket } = c.get('games')
    const uploadId = crypto.randomUUID().replace(/-/g, '')
    const keys = [...files.keys()].map((path) => `${uploadId}/${path}`)
    const cleanUp = () =>
      bucket.delete(keys).catch(() => {
        console.error(JSON.stringify({ error: 'Game upload cleanup failed', uploadId }))
      })
    const writes = await Promise.allSettled(
      [...files].map(([path, content]) => bucket.put(`${uploadId}/${path}`, content))
    )
    if (writes.some((write) => write.status === 'rejected')) {
      await cleanUp()
      return c.json({ error: 'Game storage is unavailable' }, 503)
    }
    let failure: unknown
    try {
      const insert = await db
        .prepare(
          `INSERT INTO game_packages (
             owner_uid, game_id, major, minor, patch, title, upload_id, content_hash
           )
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
           WHERE NOT EXISTS (
             SELECT 1 FROM game_packages
             WHERE owner_uid = ?1 AND game_id = ?2 AND (major, minor, patch) >= (?3, ?4, ?5)
           )`
        )
        .bind(uid, manifest.id, ...version, manifest.title, uploadId, contentHash)
        .run()
      if (insert.meta.changes) return c.json(gamePoint(uploadId, manifest.title), 201)
    } catch (error) {
      failure = error
    }
    // A lost acknowledgement may hide a commit. When that cannot be ruled out,
    // keep the files: unreachable leftovers are safer than a broken version.
    if (await findOwned(db, uploadId, uid)) {
      return c.json(gamePoint(uploadId, manifest.title), 201)
    }
    await cleanUp()
    const winner = failure ? null : await findExisting(db, uid, target, contentHash)
    if (winner) return answer(winner)
    throw failure ?? new Error('The game version was not stored')
  }
)

gameRoutes.get('/game-points', async (c) => {
  const { uid } = c.get('auth')
  const db = c.env.CONTENT_DB
  const [points, canPublish] = await Promise.all([listOwned(db, uid), mayPublish(db, uid)])
  return c.json({ points, canPublish })
})

gameRoutes.post(
  '/game-points/:action{launch|publish|unpublish}',
  bodyLimit({
    maxSize: 1024,
    onError: (c) => c.json({ error: 'The request is too large' }, 413),
  }),
  async (c) => {
    if (c.req.header('Content-Type')?.split(';')[0].trim() !== 'application/json') {
      return c.json({ error: 'Send JSON' }, 415)
    }
    const action = c.req.param('action')
    // Publishing states which release revision the author was looking at.
    const fields = action === 'publish' ? ['pointId', 'revision'] : ['pointId']
    const body = await c.req.json<Record<string, unknown> | null>().catch(() => null)
    const uploadId = readPointId(body?.pointId)
    const revision = body?.revision ?? 0
    if (
      !uploadId ||
      Object.keys(body!).sort().join() !== fields.join() ||
      !Number.isSafeInteger(revision)
    ) {
      return c.json({ error: `Send ${fields.join(' and ')} as JSON` }, 400)
    }
    const { uid } = c.get('auth')
    const db = c.env.CONTENT_DB
    const version = await findOwned(db, uploadId, uid)
    if (!version) return c.json({ error: 'Game not found' }, 404)

    if (action === 'launch') {
      return c.json({
        entryUrl: await createEntryUrl(
          c.get('games'),
          { audience: 'author', ...version },
          crypto.randomUUID()
        ),
      })
    }
    if (action === 'unpublish') {
      await unpublish(db, uploadId, uid)
    } else if (!(await publish(db, uploadId, uid, revision as number))) {
      return (await mayPublish(db, uid))
        ? c.json({ error: 'The release changed meanwhile. Reload and try again' }, 409)
        : c.json({ error: 'This account may not open games to players' }, 403)
    }
    return c.body(null, 204)
  }
)
