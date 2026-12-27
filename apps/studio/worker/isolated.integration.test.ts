/// <reference types="node" />
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { LocalContext } from '../../../tools/local/context.ts'
import { gamesWorker, studioWorker } from '../../../tools/local/workers/studio.ts'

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
  expect(ids).toContain('tic-tac-toe')
  expect(games.map(({ entry }) => entry.split('/')[1])).toEqual(ids.sort())
  for (const { pointId, title } of games) {
    expect(pointId).toMatch(/^game:[0-9a-f]{32}$/)
    expect([title.zh, title.en].every(Boolean)).toBe(true)
  }
  // A new version must not change it, because the scene knows a game by it.
  expect(games.find(({ entry }) => entry.startsWith('/riichi/'))!.pointId).toBe('game:d8ab5bdbc7fe118413e00526f5a9162f')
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
    const policy = page.headers.get('Content-Security-Policy')!
    expect(policy).toMatch(/^sandbox allow-scripts; default-src 'none';/)
    expect(policy).toContain(`script-src ${origin}${folder};`)
    expect(policy).toContain("connect-src 'none'")
    expect(policy.endsWith(`frame-ancestors ${web}`)).toBe(true)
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
  const { entry } = games[0]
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
