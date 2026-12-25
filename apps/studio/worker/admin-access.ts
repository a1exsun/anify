import { WorkerEntrypoint } from 'cloudflare:workers'

export async function isStudioAdmin(
  db: D1Database,
  uid: string
): Promise<boolean> {
  const user = await db
    .prepare('SELECT role FROM users WHERE uid = ?1')
    .bind(uid)
    .first<{ role: string }>()
  return user?.role === 'admin'
}

// This entrypoint is reachable only through an explicit service binding.
// The Engine supplies the actor UID after verifying the Firebase bearer itself.
export class AdminAccess extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    if (this.env.ENVIRONMENT !== 'preview')
      return new Response(null, { status: 404 })
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.pathname !== '/player-save-access')
      return new Response(null, { status: 404 })
    const actorUid = url.searchParams.get('actorUid')
    const playerUid = url.searchParams.get('playerUid')
    if (!actorUid || !playerUid) return new Response(null, { status: 400 })
    if (!(await isStudioAdmin(this.env.CONTENT_DB, actorUid)))
      return new Response(null, { status: 403 })
    const player = await this.env.CONTENT_DB.prepare(
      'SELECT uid FROM admin_test_players WHERE uid = ?1'
    )
      .bind(playerUid)
      .first()
    return new Response(null, { status: player ? 204 : 403 })
  }
}
