import type { TicketState } from './tickets.ts'

export type GamePoint = { pointId: string; kind: 'game'; title: string }

export const gamePoint = (uploadId: string, title: string): GamePoint => ({
  pointId: `game:${uploadId}`,
  kind: 'game',
  title,
})

export function readPointId(value: unknown): string | null {
  return (typeof value === 'string' && /^game:([0-9a-f]{32})$/.exec(value)?.[1]) || null
}

type Version = { uploadId: string; contentHash: string; epoch: number }

const PACKAGES = `FROM game_packages g
  LEFT JOIN game_releases r ON r.owner_uid = g.owner_uid AND r.game_id = g.game_id`

// The only definition of "open to players". It is evaluated on every read, so a
// revoked grant closes its releases without any write, and for good.
const OPEN = `(r.upload_id IS g.upload_id AND EXISTS (
  SELECT 1 FROM game_publisher_grants p
  WHERE p.grant_id = r.grant_id AND p.uid = g.owner_uid AND p.revoked_at IS NULL
))`

const VERSION = `SELECT g.upload_id AS uploadId, g.content_hash AS contentHash,
    COALESCE(r.epoch, 0) AS epoch
  ${PACKAGES} WHERE g.upload_id = ?1`

export function findOwned(db: D1Database, uploadId: string, uid: string) {
  return db.prepare(`${VERSION} AND g.owner_uid = ?2`).bind(uploadId, uid).first<Version>()
}

export function findPublished(db: D1Database, uploadId: string, contentHash: string) {
  return db
    .prepare(`${VERSION} AND g.content_hash = ?2 AND ${OPEN}`)
    .bind(uploadId, contentHash)
    .first<Version>()
}

export async function listPublished(db: D1Database): Promise<Array<GamePoint & { sha256: string }>> {
  const { results } = await db
    .prepare(
      `SELECT g.upload_id, g.title, g.content_hash ${PACKAGES} WHERE ${OPEN}
       ORDER BY g.game_id, g.upload_id`
    )
    .all<{ upload_id: string; title: string; content_hash: string }>()
  return results.map((row) => ({
    ...gamePoint(row.upload_id, row.title),
    sha256: row.content_hash,
  }))
}

/** Every version the author uploaded, newest first within a game. */
export async function listOwned(db: D1Database, uid: string) {
  const { results } = await db
    .prepare(
      `SELECT g.upload_id, g.title, g.major || '.' || g.minor || '.' || g.patch AS version,
         ${OPEN} AS published, COALESCE(r.epoch, 0) AS revision
       ${PACKAGES} WHERE g.owner_uid = ?1
       ORDER BY g.game_id, g.major DESC, g.minor DESC, g.patch DESC`
    )
    .bind(uid)
    .all<{
      upload_id: string
      title: string
      version: string
      published: number
      revision: number
    }>()
  return results.map((row) => ({
    ...gamePoint(row.upload_id, row.title),
    version: row.version,
    published: row.published === 1,
    revision: row.revision,
  }))
}

/** Whether a correctly signed ticket still matches the release state right now. */
export async function isTicketCurrent(db: D1Database, ticket: TicketState): Promise<boolean> {
  const row = await db
    .prepare(
      `${VERSION} AND g.content_hash = ?2 AND COALESCE(r.epoch, 0) = ?3
       AND (?4 = 'author' OR ${OPEN})`
    )
    .bind(ticket.uploadId, ticket.contentHash, ticket.epoch, ticket.audience)
    .first()
  return row !== null
}

export async function mayPublish(db: D1Database, uid: string): Promise<boolean> {
  const grant = await db
    .prepare('SELECT 1 FROM game_publisher_grants WHERE uid = ?1 AND revoked_at IS NULL')
    .bind(uid)
    .first()
  return grant !== null
}

/**
 * Opens one version to players in place of any other version of that game. Returns
 * false when the release changed since revision, or the author has no active grant.
 */
export async function publish(
  db: D1Database,
  uploadId: string,
  uid: string,
  revision: number
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO game_releases (owner_uid, game_id, upload_id, grant_id, epoch)
       SELECT g.owner_uid, g.game_id, g.upload_id, p.grant_id, 1
       ${PACKAGES}
       JOIN game_publisher_grants p ON p.uid = g.owner_uid AND p.revoked_at IS NULL
       WHERE g.upload_id = ?1 AND g.owner_uid = ?2 AND COALESCE(r.epoch, 0) = ?3
       ON CONFLICT (owner_uid, game_id) DO UPDATE SET
         upload_id = excluded.upload_id, grant_id = excluded.grant_id,
         epoch = epoch + 1, updated_at = CURRENT_TIMESTAMP`
    )
    .bind(uploadId, uid, revision)
    .run()
  return result.meta.changes > 0
}

/**
 * Closes the whole game, whichever version is open. It needs no revision and always
 * raises epoch, so a publish request that was already on its way can no longer win.
 */
export async function unpublish(db: D1Database, uploadId: string, uid: string) {
  await db
    .prepare(
      `INSERT INTO game_releases (owner_uid, game_id, epoch)
       SELECT owner_uid, game_id, 1 FROM game_packages WHERE upload_id = ?1 AND owner_uid = ?2
       ON CONFLICT (owner_uid, game_id) DO UPDATE SET
         upload_id = NULL, grant_id = NULL, epoch = epoch + 1, updated_at = CURRENT_TIMESTAMP`
    )
    .bind(uploadId, uid)
    .run()
}
