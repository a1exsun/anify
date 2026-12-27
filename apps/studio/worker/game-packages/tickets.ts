import { isolatedOrigin } from '../../shared/isolated-origin.ts'

// A launch URL is
//   /<audience>/<uploadId>.<launchId>.<epoch>.<expiry>.<signature>/<contentHash>/<file>
// The ticket names no user, reads one immutable package, and stops working when it
// expires or when the game is published, replaced or withdrawn (epoch changes).
const LIFETIME_SECONDS = 60 * 60
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const PATH = new RegExp(
  `^/(player|author)/(([0-9a-f]{32})\\.${UUID}\\.(0|[1-9][0-9]{0,14})\\.([0-9]{10}))\\.([A-Za-z0-9_-]{43})/([0-9a-f]{64})/([A-Za-z0-9._/-]{1,200})$`
)

export type Audience = 'player' | 'author'

export type TicketState = {
  audience: Audience
  uploadId: string
  contentHash: string
  epoch: number
}

export type GameConfig = {
  GAME_PACKAGES?: R2Bucket
  GAME_ORIGIN?: string
  GAME_URL_SECRET?: string
}

export function isLaunchId(value: unknown): value is string {
  return typeof value === 'string' && new RegExp(`^${UUID}$`).test(value)
}

/** Where games and the drafts that can be changed are served, or null when it is missing or on the site of Studio. */
export function separateOrigin(env: GameConfig & { CORS_ORIGIN: string }, requestUrl?: string) {
  const studio = env.CORS_ORIGIN.split(',').map((item) => item.trim())
  return isolatedOrigin(env.GAME_ORIGIN, requestUrl ? [...studio, requestUrl] : studio)
}

/** Everything needed to store and launch games, or null when anything is missing. */
export function gameConfig(env: GameConfig & { CORS_ORIGIN: string }, requestUrl?: string) {
  const origin = separateOrigin(env, requestUrl)
  const { GAME_PACKAGES: bucket, GAME_URL_SECRET: secret } = env
  return bucket && origin && isSigningSecret(secret) ? { bucket, origin, secret } : null
}

export function isSigningSecret(secret: string | undefined): secret is string {
  return (secret?.length ?? 0) >= 32
}

function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

const payload = (audience: string, ticket: string, contentHash: string) =>
  new TextEncoder().encode(`anify-game-ticket.v1/${audience}/${ticket}/${contentHash}`)

export async function createEntryUrl(
  { origin, secret }: { origin: string; secret: string },
  { audience, uploadId, contentHash, epoch }: TicketState,
  launchId: string
): Promise<string> {
  const expiry = Math.floor(Date.now() / 1000) + LIFETIME_SECONDS
  const ticket = `${uploadId}.${launchId}.${epoch}.${expiry}`
  const signature = await crypto.subtle.sign(
    'HMAC',
    await signingKey(secret),
    payload(audience, ticket, contentHash)
  )
  const encoded = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `${origin}/${audience}/${ticket}.${encoded}/${contentHash}/index.html`
}

/** Checks signature and expiry. The caller still has to check the release state. */
export async function readTicket(
  secret: string,
  pathname: string
): Promise<(TicketState & { file: string; folder: string }) | null> {
  const match = PATH.exec(pathname)
  if (!match) return null
  const [, audience, ticket, uploadId, epoch, expiry, signature, contentHash, file] = match
  if (Number(expiry) <= Date.now() / 1000) return null
  const bytes = Uint8Array.from(
    atob(signature.replace(/-/g, '+').replace(/_/g, '/')),
    (character) => character.charCodeAt(0)
  )
  const valid = await crypto.subtle.verify(
    'HMAC',
    await signingKey(secret),
    bytes,
    payload(audience, ticket, contentHash)
  )
  if (!valid) return null
  return {
    audience: audience as Audience,
    uploadId,
    contentHash,
    epoch: Number(epoch),
    file,
    folder: pathname.slice(0, -file.length),
  }
}
