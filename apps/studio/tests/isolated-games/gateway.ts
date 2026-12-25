// Isolated test entry, never deployed. One port serves two sites: localhost is the
// Studio API and 127.0.0.1 is the game origin. Any other host is refused.
type GatewayEnv = { STUDIO: Fetcher; GAMES: Fetcher }

export default {
  async fetch(request: Request, env: GatewayEnv): Promise<Response> {
    const { hostname } = new URL(request.url)
    if (hostname === 'localhost') return env.STUDIO.fetch(request)
    if (hostname === '127.0.0.1') return env.GAMES.fetch(request)
    return new Response(null, { status: 404 })
  },
}
