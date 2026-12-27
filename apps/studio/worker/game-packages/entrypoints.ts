import { WorkerEntrypoint } from 'cloudflare:workers'
import { drafts } from '../modules/phone.ts'
import {
  findPublished,
  isTicketCurrent,
  listPublished,
  readPointId,
  type GamePoint,
} from './store.ts'
import {
  createEntryUrl,
  gameConfig,
  isLaunchId,
  separateOrigin,
  type GameConfig,
  type TicketState,
} from './tickets.ts'

type StudioEnv = Env & GameConfig

// Both classes are reachable only through an explicit service binding, so no public
// request can arrive here except the drafts that the isolated origin passes on.

/** For Engine (binding GAME_STUDIO). Engine authorizes the player beforehand. */
export class GamePlayerEntrypoint extends WorkerEntrypoint<StudioEnv> {
  private config() {
    const config = gameConfig(this.env)
    if (!config) throw new Error('Game packages are not configured')
    return config
  }

  async listPublished(): Promise<Array<GamePoint & { sha256: string }>> {
    this.config()
    return listPublished(this.env.CONTENT_DB)
  }

  async launchPublished(input: {
    pointId: string
    sha256: string
    launchId: string
  }): Promise<{ entryUrl: string } | null> {
    const config = this.config()
    const uploadId = readPointId(input?.pointId)
    if (!uploadId || typeof input.sha256 !== 'string' || !isLaunchId(input.launchId)) return null
    const version = await findPublished(this.env.CONTENT_DB, uploadId, input.sha256)
    if (!version) return null
    return {
      entryUrl: await createEntryUrl(config, { audience: 'player', ...version }, input.launchId),
    }
  }
}

/** For the isolated origin (binding GAME_TICKETS): one yes/no question about games, and the drafts that can be changed. */
export class GameTicketEntrypoint extends WorkerEntrypoint<StudioEnv> {
  isCurrent(ticket: TicketState): Promise<boolean> {
    return isTicketCurrent(this.env.CONTENT_DB, ticket)
  }

  async fetch(request: Request): Promise<Response> {
    return separateOrigin(this.env) ? drafts.fetch(request, this.env, this.ctx) : new Response(null, { status: 404 })
  }
}
