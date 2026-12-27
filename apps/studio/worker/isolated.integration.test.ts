/// <reference types="node" />
import { createHash } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { LocalContext } from '../../../tools/local/context.ts'
import { gamesWorker, studioWorker } from '../../../tools/local/workers/studio.ts'
import { isolatedOrigin } from '../shared/isolated-origin.ts'
import isolated from './isolated.ts'

// The two Workers of the local start, on real workerd and real HTTP.
const { Miniflare, convertV4MiniflareOptions } = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'))('miniflare')

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

const web = 'http://localhost:5173'
const origin = `http://127.0.0.1:${await freePort()}`
const context: LocalContext = {
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  state: '',
  origins: { web, studio: 'http://localhost:5174', api: 'http://localhost:1', ue: 'http://localhost:2', games: origin },
  projectId: 'demo-anify', homeWorldId: 'lantern-bay',
  secrets: { media: '', session: '' },
  account: { uid: 'a', email: 'a@test.invalid', password: '' },
}
const DENIED = `
  accelerometer ambient-light-sensor attribution-reporting bluetooth browsing-topics camera clipboard-read clipboard-write cross-origin-isolated
  display-capture encrypted-media fullscreen gamepad geolocation gyroscope hid identity-credentials-get idle-detection local-fonts
  local-network-access magnetometer microphone midi otp-credentials payment picture-in-picture publickey-credentials-create
  publickey-credentials-get screen-wake-lock serial storage-access usb web-share window-management xr-spatial-tracking`
let runtime: InstanceType<typeof Miniflare>
let other: string
type Game = { pointId: string; title: { zh: string; en: string }; entry: string }
let games: Game[]

beforeAll(async () => {
  runtime = new Miniflare(convertV4MiniflareOptions({
    cf: false, host: '127.0.0.1', port: 0,
    workers: [await gamesWorker(context), await studioWorker(context)],
  }))
  other = `http://127.0.0.1:${(await runtime.ready).port}`
  games = (await (await fetch(`${origin}/games.json`)).json() as { games: Game[] }).games
}, 60_000)
afterAll(() => runtime?.dispose())

it('lists every game of the repository with a lasting ID and both names, for every site', async () => {
  const folder = new URL('../../web/games/', import.meta.url)
  const ids = readdirSync(folder).filter((name) => existsSync(new URL(`${name}/src/main.ts`, folder)))
  expect(games.map(({ entry }) => entry.split('/')[1])).toEqual(ids.sort())
  for (const { entry, pointId, title } of games) {
    // A new version must not change it, because the scene knows a game by it.
    expect(pointId).toBe(`game:${createHash('sha256').update(entry.split('/')[1]).digest('hex').slice(0, 32)}`)
    expect([title.zh, title.en].every(Boolean)).toBe(true)
  }
  const { headers } = await fetch(`${origin}/games.json`)
  expect([headers.get('Access-Control-Allow-Origin'), headers.get('Cache-Control')]).toEqual(['*', 'no-cache'])
})

it('opens every game in a sandbox that reaches its own folder alone and that only Web may frame', async () => {
  for (const { entry } of games) {
    const folder = entry.slice(0, -'index.html'.length)
    const page = await fetch(origin + entry)
    expect(page.status, entry).toBe(200)
    expect(page.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(page.headers.get('Cache-Control')).toBe('no-cache')
    expect(page.headers.get('Cross-Origin-Embedder-Policy')).toBe('require-corp')
    expect(page.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const own = origin + folder
    expect(page.headers.get('Content-Security-Policy')).toBe(
      `sandbox allow-scripts; default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own}; connect-src 'none'; worker-src 'none'; ` +
      `frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${web}`
    )
    expect(page.headers.get('Permissions-Policy')).toBe(DENIED.trim().split(/\s+/).map((feature) => `${feature}=()`).join(', '))
    // Everything that the page names is there and may be kept.
    const named = [...(await page.text()).matchAll(/(?:src|href)="([^"]+)"/g)].map(([, name]) => name)
    expect(named).toContain('game.js')
    for (const name of named) {
      const file = await fetch(origin + folder + name)
      expect([file.status, file.headers.get('Cache-Control')], name).toEqual([200, 'public, max-age=31536000, immutable'])
      expect(file.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin')
      expect(file.headers.get('X-Content-Type-Options')).toBe('nosniff')
    }
  }
})

it('serves nothing else, nothing under another address and nothing to write', async () => {
  const entry = games[0]?.entry ?? `/no-game/${'0'.repeat(64)}/index.html`
  const status = async (url: string, init?: RequestInit) => (await fetch(url, init)).status
  for (const path of ['/', '/index.html', '/health', '/mcp', `${entry}?x=1`, entry.replace('index.html', ''), entry.replace('index.html', 'missing.js'), entry.replace(/[0-9a-f]{64}/, '0'.repeat(64))]) {
    const refused = await fetch(origin + path)
    expect(refused.status, path).toBe(404)
    expect(refused.headers.get('Content-Security-Policy')).toMatch(/frame-ancestors 'none'$/)
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(await status(origin + entry, { method })).toBe(405)
  expect(await status(other + entry)).toBe(404)
  // Studio answers for drafts, and has none under this key.
  const draft = await fetch(`${origin}/room/${'-'.repeat(43)}`)
  expect([draft.status, await draft.text()]).toEqual([404, expect.stringContaining('This draft is gone')])
})

const GAMES = 'https://games.example'
const WRONG = [undefined, '', '*', 'https://*.example.org', 'https://web.example.org/', 'https://web.example.org/x', 'http://web.example.org', 'https://user@web.example.org', 'https://web.example.org https://evil.test', 'javascript:alert(1)']

it('takes only an exact origin on another site for the games', () => {
  expect(isolatedOrigin(GAMES, ['https://web.example.org'])).toBe(GAMES)
  for (const value of WRONG) expect(isolatedOrigin(value, ['https://studio.test']), value).toBeNull()
  for (const other of ['https://web.games.example', GAMES, 'no address']) expect(isolatedOrigin(GAMES, [other]), other).toBeNull()
})

it('lets nobody frame a game when the address of Web is wrong or on its site, and answers 503 when Studio fails', async () => {
  const ask = (path: string, WEB_ORIGIN?: string) => isolated.fetch(new Request(GAMES + path), {
    GAME_ORIGIN: GAMES, WEB_ORIGIN, ASSETS: { fetch: async () => new Response('page') }, DRAFTS: { fetch: () => Promise.reject(new Error('down')) },
  })
  const ancestors = async (value?: string) => (await ask(`/a-game/${'0'.repeat(64)}/index.html`, value)).headers.get('Content-Security-Policy')!.split('; ').at(-1)
  expect(await ancestors('https://web.example.org')).toBe('frame-ancestors https://web.example.org')
  for (const value of [...WRONG.filter((wrong) => wrong !== 'http://web.example.org'), 'https://web.games.example', GAMES]) expect(await ancestors(value), value).toBe("frame-ancestors 'none'")

  for (const [value, expected] of [['https://web.example.org', 'https://web.example.org'], [undefined, "'none'"]]) {
    const { headers } = await isolated.fetch(new Request(`${GAMES}/room/${'-'.repeat(43)}`), {
      GAME_ORIGIN: GAMES, WEB_ORIGIN: value, ASSETS: { fetch: async () => new Response() }, DRAFTS: { fetch: async () => new Response('page', { headers: { 'Content-Security-Policy': 'sandbox' } }) },
    })
    expect([headers.get('Content-Security-Policy'), headers.get('Cross-Origin-Embedder-Policy')]).toEqual([`sandbox, frame-ancestors ${expected}`, 'require-corp'])
  }

  const failed = await ask(`/room/${'-'.repeat(43)}`)
  expect([failed.status, failed.headers.get('Content-Security-Policy')]).toEqual([503, expect.stringMatching(/frame-ancestors 'none'$/)])
})
