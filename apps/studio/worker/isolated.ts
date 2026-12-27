// The isolated origin of the games in apps/web/games and of the drafts that can be changed. Deploy it as its own
// Worker on a separate site from Studio and Web. The addresses of drafts hold their keys: never log them here,
// and keep observability disabled for this Worker.
import { isolatedOrigin } from '../shared/isolated-origin.ts'

type IsolatedEnv = {
  /** What scripts/build-games.ts writes. */
  ASSETS: { fetch(request: Request): Promise<Response> }
  /** Service binding to DraftEntrypoint of the Studio Worker. */
  DRAFTS: { fetch(request: Request): Promise<Response> }
  GAME_ORIGIN?: string
  /** The only site that may frame a game or a draft. */
  WEB_ORIGIN?: string
}

/** The page, the files and the WebSocket of a draft, under its key. Studio answers them. */
const DRAFT = /^\/(?:room|world)\/[A-Za-z0-9_-]{43}(?:\/|$)/
/** The folder of a game ends with the hash of its content. */
const GAME = /^(\/[a-z0-9-]+\/[0-9a-f]{64}\/)(?:index\.html|game\.js|game\.css)$/

const DENIED_FEATURES = [
  'accelerometer',
  'ambient-light-sensor',
  'attribution-reporting',
  'bluetooth',
  'browsing-topics',
  'camera',
  'clipboard-read',
  'clipboard-write',
  'cross-origin-isolated',
  'display-capture',
  'encrypted-media',
  'fullscreen',
  'gamepad',
  'geolocation',
  'gyroscope',
  'hid',
  'identity-credentials-get',
  'idle-detection',
  'local-fonts',
  'local-network-access',
  'magnetometer',
  'microphone',
  'midi',
  'otp-credentials',
  'payment',
  'picture-in-picture',
  'publickey-credentials-create',
  'publickey-credentials-get',
  'screen-wake-lock',
  'serial',
  'storage-access',
  'usb',
  'web-share',
  'window-management',
  'xr-spatial-tracking',
]
  .map((feature) => `${feature}=()`)
  .join(', ')

/** Only Web, and only when it is on another site than the games. */
function frameAncestors({ GAME_ORIGIN, WEB_ORIGIN = '' }: IsolatedEnv): string {
  return /^https?:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(WEB_ORIGIN) && isolatedOrigin(GAME_ORIGIN, [WEB_ORIGIN]) ? WEB_ORIGIN : "'none'"
}

function securityHeaders(ancestors = "'none'", folder = "'none'"): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': [
      'sandbox allow-scripts',
      "default-src 'none'",
      // A path source ending in "/" matches only files below this folder.
      `script-src ${folder}`,
      `style-src ${folder}`,
      `img-src ${folder}`,
      "connect-src 'none'",
      "worker-src 'none'",
      "frame-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      `frame-ancestors ${ancestors}`,
    ].join('; '),
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': DENIED_FEATURES,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-DNS-Prefetch-Control': 'off',
  }
}

function headersFor(env: IsolatedEnv, path: string, folder: string): Record<string, string> {
  // Anybody may read which games there are.
  if (path === '/games.json') return { ...securityHeaders(), 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' }
  const isPage = path.endsWith('.html')
  return {
    ...securityHeaders(frameAncestors(env), env.GAME_ORIGIN + folder),
    // The page is small and carries the policy, which may change without the content of the game.
    'Cache-Control': isPage ? 'no-cache' : 'public, max-age=31536000, immutable',
    // The sandboxed page has an opaque origin, so even its own files are cross-origin requests.
    'Cross-Origin-Resource-Policy': 'cross-origin',
    // A cross-origin isolated host page embeds only documents that send this.
    ...(isPage && { 'Cross-Origin-Embedder-Policy': 'require-corp' }),
  }
}

/** Lets Web, and nobody else, frame the page of a draft. Only a page has a policy, and a browser follows both. */
function framedByWeb(env: IsolatedEnv, answer: Response): Response {
  if (!answer.headers.has('Content-Security-Policy')) return answer
  const page = new Response(answer.body, answer)
  page.headers.append('Content-Security-Policy', `frame-ancestors ${frameAncestors(env)}`)
  // Web is cross-origin isolated, like above.
  page.headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
  return page
}

const refuse = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, headers: { ...securityHeaders(), ...headers } })

export default {
  async fetch(request: Request, env: IsolatedEnv): Promise<Response> {
    const { origin, pathname, search } = new URL(request.url)
    if (origin === env.GAME_ORIGIN && DRAFT.test(pathname)) {
      return env.DRAFTS.fetch(request).then((answer) => framedByWeb(env, answer), () => refuse(503))
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return refuse(405, { Allow: 'GET, HEAD' })
    }
    const folder = GAME.exec(pathname)?.[1]
    // Serving only the configured origin keeps an alias on a shared site inert.
    if (origin !== env.GAME_ORIGIN || search || !(folder || pathname === '/games.json')) return refuse(404)
    const file = await env.ASSETS.fetch(request)
    // 304 answers a browser that has the file already.
    if (file.status !== 200 && file.status !== 304) return refuse(404)
    const headers = new Headers(file.headers)
    for (const [name, value] of Object.entries(headersFor(env, pathname, folder!))) headers.set(name, value)
    return new Response(file.body, { status: file.status, headers })
  },
}
