// The isolated origin of games and of the drafts that can be changed. Deploy it as its
// own Worker on a separate site from Studio and Web. Its paths are short-lived tickets
// and the keys of drafts: never log them here, and keep observability disabled for this Worker.
import { isolatedOrigin } from '../../shared/isolated-origin.ts'
import { isSigningSecret, readTicket, type Audience, type TicketState } from './tickets.ts'
import { extension, GAME_FILE_TYPES } from './validate.ts'

export type GameOriginEnv = {
  GAME_PACKAGES: R2Bucket
  /** Service binding to GameTicketEntrypoint of the Studio Worker. */
  GAME_TICKETS: { isCurrent(ticket: TicketState): Promise<boolean>; fetch(request: Request): Promise<Response> }
  GAME_ORIGIN?: string
  GAME_URL_SECRET?: string
  /** Space separated exact origins: Web for players, Studio for author previews. */
  GAME_PLAYER_ANCESTORS?: string
  GAME_AUTHOR_ANCESTORS?: string
}

/** The page, the files and the WebSocket of a draft, under its key. Studio answers them. */
const DRAFT = /^\/(?:room|world)\/[A-Za-z0-9_-]{43}(?:\/|$)/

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

/** Exact origins on another site than the game origin, otherwise nobody. */
function frameAncestors(value: string | undefined, gameOrigin: string | undefined): string {
  const origins = (value ?? '').split(/\s+/).filter(Boolean)
  const exact = origins.every((origin) =>
    /^https?:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin)
  )
  return origins.length && exact && isolatedOrigin(gameOrigin, origins)
    ? origins.join(' ')
    : "'none'"
}

function securityHeaders(ancestors: string, folder?: string): Record<string, string> {
  // A path source ending in "/" matches only files below this package folder.
  const own = folder ?? "'none'"
  return {
    // Withdrawal must take effect on the next request, so nothing is reusable.
    'Cache-Control': 'no-store',
    'Content-Security-Policy': [
      'sandbox allow-scripts',
      "default-src 'none'",
      `script-src ${own}`,
      `style-src ${own}`,
      `img-src ${own}`,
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

/** Headers of one file that a valid, current ticket has already unlocked. */
function gameFileHeaders(
  env: Pick<GameOriginEnv, 'GAME_ORIGIN' | 'GAME_PLAYER_ANCESTORS' | 'GAME_AUTHOR_ANCESTORS'>,
  { audience, folder, file }: { audience: Audience; folder: string; file: string }
): Record<string, string> {
  const ancestors = audience === 'player' ? env.GAME_PLAYER_ANCESTORS : env.GAME_AUTHOR_ANCESTORS
  const type = GAME_FILE_TYPES[extension(file)]
  return {
    ...securityHeaders(frameAncestors(ancestors, env.GAME_ORIGIN), env.GAME_ORIGIN + folder),
    'Content-Type': type,
    // The sandboxed page has an opaque origin, so even its own files are
    // cross-origin requests. No CORS header is ever sent.
    'Cross-Origin-Resource-Policy': 'cross-origin',
    // A cross-origin isolated host page embeds only documents that send this.
    ...(type === GAME_FILE_TYPES.html && { 'Cross-Origin-Embedder-Policy': 'require-corp' }),
  }
}

const refuse = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, headers: { ...securityHeaders("'none'"), ...headers } })

export default {
  async fetch(request: Request, env: GameOriginEnv): Promise<Response> {
    const url = new URL(request.url)
    if (url.origin === env.GAME_ORIGIN && DRAFT.test(url.pathname)) {
      return env.GAME_TICKETS.fetch(request).catch(() => refuse(503))
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return refuse(405, { Allow: 'GET, HEAD' })
    }
    // Serving only the configured origin keeps an alias on a shared site inert.
    if (url.origin !== env.GAME_ORIGIN || url.search || !isSigningSecret(env.GAME_URL_SECRET)) {
      return refuse(404)
    }
    const ticket = await readTicket(env.GAME_URL_SECRET, url.pathname)
    if (!ticket || !Object.hasOwn(GAME_FILE_TYPES, extension(ticket.file))) return refuse(404)
    const { audience, uploadId, contentHash, epoch, file } = ticket
    try {
      if (!(await env.GAME_TICKETS.isCurrent({ audience, uploadId, contentHash, epoch }))) {
        return refuse(404)
      }
    } catch {
      return refuse(503)
    }
    const object = await env.GAME_PACKAGES.get(`${uploadId}/${file}`)
    if (!object) return refuse(404)
    return new Response(request.method === 'HEAD' ? null : object.body, {
      headers: { ...gameFileHeaders(env, ticket), 'Content-Length': String(object.size) },
    })
  },
}
