export interface Env { SCENE: R2Bucket; ENGINE: Fetcher; WEB_ORIGIN: string; SESSION_KEY?: string }

const cookie = '__Host-UE'
const ttl = 900
const bytes = (value: string) => new TextEncoder().encode(value)
const key = (secret: string) => crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

export async function session(request: Request, env: Env): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
  const reply = (status: number) => new Response(null, { status, headers })
  if (request.headers.get('Origin') !== env.WEB_ORIGIN) return reply(403)
  headers.set('Access-Control-Allow-Origin', env.WEB_ORIGIN)
  headers.set('Access-Control-Allow-Credentials', 'true')
  headers.set('Access-Control-Allow-Methods', 'POST')
  headers.set('Access-Control-Allow-Headers', 'Authorization')
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'POST') return reply(405)
  const authorization = request.headers.get('Authorization') || ''
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return reply(401)
  if (!env.SESSION_KEY) return reply(503)
  // A Service Binding reaches Engine whatever the host in the address. Engine verifies Firebase, and answers 200 to a player without a save too. Never relay the player's data or place the token in a URL.
  const verified = await env.ENGINE.fetch('https://engine/api/v1/player/save', {
    headers: { Authorization: authorization }, redirect: 'manual',
  })
  await verified.body?.cancel()
  if (verified.status !== 200 || !verified.headers.get('Content-Type')?.startsWith('application/json')) return reply(401)
  const payload = `${Math.floor(Date.now() / 1000) + ttl}.${crypto.randomUUID()}`
  const signature = await crypto.subtle.sign('HMAC', await key(env.SESSION_KEY), bytes(payload))
  headers.set('Set-Cookie', `${cookie}=${payload}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ttl}`)
  return reply(204)
}

export async function authorized(request: Request, env: Env): Promise<boolean> {
  const token = request.headers.get('Cookie')?.split(/;\s*/).find((part) => part.startsWith(`${cookie}=`))?.slice(cookie.length + 1)
  if (!env.SESSION_KEY || !token || !/^\d{10}\.[a-f0-9-]{36}\.[a-zA-Z0-9+/]{43}=$/.test(token)) return false
  const [expiry, id, signature] = token.split('.') as [string, string, string]
  if (Number(expiry) <= Date.now() / 1000) return false
  return crypto.subtle.verify('HMAC', await key(env.SESSION_KEY), Uint8Array.from(atob(signature), (c) => c.charCodeAt(0)), bytes(`${expiry}.${id}`))
}
