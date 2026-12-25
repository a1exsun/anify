// Isolated test entry, never deployed. The real Studio Worker behind two synthetic
// accounts. Every other caller is refused here, so Firebase is never consulted.
import { WorkerEntrypoint } from 'cloudflare:workers'
import studio from '../../worker/index.ts'

export { GamePlayerEntrypoint, GameTicketEntrypoint } from '../../worker/index.ts'

type StudioEnv = Env & { ISOLATED_TOKENS: { a: string; b: string } }

/** Does what an operator would do in D1. Only the Engine stand-in is bound to it. */
export class OperatorEntrypoint extends WorkerEntrypoint<StudioEnv> {
  async setGrant(account: 'a' | 'b', active: boolean): Promise<boolean> {
    const sql = active
      ? 'INSERT INTO game_publisher_grants (uid) VALUES (?1)'
      : `UPDATE game_publisher_grants SET revoked_at = CURRENT_TIMESTAMP
         WHERE uid = ?1 AND revoked_at IS NULL`
    const result = await this.env.CONTENT_DB.prepare(sql).bind(`creator-${account}`).run()
    return result.meta.changes > 0
  }
}

globalThis.fetch = () =>
  Promise.reject(new Error('Outbound requests are disabled in the isolated test entry'))

export default {
  async fetch(request: Request, env: StudioEnv, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS' || !new URL(request.url).pathname.startsWith('/api/')) {
      return studio.fetch(request, env, ctx)
    }
    const token = request.headers.get('Authorization')?.replace(/^Bearer /, '')
    const { a, b } = env.ISOLATED_TOKENS
    const account = token === a ? 'a' : token === b ? 'b' : null
    if (!account) return Response.json({ error: 'Unknown test account' }, { status: 401 })
    const identity = {
      ANIFY_E2E_AUTH_TOKEN: token,
      ANIFY_E2E_AUTH_UID: `creator-${account}`,
      ANIFY_E2E_AUTH_EMAIL: `creator-${account}@test.invalid`,
    }
    return studio.fetch(request, { ...env, ...identity } as unknown as Env, ctx)
  },
}
