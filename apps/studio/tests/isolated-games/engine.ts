// Isolated test entry, never deployed. Stands in for Engine: the only caller of the
// private GAME_STUDIO binding. The real Engine authorizes its player before this.
import type { GamePlayerEntrypoint } from '../../worker/index.ts'
import type { OperatorEntrypoint } from './studio.ts'

type EngineEnv = {
  GAME_STUDIO: Service<typeof GamePlayerEntrypoint>
  OPERATOR: Service<typeof OperatorEntrypoint>
}

export default {
  async fetch(request: Request, env: EngineEnv): Promise<Response> {
    try {
      const { pathname } = new URL(request.url)
      if (pathname === '/list') return Response.json(await env.GAME_STUDIO.listPublished())
      if (pathname === '/launch') {
        return Response.json(await env.GAME_STUDIO.launchPublished(await request.json()))
      }
      if (pathname === '/grant') {
        const { account, active } = await request.json<{ account: 'a' | 'b'; active: boolean }>()
        return Response.json(await env.OPERATOR.setGrant(account, active))
      }
      // Proves that the private binding does not answer plain HTTP.
      if (pathname === '/http') return await (env.GAME_STUDIO as unknown as Fetcher).fetch(request)
      return new Response(null, { status: 404 })
    } catch {
      return Response.json({ error: 'Games are unavailable' }, { status: 503 })
    }
  },
}
