/// <reference types="node" />
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer, type AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { afterAll, beforeAll, it } from 'vitest'
import type { LocalContext } from '../../../../tools/local/context.ts'
import { fillStudio, gamesWorker, studioWorker } from '../../../../tools/local/workers/studio.ts'
import { firebaseToken, keySet, PROJECT } from '../../tests/fixtures/firebase.ts'
import { buildZip, minimalGame, type ZipEntry } from '../../tests/fixtures/game-zip.ts'

// The two Workers of the local start, on real workerd and real HTTP.
const { Miniflare, convertV4MiniflareOptions, Response: RuntimeResponse } = createRequire(
  createRequire(import.meta.url).resolve('wrangler/package.json')
)('miniflare')

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

const web = 'http://localhost:5173'
const games = `http://127.0.0.1:${await freePort()}`
const context: LocalContext = {
  root: fileURLToPath(new URL('../../../..', import.meta.url)),
  state: '',
  origins: { web, studio: 'http://localhost:5174', api: 'http://localhost:1', ue: 'http://localhost:2', games },
  projectId: PROJECT,
  homeWorldId: 'lantern-bay',
  secrets: { media: '', games: crypto.randomUUID(), session: '' },
  // Only creator-a may publish to players; creator-b may upload and preview.
  account: { uid: 'creator-a', email: 'creator-a@test.invalid', password: '' },
}
const tokens = { a: await firebaseToken('creator-a'), b: await firebaseToken('creator-b') }
const refused: string[] = []

// Stands in for Engine: the only caller of the private GAME_STUDIO binding.
// The real Engine authorizes its player before this.
const engineScript = `export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url)
      if (pathname === '/list') return Response.json(await env.GAME_STUDIO.listPublished())
      if (pathname === '/launch') return Response.json(await env.GAME_STUDIO.launchPublished(await request.json()))
      // Proves that the private binding does not answer plain HTTP.
      return await env.GAME_STUDIO.fetch(request)
    } catch {
      return Response.json({ error: 'Games are unavailable' }, { status: 503 })
    }
  },
}`

let runtime: InstanceType<typeof Miniflare>
let api: string
let db: D1Database

beforeAll(async () => {
  const outboundService = (request: Request) => {
    if (request.url.startsWith('https://www.googleapis.com/service_accounts/v1/jwk/'))
      return new RuntimeResponse(JSON.stringify(keySet))
    refused.push(request.url)
    return new RuntimeResponse(null, { status: 599 })
  }
  runtime = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      host: '127.0.0.1',
      port: 0,
      workers: [
        { ...(await studioWorker(context)), outboundService },
        { ...(await gamesWorker(context)), outboundService },
        {
          name: 'engine',
          modules: true,
          script: engineScript,
          compatibilityDate: '2026-07-14',
          serviceBindings: { GAME_STUDIO: { name: 'studio', entrypoint: 'GamePlayerEntrypoint' } },
          outboundService,
        },
      ],
    })
  )
  // Not 127.0.0.1, which is the site of the games.
  api = `http://localhost:${(await runtime.ready).port}`
  db = await runtime.getD1Database('CONTENT_DB', 'studio')
  await fillStudio(context, runtime)
  // A second start finds everything in place.
  await fillStudio(context, runtime)
  await db.batch([
    db.prepare("INSERT INTO users (uid, email) VALUES ('creator-b', 'creator-b@test.invalid')"),
    db.prepare(`INSERT INTO worlds (id, owner_uid, display_name) VALUES
      ('world-a', 'creator-a', 'Synthetic A'), ('world-b', 'creator-b', 'Synthetic B')`),
  ])
}, 60_000)

afterAll(async () => {
  await runtime?.dispose()
  assert.deepEqual(refused, [], 'a Worker tried to reach the network')
})

const engine = async (path: string, body?: unknown) =>
  (await runtime.getWorker('engine')).fetch(`http://engine${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
/** Does what an operator would do in D1. */
const setGrant = async (active: boolean) => {
  const { meta } = await db
    .prepare(
      active
        ? "INSERT INTO game_publisher_grants (uid) VALUES ('creator-a')"
        : "UPDATE game_publisher_grants SET revoked_at = CURRENT_TIMESTAMP WHERE uid = 'creator-a' AND revoked_at IS NULL"
    )
    .run()
  return meta.changes > 0
}

type Point = { pointId: string; kind: string; title: string; sha256: string }
type Account = keyof typeof tokens
const as = (account: Account) => ({ Authorization: `Bearer ${tokens[account]}` })
const upload = (account: Account, archive: Uint8Array<ArrayBuffer>) => {
  const body = new FormData()
  body.set('file', new File([archive], 'game.zip'))
  return fetch(`${api}/api/game-packages`, {
    method: 'POST',
    body,
    headers: as(account),
  })
}
const post = (url: string, body: unknown, headers = {}) =>
  fetch(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  })
const act = (account: Account, action: string, pointId: string, headers = {}) =>
  post(`${api}/api/game-points/${action}`, { pointId }, { ...as(account), ...headers })
const own = async (account: Account) =>
  (await (await fetch(`${api}/api/game-points`, { headers: as(account) })).json()) as {
    canPublish: boolean
    points: Array<{ pointId: string; revision: number }>
  }
const release = async (account: Account, pointId: string, revision?: number) => {
  const seen = (await own(account)).points.find((point) => point.pointId === pointId)?.revision
  return post(
    `${api}/api/game-points/publish`,
    { pointId, revision: revision ?? seen ?? 0 },
    as(account)
  )
}
const list = async () => (await (await engine('/list')).json()) as Point[]
const launch = async (point: Pick<Point, 'pointId' | 'sha256'>, launchId: string = crypto.randomUUID()) =>
  ((await (await engine('/launch', { ...point, launchId })).json()) as {
    entryUrl: string
  } | null)?.entryUrl ?? null
const publishGame = async (entries: ZipEntry[]) => {
  const response = await upload('a', buildZip(entries))
  assert.equal(response.status, 201, await response.clone().text())
  const { pointId } = (await response.json()) as Point
  assert.equal((await release('a', pointId)).status, 204)
  return (await list()).find((point) => point.pointId === pointId)!
}
const status = async (url: string, init?: RequestInit) => (await fetch(url, init)).status

it('unknown callers are refused without reaching Firebase', async () => {
  assert.equal(await status(`${api}/api/game-points`), 401)
  const refused = await fetch(`${api}/api/game-points`, {
    headers: { Authorization: 'Bearer unknown' },
  })
  assert.deepEqual([refused.status, await refused.json()], [401, { error: 'Sign in is required' }])
})

it('hostile archives are refused by workerd and the service survives', async () => {
  const bomb = deflateRawSync(Buffer.alloc(256 * 1024 * 1024))
  const link = (0o120777 << 16) >>> 0
  const cases: Array<[ZipEntry, string]> = [
    [{ name: '../x.js', data: 'x' }, 'unsafe'],
    [{ name: 'GAME.js', data: 'x' }, 'collides'],
    [{ name: 'game.js', data: 'x' }, 'duplicate'],
    [{ name: 'link.png', data: '/etc/passwd', attributes: link }, 'links'],
    [{ name: 'x.png', data: 'x', flags: 1 }, 'encrypted'],
    [{ name: 'x.png', data: 'x', compressed: bomb, centralSize: 8 << 20 }, 'beyond its declared'],
    [{ name: 'x.png', data: 'x'.repeat(99), centralSize: 9999 }, 'does not match'],
    [{ name: 'x.svg', data: '<svg/>' }, 'file type'],
  ]
  for (const [entry, message] of cases) {
    const response = await upload('a', buildZip([...minimalGame(), entry]))
    assert.equal(response.status, 400)
    assert.match(await response.text(), new RegExp(message))
  }
  assert.equal((await upload('a', buildZip(minimalGame({}, { id: 'X' })))).status, 400)
  assert.equal((await upload('a', new Uint8Array(11 << 20))).status, 413)
  assert.deepEqual(await own('a'), { points: [], canPublish: true })
})

let first!: Point
let oldUrl!: string
it('uploads stay private, repeat safely and cannot be overwritten', async () => {
  const created = await upload('a', buildZip(minimalGame()))
  assert.equal(created.status, 201)
  const point = (await created.json()) as Point
  const repeated = await upload('a', buildZip(minimalGame()))
  assert.deepEqual([repeated.status, await repeated.json()], [200, point])
  const changed = buildZip(minimalGame({ 'game.css': 'a{}' }))
  assert.equal((await upload('a', changed)).status, 409)
  assert.deepEqual(await list(), [])
  for (const action of ['launch', 'unpublish']) {
    assert.equal((await act('b', action, point.pointId)).status, 404)
  }
  assert.equal((await release('b', point.pointId)).status, 404)
  for (const Origin of ['null', 'https://evil.test', games, web]) {
    assert.equal((await act('a', 'launch', point.pointId, { Origin })).status, 403)
  }
  assert.equal((await release('a', point.pointId)).status, 204)
  first = (await list())[0]
  assert.equal(first.pointId, point.pointId)
})

it('account b owns an identical game, previews it and cannot publish', async () => {
  const response = await upload('b', buildZip(minimalGame()))
  assert.equal(response.status, 201)
  const { pointId } = (await response.json()) as Point
  assert.notEqual(pointId, first.pointId)
  assert.equal((await release('b', pointId)).status, 403)
  assert.equal((await act('b', 'launch', pointId)).status, 200)
  assert.equal((await act('a', 'launch', pointId)).status, 404)
})

it('the private binding launches exact published versions only', async () => {
  const launchId = crypto.randomUUID()
  const url = (await launch(first, launchId))!
  const pattern = new RegExp(
    `^${games}/player/${first.pointId.slice(5)}\\.${launchId}\\.[1-9]\\d*\\.\\d{10}\\.[\\w-]{43}/${first.sha256}/index\\.html$`
  )
  assert.match(url, pattern)
  assert.equal(new URL(url).href, url)
  assert.equal(await launch({ ...first, sha256: '0'.repeat(64) }), null)
  assert.equal(await launch({ ...first, pointId: `game:${'0'.repeat(32)}` }), null)
  assert.equal(await launch(first, 'not-a-uuid'), null)
  assert.equal((await engine('/http')).status, 503)
  oldUrl = url
})

it('the game origin is read-only, strict and separate from the API', async () => {
  const folder = oldUrl.slice(0, -'index.html'.length)
  for (const [file, type] of [
    ['index.html', 'text/html; charset=utf-8'],
    ['game.js', 'text/javascript; charset=utf-8'],
    ['game.css', 'text/css; charset=utf-8'],
    ['images/tile.png', 'image/png'],
  ]) {
    const response = await fetch(folder + file, { redirect: 'error' })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Type'), type)
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff')
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Set-Cookie'), null)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null)
    const policy = response.headers.get('Content-Security-Policy')!
    assert.match(policy, /^sandbox allow-scripts; default-src 'none';/)
    assert.ok(policy.includes(`script-src ${folder};`))
    assert.ok(policy.endsWith(`frame-ancestors ${web}`))
  }
  for (const path of ['manifest.json', 'missing.js', '%69ndex.html', '../index.html', '']) {
    assert.equal(await status(folder + path), 404, path)
  }
  assert.equal(await status(`${oldUrl}?x=1`), 404)
  assert.equal(await status(oldUrl.replace('/player/', '/author/')), 404)
  assert.equal(await status(oldUrl.replace('/player/', '/p/')), 404)
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    assert.equal(await status(oldUrl, { method }), 405)
  }
  assert.equal(await status(`${games}/api/game-points`, { headers: as('a') }), 404)
  assert.equal(await status(`${games}/health`), 404)
  assert.equal(await status(oldUrl.replace(games, api)), 404)
})

it('replacing and withdrawing end every earlier ticket', async () => {
  const second = await publishGame(minimalGame({}, { version: '1.1.0' }))
  assert.equal((await list()).length, 1)
  assert.equal(await status(oldUrl), 404)
  assert.equal(await launch(first), null)
  const player = (await launch(second))!
  const preview = ((await (await act('a', 'launch', second.pointId)).json()) as {
    entryUrl: string
  }).entryUrl
  assert.deepEqual([await status(player), await status(preview)], [200, 200])
  assert.equal((await act('a', 'unpublish', second.pointId)).status, 204)
  assert.deepEqual([await status(player), await status(preview)], [404, 404])
  assert.deepEqual([await list(), await launch(second)], [[], null])
  assert.equal((await release('a', second.pointId)).status, 204)
  assert.deepEqual([await status(player), await status(preview)], [404, 404])
  assert.equal(await status((await launch(second))!), 200)
})

it('late publishes lose and a new grant never reopens an old release', async () => {
  const [point] = await list()
  const { revision } = (await own('a')).points.find((item) => item.pointId === point.pointId)!
  assert.equal((await act('a', 'unpublish', point.pointId)).status, 204)
  assert.equal((await release('a', point.pointId, revision)).status, 409)
  assert.equal((await release('a', point.pointId)).status, 204)

  const ticket = (await launch(point))!
  assert.equal(await setGrant(false), true)
  assert.equal(await setGrant(true), true)
  assert.equal(await status(ticket), 404)
  assert.deepEqual([await list(), await launch(point)], [[], null])
  assert.equal((await release('a', point.pointId)).status, 204)
  assert.equal(await status(ticket), 404)
  assert.equal(await status((await launch(point))!), 200)

  const current = (await launch(point))!
  await setGrant(false)
  assert.equal(await status(current), 404)
  assert.equal((await release('a', point.pointId)).status, 403)
  await setGrant(true)
  assert.equal((await release('a', point.pointId)).status, 204)
})
