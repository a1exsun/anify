import { afterEach, expect, it, vi } from 'vitest'
import { contentDb } from '../../tests/fixtures/content-db.ts'
import { firebaseToken, keySet, PROJECT } from '../../tests/fixtures/firebase.ts'
import { buildZip, minimalGame } from '../../tests/fixtures/game-zip.ts'
import { serveKeys } from '../../tests/fixtures/serve-keys.ts'
import app, { GamePlayerEntrypoint, GameTicketEntrypoint } from '../index.ts'
import gameOrigin, { type GameOriginEnv } from './origin.ts'

vi.mock('cloudflare:workers', () => import('../../tests/fixtures/cloudflare-workers.ts'))
serveKeys(keySet)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const STUDIO = 'https://studio.test'
const GAMES = 'https://play.games-test.example'
const WEB = 'https://web.test'
const LAUNCH_ID = '3f0c8f7e-3d54-4c9e-8a53-0d1f6f3f6a11'

// Written out here, so that a feature that leaves the list in origin.ts fails.
const DENIED =
  'accelerometer ambient-light-sensor attribution-reporting bluetooth browsing-topics camera clipboard-read clipboard-write cross-origin-isolated display-capture encrypted-media fullscreen gamepad geolocation gyroscope hid identity-credentials-get idle-detection local-fonts local-network-access magnetometer microphone midi otp-credentials payment picture-in-picture publickey-credentials-create publickey-credentials-get screen-wake-lock serial storage-access usb web-share window-management xr-spatial-tracking'
    .split(' ')
    .map((feature) => `${feature}=()`)
    .join(', ')
const policy = (own: string, ancestors: string) =>
  `sandbox allow-scripts; default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own}; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}`
/** Exact, so that an added cookie, CORS or caching header fails here too. */
function expectHeaders(response: Response, expected: Record<string, string>) {
  const headers: Record<string, string> = {}
  response.headers.forEach((value, name) => { headers[name] = value })
  delete headers['content-length']
  expect(headers).toEqual({
    'cache-control': 'no-store',
    'permissions-policy': DENIED,
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-dns-prefetch-control': 'off',
    ...expected,
  })
}
const spyOnLogs = () => (['debug', 'error', 'info', 'log', 'warn'] as const).map((method) => vi.spyOn(console, method))

/** alice holds a publisher grant, bob only creates, player owns no world and cannot upload. */
function fixture(overrides: Record<string, unknown> = {}) {
  const { db, prepare } = contentDb('alice', 'bob', 'player')
  db.exec(`INSERT INTO worlds(id,owner_uid,display_name) VALUES
    ('world-a','alice','A'), ('other','bob','B');
    INSERT INTO world_members(world_id,user_uid,role) VALUES ('world-a','bob','editor')`)
  const grant = (uid: string) =>
    db.prepare('INSERT INTO game_publisher_grants(uid) VALUES (?)').run(uid)
  const revoke = (uid: string) =>
    db
      .prepare(
        "UPDATE game_publisher_grants SET revoked_at = 'now' WHERE uid = ? AND revoked_at IS NULL"
      )
      .run(uid)
  grant('alice')
  const objects = new Map<string, Uint8Array>()
  const bucket = {
    put: vi.fn(async (key: string, value: Uint8Array) => {
      objects.set(key, value)
    }),
    get: vi.fn(async (key: string) => {
      const value = objects.get(key)
      return value ? { body: value, size: value.length } : null
    }),
    delete: vi.fn(async (keys: string[]) => keys.forEach((key) => objects.delete(key))),
  }
  const env: Record<string, unknown> = {
    ENVIRONMENT: 'test',
    FIREBASE_PROJECT_ID: PROJECT,
    CORS_ORIGIN: STUDIO,
    CONTENT_DB: { prepare },
    GAME_PACKAGES: bucket,
    GAME_ORIGIN: GAMES,
    GAME_URL_SECRET: 's'.repeat(32),
    ...overrides,
  }
  const request = async (uid: string | null, path: string, init: RequestInit = {}) =>
    app.request(
      `${STUDIO}/api${path}`,
      {
        ...init,
        headers: { ...(uid ? { Authorization: `Bearer ${await firebaseToken(uid)}` } : {}), ...init.headers },
      },
      env as unknown as Env
    )
  const upload = (
    uid: string | null,
    archive: BlobPart = buildZip(minimalGame()),
    headers: HeadersInit = {}
  ) => {
    const body = new FormData()
    body.set('file', new File([archive], 'game.zip'))
    return request(uid, '/game-packages', { method: 'POST', body, headers })
  }
  const act = (uid: string | null, action: string, pointId: unknown, headers: HeadersInit = {}) =>
    request(uid, `/game-points/${action}`, {
      method: 'POST',
      body: JSON.stringify({ pointId }),
      headers: { 'Content-Type': 'application/json', ...headers },
    })
  const points = async (uid: string) =>
    ((await (await request(uid, '/game-points')).json()) as {
      points: Array<{ pointId: string; version: string; published: boolean; revision: number }>
    }).points
  /** Publishes against the revision the author would currently see. */
  const release = async (uid: string, pointId: string, revision?: number) =>
    request(uid, '/game-points/publish', {
      method: 'POST',
      body: JSON.stringify({
        pointId,
        revision: revision ?? (await points(uid)).find((p) => p.pointId === pointId)?.revision ?? 0,
      }),
      headers: { 'Content-Type': 'application/json' },
    })
  const ctx = {} as ExecutionContext
  const engine = new GamePlayerEntrypoint(ctx, env as never)
  const originEnv = {
    ...env,
    GAME_TICKETS: new GameTicketEntrypoint(ctx, env as never),
    GAME_PLAYER_ANCESTORS: WEB,
    GAME_AUTHOR_ANCESTORS: STUDIO,
  } as unknown as GameOriginEnv
  const open = (url: string, init?: RequestInit, change: Partial<GameOriginEnv> = {}) =>
    gameOrigin.fetch(new Request(url, init), { ...originEnv, ...change })
  const publishGame = async (manifest = {}, uid = 'alice') => {
    const { pointId } = (await (
      await upload(uid, buildZip(minimalGame({}, manifest)))
    ).json()) as { pointId: string }
    expect((await release(uid, pointId)).status).toBe(204)
    const listed = (await engine.listPublished()).find((item) => item.pointId === pointId)!
    const launch = async () =>
      (await engine.launchPublished({ pointId, sha256: listed.sha256, launchId: LAUNCH_ID }))!
        .entryUrl
    return { pointId, sha256: listed.sha256, launch }
  }
  const preview = async (pointId: string) =>
    ((await (await act('alice', 'launch', pointId)).json()) as { entryUrl: string }).entryUrl
  const rows = () => db.prepare('SELECT count(*) AS n FROM game_packages').get()!.n
  return { db, env, grant, revoke, prepare, bucket, objects, request, upload, act, points, release, engine, open, publishGame, preview, rows }
}

it('keeps uploads private to their author until they are published', async () => {
  const f = fixture()
  const response = await f.upload('alice')
  expect(response.status).toBe(201)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const point = (await response.json()) as { pointId: string }
  expect(point).toEqual({
    pointId: expect.stringMatching(/^game:[0-9a-f]{32}$/),
    kind: 'game',
    title: '最小示例',
  })
  expect(await (await f.request('alice', '/game-points')).json()).toEqual({
    points: [{ ...point, version: '1.0.0', published: false, revision: 0 }],
    canPublish: true,
  })
  expect(await (await f.request('bob', '/game-points')).json()).toEqual({
    points: [],
    canPublish: false,
  })
  for (const action of ['launch', 'unpublish']) {
    expect((await f.act('bob', action, point.pointId)).status).toBe(404)
  }
  expect((await f.release('bob', point.pointId)).status).toBe(404)
  expect(await f.engine.listPublished()).toEqual([])
  const hash = f.db.prepare('SELECT content_hash FROM game_packages').get()!.content_hash as string
  expect(
    await f.engine.launchPublished({ pointId: point.pointId, sha256: hash, launchId: LAUNCH_ID })
  ).toBeNull()
})

it('requires authentication, a trusted origin and a creator', async () => {
  const f = fixture()
  expect((await f.upload(null)).status).toBe(401)
  expect((await f.request(null, '/game-points')).status).toBe(401)
  expect((await f.act(null, 'launch', 'game:x')).status).toBe(401)
  expect((await f.upload('player')).status).toBe(403)
  for (const Origin of ['null', 'https://evil.test', GAMES, WEB]) {
    expect((await f.upload('alice', undefined, { Origin })).status).toBe(403)
    expect((await f.act('alice', 'launch', 'game:x', { Origin })).status).toBe(403)
  }
  expect((await f.upload('alice', undefined, { Origin: STUDIO })).status).toBe(201)
  const cookieOnly = await f.request(null, '/game-points', { headers: { Cookie: 'token=token' } })
  expect(cookieOnly.status).toBe(401)
  expect(f.rows()).toBe(1)
  f.db.exec("INSERT INTO world_members(world_id,user_uid,role) VALUES ('world-a','player','editor')")
  expect((await f.upload('player')).status).toBe(201)
})

it('rejects malformed requests before anything is stored', async () => {
  const f = fixture()
  const post = (body: BodyInit, type?: string) =>
    f.request('alice', '/game-packages', {
      method: 'POST',
      body,
      headers: type ? { 'Content-Type': type } : {},
    })
  expect((await post('{}', 'application/json')).status).toBe(415)
  const extra = new FormData()
  extra.set('file', new File(['x'], 'a.zip'))
  extra.set('owner', 'bob')
  expect((await post(extra)).status).toBe(400)
  const text = new FormData()
  text.set('file', 'not a file')
  expect((await post(text)).status).toBe(400)
  expect((await post('broken', 'multipart/form-data; boundary=x')).status).toBe(400)
  expect((await f.upload('alice', new Uint8Array(11 << 20))).status).toBe(413)
  const invalid = await f.upload('alice', buildZip([{ name: '../x.js', data: 'x' }]))
  expect(invalid.status).toBe(400)
  expect(await invalid.json()).toMatchObject({ issues: [expect.stringContaining('unsafe')] })
  for (const body of ['{', 'null', '{}', '{"pointId":1}', '{"pointId":"game:../x"}']) {
    const response = await f.request('alice', '/game-points/launch', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
    })
    expect(response.status).toBe(400)
  }
  expect((await f.act('alice', 'launch', 'x', { 'Content-Type': 'text/plain' })).status).toBe(415)
  expect((await f.act('alice', 'delete', `game:${'0'.repeat(32)}`)).status).toBe(404)
  expect(f.bucket.put).not.toHaveBeenCalled()
})

it('makes versions immutable, increasing and owned, and repeats without side effects', async () => {
  const f = fixture()
  const first = await (await f.upload('alice')).json()
  const stored = f.objects.size
  const repeated = await f.upload('alice', buildZip(minimalGame().reverse()))
  expect(repeated.status).toBe(200)
  expect(await repeated.json()).toEqual(first)
  expect(f.objects.size).toBe(stored)

  const changed = buildZip(minimalGame({ 'game.css': 'a{}' }))
  expect((await f.upload('alice', changed)).status).toBe(409)
  expect((await f.upload('alice', buildZip(minimalGame({}, { title: 'New title' })))).status).toBe(409)
  expect((await f.upload('alice', buildZip(minimalGame({}, { version: '0.9.9' })))).status).toBe(409)
  expect((await f.upload('alice', buildZip(minimalGame({}, { version: '1.0.10' })))).status).toBe(201)
  expect((await f.upload('alice', buildZip(minimalGame({}, { version: '1.0.9' })))).status).toBe(409)
  expect(f.rows()).toBe(2)
  expect((await f.points('alice')).map((point) => point.version)).toEqual(['1.0.10', '1.0.0'])
})

it('keeps the releases of two games of one author apart', async () => {
  const f = fixture()
  const one = await f.publishGame()
  expect((await f.release('alice', one.pointId)).status).toBe(204)
  const two = await f.publishGame({ id: 'other-game' })
  expect((await f.points('alice')).map(({ pointId, revision }) => [pointId, revision])).toEqual([[one.pointId, 2], [two.pointId, 1]])
  expect((await f.act('alice', 'unpublish', two.pointId)).status).toBe(204)
  expect((await f.engine.listPublished()).map(({ pointId }) => pointId)).toEqual([one.pointId])
  expect((await f.open(await one.launch())).status).toBe(200)
})

it('cleans up failed uploads and never deletes a committed version', async () => {
  const f = fixture()
  f.bucket.put.mockRejectedValueOnce(new Error('storage down'))
  expect((await f.upload('alice')).status).toBe(503)
  expect([f.objects.size, f.rows()]).toEqual([0, 0])

  const original = f.prepare.getMockImplementation()!
  const failInsert = (commit: boolean) =>
    f.prepare.mockImplementation((sql) => {
      const query = original(sql)
      if (!sql.includes('INSERT INTO game_packages')) return query
      const { run } = query
      query.run = async () => {
        if (commit) await run()
        throw new Error('connection lost')
      }
      return query
    })
  failInsert(false)
  expect((await f.upload('alice')).status).toBe(500)
  expect([f.objects.size, f.rows()]).toEqual([0, 0])
  failInsert(true)
  expect((await f.upload('alice')).status).toBe(201)
  expect([f.objects.size, f.rows()]).toEqual([4, 1])
})

it('lets one of two racing uploads win and removes the files of the other', async () => {
  const f = fixture()
  // Holds the files of both uploads until both are on their way, so that neither sees the other in time.
  const write = f.bucket.put.getMockImplementation()!
  const meet = () => {
    let waiting = 8
    let release!: () => void
    const both = new Promise<void>((resolve) => { release = resolve })
    f.bucket.put.mockImplementation(async (key, value) => {
      if (--waiting === 0) release()
      await both
      await write(key, value)
    })
  }
  meet()
  const archives = [buildZip(minimalGame()), buildZip(minimalGame({ 'game.css': 'a{}' }))]
  const statuses = await Promise.all(archives.map(async (zip) => (await f.upload('alice', zip)).status))
  expect(statuses.sort()).toEqual([201, 409])
  expect([f.objects.size, f.rows()]).toEqual([4, 1])
  const same = buildZip(minimalGame({}, { version: '2.0.0' }))
  meet()
  const twins = await Promise.all([f.upload('alice', same), f.upload('alice', same)])
  expect(twins.map((response) => response.status).sort()).toEqual([200, 201])
  expect(await twins[0].json()).toEqual(await twins[1].json())
  expect([f.objects.size, f.rows()]).toEqual([8, 2])
})

it('limits publishing to authors with the permission and keeps one version per game', async () => {
  const f = fixture()
  const mine = (await (
    await f.upload('bob', buildZip(minimalGame({}, { id: 'bob-game' })))
  ).json()) as { pointId: string }
  expect((await f.release('bob', mine.pointId)).status).toBe(403)
  expect((await f.act('bob', 'launch', mine.pointId)).status).toBe(200)

  const one = await f.publishGame()
  const oldUrl = await one.launch()
  expect((await f.open(oldUrl)).status).toBe(200)
  expect((await f.release('alice', one.pointId)).status).toBe(204)
  expect((await f.open(oldUrl)).status).toBe(404)
  expect((await f.act('bob', 'unpublish', one.pointId)).status).toBe(404)

  const two = await f.publishGame({ version: '2.0.0' })
  expect((await f.engine.listPublished()).map((item) => item.pointId)).toEqual([two.pointId])
  expect((await f.open(oldUrl)).status).toBe(404)
  expect(
    await f.engine.launchPublished({ pointId: one.pointId, sha256: one.sha256, launchId: LAUNCH_ID })
  ).toBeNull()
})

it('ends player and author tickets as soon as a game is withdrawn', async () => {
  const f = fixture()
  const game = await f.publishGame()
  const player = await game.launch()
  const author = await f.preview(game.pointId)
  expect((await f.open(player)).status).toBe(200)
  expect((await f.open(author)).status).toBe(200)

  expect((await f.act('alice', 'unpublish', game.pointId)).status).toBe(204)
  expect((await f.open(player)).status).toBe(404)
  expect((await f.open(author)).status).toBe(404)
  expect(await f.engine.listPublished()).toEqual([])
  expect(
    await f.engine.launchPublished({ pointId: game.pointId, sha256: game.sha256, launchId: LAUNCH_ID })
  ).toBeNull()

  // A new author ticket still cannot be framed by Web or relabelled for players.
  const later = await f.preview(game.pointId)
  expect((await f.open(later)).headers.get('Content-Security-Policy')).toContain(
    `frame-ancestors ${STUDIO}`
  )
  expect((await f.open(later.replace('/author/', '/player/'))).status).toBe(404)
  expect((await f.release('alice', game.pointId)).status).toBe(204)
  expect((await f.open(player)).status).toBe(404)
  expect((await f.open(later)).status).toBe(404)
})

it('never reopens a release through a later grant, even if nobody looked in between', async () => {
  const f = fixture()
  const game = await f.publishGame()
  const player = await game.launch()
  const valid = { pointId: game.pointId, sha256: game.sha256, launchId: LAUNCH_ID }
  f.revoke('alice')
  f.grant('alice')
  expect((await f.open(player)).status).toBe(404)
  expect(await f.engine.launchPublished(valid)).toBeNull()
  expect(await f.engine.listPublished()).toEqual([])
  expect(await f.points('alice')).toMatchObject([{ published: false, revision: 1 }])

  expect((await f.release('alice', game.pointId)).status).toBe(204)
  expect(await f.engine.listPublished()).toHaveLength(1)
  expect((await f.open(player)).status).toBe(404)
  expect(new URL(await game.launch()).pathname).toContain(`.${LAUNCH_ID}.2.`)
})

it('closes games while the grant is revoked but keeps private previews', async () => {
  const f = fixture()
  const game = await f.publishGame()
  const player = await game.launch()
  f.revoke('alice')
  expect((await f.open(player)).status).toBe(404)
  expect(await f.engine.listPublished()).toEqual([])
  expect((await f.release('alice', game.pointId)).status).toBe(403)
  expect((await f.open(await f.preview(game.pointId))).status).toBe(200)
  expect((await f.act('alice', 'unpublish', game.pointId)).status).toBe(204)
})

it('keeps the grant history so that an id can never be used twice', () => {
  const { db, revoke } = fixture()
  const { grant_id: id } = db.prepare('SELECT grant_id FROM game_publisher_grants').get()!
  expect(() => db.exec("INSERT INTO game_publisher_grants(uid) VALUES ('alice')")).toThrow()
  expect(() => db.exec("UPDATE game_publisher_grants SET uid = 'bob'")).toThrow()
  revoke('alice')
  expect(() => db.exec('UPDATE game_publisher_grants SET revoked_at = NULL')).toThrow('only be')
  expect(() => db.exec('DELETE FROM game_publisher_grants')).toThrow('never reused')
  expect(() =>
    db.prepare("INSERT INTO game_publisher_grants(grant_id, uid) VALUES (?, 'alice')").run(id)
  ).toThrow()
})

it('refuses a late publish after a withdrawal or another publish', async () => {
  const f = fixture()
  const one = (await (await f.upload('alice')).json()) as { pointId: string }
  const two = (await (
    await f.upload('alice', buildZip(minimalGame({}, { version: '2.0.0' })))
  ).json()) as { pointId: string }
  // Withdrawing before the first publish arrives still wins.
  expect((await f.act('alice', 'unpublish', one.pointId)).status).toBe(204)
  expect((await f.release('alice', one.pointId, 0)).status).toBe(409)
  expect((await f.release('alice', one.pointId, 1)).status).toBe(204)
  // A replacement prepared at revision 2 arrives after the withdrawal.
  expect((await f.act('alice', 'unpublish', one.pointId)).status).toBe(204)
  expect((await f.release('alice', two.pointId, 2)).status).toBe(409)
  expect(await f.engine.listPublished()).toEqual([])

  const races = await Promise.all([
    f.release('alice', one.pointId, 3),
    f.release('alice', two.pointId, 3),
  ])
  expect(races.map((response) => response.status).sort()).toEqual([204, 409])
  expect(await f.engine.listPublished()).toHaveLength(1)
  // Withdrawing through any version closes the game, whichever version is open.
  expect((await f.act('alice', 'unpublish', one.pointId)).status).toBe(204)
  expect(await f.engine.listPublished()).toEqual([])
  for (const [revision, status] of [[-1, 409], [1.5, 400], ['3', 400], [null, 409], [99, 409]]) {
    const response = await f.request('alice', '/game-points/publish', {
      method: 'POST',
      body: JSON.stringify({ pointId: one.pointId, revision }),
      headers: { 'Content-Type': 'application/json' },
    })
    expect([revision, response.status]).toEqual([revision, status])
  }
  expect((await f.act('alice', 'publish', one.pointId)).status).toBe(400)
})

it('keeps identical games of two authors apart', async () => {
  const f = fixture()
  f.grant('bob')
  const a = await f.publishGame()
  const b = await f.publishGame({}, 'bob')
  expect(a.sha256).toBe(b.sha256)
  expect(a.pointId).not.toBe(b.pointId)
  expect(await f.engine.listPublished()).toHaveLength(2)
  for (const action of ['unpublish', 'launch']) {
    expect((await f.act('bob', action, a.pointId)).status).toBe(404)
  }
  expect((await f.release('bob', a.pointId)).status).toBe(404)
  const [playerA, playerB] = [await a.launch(), await b.launch()]
  expect((await f.act('bob', 'unpublish', b.pointId)).status).toBe(204)
  f.revoke('bob')
  expect((await f.open(playerA)).status).toBe(200)
  expect((await f.open(playerB)).status).toBe(404)
  expect(await f.engine.listPublished()).toMatchObject([{ pointId: a.pointId }])
  // One author's ticket cannot be pointed at the other author's copy.
  const swapped = playerA.replace(a.pointId.slice(5), b.pointId.slice(5))
  expect((await f.open(swapped)).status).toBe(404)
})

it('answers Engine only for an exact published version and fails loudly', async () => {
  const f = fixture()
  const { pointId, sha256 } = await f.publishGame()
  const valid = { pointId, sha256, launchId: LAUNCH_ID }
  expect(await f.engine.listPublished()).toEqual([
    { pointId, kind: 'game', title: '最小示例', sha256 },
  ])
  expect(await f.engine.launchPublished(valid)).toEqual({
    entryUrl: expect.stringMatching(
      new RegExp(
        `^https://play\\.games-test\\.example/player/${pointId.slice(5)}\\.${LAUNCH_ID}\\.1\\.\\d{10}\\.[A-Za-z0-9_-]{43}/${sha256}/index\\.html$`
      )
    ),
  })
  for (const change of [
    { pointId: 'minimal-game' },
    { pointId: `game:${'0'.repeat(32)}` },
    { sha256: '0'.repeat(64) },
    { sha256: sha256.toUpperCase() },
    { launchId: 'x' },
    { launchId: '00000000-0000-0000-0000-000000000000' },
    { launchId: LAUNCH_ID.toUpperCase() },
    { launchId: LAUNCH_ID.replace('-4c9e-', '-1c9e-') },
  ]) {
    expect(await f.engine.launchPublished({ ...valid, ...change })).toBeNull()
  }
  expect(await f.engine.launchPublished(null as never)).toBeNull()
  f.prepare.mockImplementation(() => {
    throw new Error('database down')
  })
  await expect(f.engine.listPublished()).rejects.toThrow()
  await expect(f.engine.launchPublished(valid)).rejects.toThrow()
})

it.each([
  ['no bucket', { GAME_PACKAGES: undefined }],
  ['no origin', { GAME_ORIGIN: undefined }],
  ['a short secret', { GAME_URL_SECRET: 'short' }],
  ['the Studio origin', { GAME_ORIGIN: STUDIO }],
  ['a sibling subdomain', { CORS_ORIGIN: 'https://a.anify.ai', GAME_ORIGIN: 'https://b.anify.ai' }],
  ['another port', { CORS_ORIGIN: 'http://localhost:1', GAME_ORIGIN: 'http://localhost:2' }],
  ['plain HTTP', { GAME_ORIGIN: 'http://play.games-test.example' }],
  ['an origin with a path', { GAME_ORIGIN: `${GAMES}/x` }],
  ['a wildcard', { GAME_ORIGIN: 'https://*.games-test.example' }],
])('fails closed with %s', async (_label, overrides) => {
  const f = fixture(overrides)
  expect((await f.upload('alice')).status).toBe(503)
  expect((await f.request('alice', '/game-points')).status).toBe(503)
  await expect(f.engine.listPublished()).rejects.toThrow('not configured')
  expect(f.bucket.put).not.toHaveBeenCalled()
})

it('serves package files with a policy bound to the ticket folder and logs no ticket', async () => {
  const f = fixture()
  const logs = spyOnLogs()
  const game = await f.publishGame()
  const entry = await game.launch()
  const folder = entry.slice(0, -'index.html'.length)
  for (const [file, type] of [
    ['index.html', 'text/html; charset=utf-8'],
    ['game.js', 'text/javascript; charset=utf-8'],
    ['game.css', 'text/css; charset=utf-8'],
    ['images/tile.png', 'image/png'],
  ]) {
    const response = await f.open(folder + file)
    expect(response.status).toBe(200)
    expectHeaders(response, {
      'content-type': type,
      'content-security-policy': policy(folder, WEB),
      'cross-origin-resource-policy': 'cross-origin',
      ...(file === 'index.html' && { 'cross-origin-embedder-policy': 'require-corp' }),
    })
  }
  const head = await f.open(entry, { method: 'HEAD' })
  expect([head.status, await head.text()]).toEqual([200, ''])
  for (const ancestors of [undefined, '*', `${WEB} *`, GAMES, 'https://www.games-test.example']) {
    const response = await f.open(entry, {}, { GAME_PLAYER_ANCESTORS: ancestors })
    expect(response.headers.get('Content-Security-Policy')).toMatch(/frame-ancestors 'none'$/)
  }
  for (const log of logs) expect(log).not.toHaveBeenCalled()
})

it('refuses every request that is not an exact, current ticket and logs none', async () => {
  const f = fixture()
  const logs = spyOnLogs()
  const expectRefused = (response: Response, extra = {}) =>
    expectHeaders(response, { 'content-security-policy': policy("'none'", "'none'"), 'cross-origin-resource-policy': 'same-origin', ...extra })
  const game = await f.publishGame()
  const other = await f.publishGame({ id: 'other-game' })
  const entry = await game.launch()
  const [, , , audience, ticket, hash] = entry.split('/')
  const otherHash = other.sha256
  for (const url of [
    `${GAMES}/`,
    `${GAMES}/api/game-points`,
    `${GAMES}/index.html`,
    `${GAMES}/${audience}/${ticket}/${hash}/`,
    `${GAMES}/${audience}/${ticket}/${hash}/manifest.json`,
    `${GAMES}/${audience}/${ticket}/${hash}/missing.png`,
    `${GAMES}/${audience}/${ticket}/${hash}/%69ndex.html`,
    `${GAMES}/${audience}/${ticket}/${hash}/x/..%2findex.html`,
    `${GAMES}/${audience}/${ticket}/${otherHash}/index.html`,
    `${GAMES}/author/${ticket}/${hash}/index.html`,
    `${GAMES}/${audience}/${ticket.slice(0, -1)}${ticket.endsWith('A') ? 'Q' : 'A'}/${hash}/index.html`,
    `${GAMES}/${audience}/${ticket.replace(/\.1\./, '.2.')}/${hash}/index.html`,
    `${GAMES}/${audience}/${ticket.replace(/\.1\./, '.01.')}/${hash}/index.html`,
    `${GAMES}/${audience}/${other.pointId.slice(5)}${ticket.slice(32)}/${hash}/index.html`,
    `${GAMES}/p/${ticket}/${hash}/index.html`,
    `${entry}?x=1`,
    entry.replace(GAMES, STUDIO),
  ]) {
    const response = await f.open(url)
    expect([url, response.status]).toEqual([url, 404])
    expectRefused(response)
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    const response = await f.open(entry, { method })
    expect(response.status).toBe(405)
    expectRefused(response, { allow: 'GET, HEAD' })
  }
  expect((await f.open(entry, {}, { GAME_URL_SECRET: 'x'.repeat(32) })).status).toBe(404)
  const failing = () => Promise.reject(new Error('down'))
  for (const url of [entry, `${GAMES}/room/${'k'.repeat(43)}`]) expect((await f.open(url, {}, { GAME_TICKETS: { isCurrent: failing, fetch: failing } })).status).toBe(503)
  vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000 })
  expect((await f.open(entry)).status).toBe(404)
  for (const log of logs) expect(log).not.toHaveBeenCalled()
})
