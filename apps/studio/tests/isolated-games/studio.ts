// Isolated test entry, never deployed. The real Studio Worker with the keys that signed
// the tokens of two synthetic accounts, so Firebase is never consulted.
import { WorkerEntrypoint } from 'cloudflare:workers'
import studio from '../../worker/index.ts'
import { serveKeys } from '../fixtures/serve-keys.ts'

export { GamePlayerEntrypoint, GameTicketEntrypoint } from '../../worker/index.ts'

type StudioEnv = Env & { TEST_KEYS: unknown }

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

export default {
  fetch(request: Request, env: StudioEnv, ctx: ExecutionContext) {
    serveKeys(env.TEST_KEYS)
    return studio.fetch(request, env, ctx)
  },
}
