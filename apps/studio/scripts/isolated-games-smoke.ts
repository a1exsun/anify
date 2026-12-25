// End-to-end check against real workerd, real HTTP and a real browser, all local.
//   node scripts/isolated-games-smoke.ts http
//   node scripts/isolated-games-smoke.ts browser
//   node scripts/isolated-games-smoke.ts limits
// The parts use different ports and storage, so they can run side by side.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { buildZip, minimalGame, type ZipEntry } from '../tests/fixtures/game-zip.ts'
import { startIsolatedGames } from './isolated-games.ts'

const part = process.argv[2]
const index = ['http', 'browser', 'limits'].indexOf(part)
if (index < 0) throw new Error('Choose a part: http, browser or limits')
const STUDIO_PORT = 8800 + index * 10
const WEB_PORT = STUDIO_PORT + 2
const AUTHOR_PORT = STUDIO_PORT + 3
const web = `http://localhost:${WEB_PORT}`
const author = `http://localhost:${AUTHOR_PORT}`
const services = await startIsolatedGames({ port: STUDIO_PORT, web, studio: author })
const { api, games, engine, tokens } = services
for (const fact of services.evidence) console.log(`isolated: ${fact}`)

let passed = 0
async function step(name: string, run: () => Promise<void>) {
  await run()
  passed++
  console.log(`ok: ${name}`)
}
type Point = { pointId: string; kind: string; title: string; sha256: string }
type Account = keyof typeof tokens
const as = (account: Account) => ({ Authorization: `Bearer ${tokens[account]}` })
const upload = (account: Account, archive: Uint8Array<ArrayBuffer>, headers = {}) => {
  const body = new FormData()
  body.set('file', new File([archive], 'game.zip'))
  return fetch(`${api}/api/game-packages`, {
    method: 'POST',
    body,
    headers: { ...as(account), ...headers },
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
const list = async () => (await (await fetch(`${engine}/list`)).json()) as Point[]
const launch = async (point: { pointId: string; sha256: string }, launchId: string = crypto.randomUUID()) =>
  ((await (await post(`${engine}/launch`, { ...point, launchId })).json()) as {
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

try {
  if (part === 'http') await httpChecks()
  else await browserChecks()
  console.log(`${passed} steps passed`)
} finally {
  services.stop()
}

async function httpChecks() {
  await step('unknown callers are refused without reaching Firebase', async () => {
    assert.equal(await status(`${api}/api/game-points`), 401)
    const refused = await fetch(`${api}/api/game-points`, {
      headers: { Authorization: 'Bearer unknown' },
    })
    assert.deepEqual([refused.status, await refused.json()], [401, { error: 'Unknown test account' }])
  })

  await step('hostile archives are refused by workerd and the service survives', async () => {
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
  await step('uploads stay private, repeat safely and cannot be overwritten', async () => {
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

  await step('account b owns an identical game, previews it and cannot publish', async () => {
    const response = await upload('b', buildZip(minimalGame()))
    assert.equal(response.status, 201)
    const { pointId } = (await response.json()) as Point
    assert.notEqual(pointId, first.pointId)
    assert.equal((await release('b', pointId)).status, 403)
    assert.equal((await act('b', 'launch', pointId)).status, 200)
    assert.equal((await act('a', 'launch', pointId)).status, 404)
  })

  await step('the private binding launches exact published versions only', async () => {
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
    assert.equal(await status(`${engine}/http`), 503)
    oldUrl = url
  })

  await step('the game origin is read-only, strict and separate from the API', async () => {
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

  await step('replacing and withdrawing end every earlier ticket', async () => {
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

  await step('late publishes lose and a new grant never reopens an old release', async () => {
    const [point] = await list()
    const { revision } = (await own('a')).points.find((item) => item.pointId === point.pointId)!
    assert.equal((await act('a', 'unpublish', point.pointId)).status, 204)
    assert.equal((await release('a', point.pointId, revision)).status, 409)
    assert.equal((await release('a', point.pointId)).status, 204)

    const ticket = (await launch(point))!
    assert.equal(await services.setGrant('a', false), true)
    assert.equal(await services.setGrant('a', true), true)
    assert.equal(await status(ticket), 404)
    assert.deepEqual([await list(), await launch(point)], [[], null])
    assert.equal((await release('a', point.pointId)).status, 204)
    assert.equal(await status(ticket), 404)
    assert.equal(await status((await launch(point))!), 200)

    const current = (await launch(point))!
    await services.setGrant('a', false)
    assert.equal(await status(current), 404)
    assert.equal((await release('a', point.pointId)).status, 403)
    await services.setGrant('a', true)
    assert.equal((await release('a', point.pointId)).status, 204)
  })

}

async function browserChecks() {
  const chrome = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((path) => path && existsSync(path))
  assert.ok(chrome, 'Set CHROME_PATH to a Chrome or Chromium binary')

  const probe = (name: string) =>
    readFileSync(new URL(`../tests/isolated-games/probe/${name}`, import.meta.url))
  const tile = minimalGame().find((entry) => entry.name === 'images/tile.png')!.data!
  const hostile: ZipEntry[] = [
    {
      name: 'manifest.json',
      data: '{"schemaVersion":1,"id":"probe","version":"1.0.0","title":"Probe","entry":"index.html"}',
    },
    { name: 'index.html', data: probe('index.html') },
    { name: 'probe.css', data: probe('probe.css') },
    { name: 'probe.js', data: probe('probe.js') },
    { name: 'images/tile.png', data: tile },
  ]
  const hostilePoint = await publishGame(hostile)
  const minimal = await publishGame(minimalGame())

  // Everything a game manages to send anywhere arrives at one of these two sinks.
  let hits: string[] = []
  const sink = createServer((request, response) => {
    hits.push(request.url!)
    response.setHeader('Access-Control-Allow-Origin', '*').end('')
  })
  sink.on('upgrade', (request, socket) => {
    hits.push(request.url!)
    socket.destroy()
  })
  await new Promise<void>((resolve) => sink.listen(0, '127.0.0.1', resolve))
  const http = `http://localhost:${(sink.address() as AddressInfo).port}`
  const udp = createSocket('udp4', () => hits.push('/stun'))
  await new Promise<void>((resolve) => udp.bind(0, '127.0.0.1', resolve))
  const stun = `127.0.0.1:${udp.address().port}`

  type Page = { entry: string; sandbox: boolean; policy?: string; probe: object; click?: boolean }
  type Report = {
    ready: boolean
    origin?: string
    results?: Record<string, string> & { violations: string[] }
    exited?: boolean
  }
  let page: Page
  let done: (report: Report) => void
  const hostPage = () => `<!doctype html><title>host</title><iframe id="game"></iframe><script>
    const page = ${JSON.stringify(page)}
    const frame = document.getElementById('game')
    if (page.sandbox) frame.setAttribute('sandbox', 'allow-scripts')
    frame.allow = ''; frame.referrerPolicy = 'no-referrer'
    const report = { ready: false }
    const send = () => fetch('/report', { method: 'POST', body: JSON.stringify(report) })
    const timer = setTimeout(send, page.probe.http ? 45000 : 2500)
    addEventListener('message', (event) => {
      if (event.source !== frame.contentWindow || event.data?.type !== 'anify.game.ready') return
      report.ready = true; report.origin = event.origin
      const [port] = event.ports
      port.onmessage = ({ data }) => {
        if (data.type === 'probe') { report.results = data.results; clearTimeout(timer); if (page.probe.closing) frame.remove(); setTimeout(send, 1500) }
        if (data.type === 'anify.game.exit') { report.exited = true; clearTimeout(timer); send() }
      }
      port.postMessage({ type: 'anify.game.start', v: 1, probe: page.probe })
    })
    frame.src = page.entry
  </script>`
  const host = (port: number) => {
    const server = createServer((request, response) => {
      if (request.url === '/report') {
        let body = ''
        request.on('data', (chunk) => (body += chunk))
        request.on('end', () => done(JSON.parse(body)))
        return response.end()
      }
      if (request.url!.startsWith('/open/')) {
        // Control group: the same hostile files without any isolation.
        const file = request.url!.slice('/open/'.length)
        const entry = hostile.find((item) => item.name === file)
        const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' }
        response.setHeader('Content-Type', type[file.split('.').pop() as 'js'] ?? 'text/plain')
        return response.end(entry?.data)
      }
      response.setHeader('Content-Type', 'text/html')
      if (page.policy) response.setHeader('Content-Security-Policy', page.policy)
      response.end(request.url === '/' ? hostPage() : '')
    })
    return new Promise<typeof server>((resolve) =>
      server.listen(port, '127.0.0.1', () => resolve(server))
    )
  }
  const servers = [await host(WEB_PORT), await host(AUTHOR_PORT)]
  const profile = mkdtempSync(join(tmpdir(), 'anify-isolated-chrome-'))
  const visit = async (origin: string, next: Page): Promise<Report> => {
    page = next
    hits = []
    const reported = new Promise<Report>((resolve, reject) => {
      done = resolve
      setTimeout(() => reject(new Error('The browser did not report')), 60_000).unref()
    })
    const browser = spawn(
      chrome,
      [
        '--headless=new',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
        `${origin}/`,
      ],
      { stdio: 'ignore' }
    )
    try {
      return await reported
    } finally {
      await new Promise((resolve) => {
        browser.once('exit', resolve)
        browser.kill()
      })
    }
  }

  try {
    const sibling = (await launch(minimal))!.replace('index.html', 'images/tile.png')
    const limits = { http, stun, sibling }
    // WebRTC is the known exception: see docs/game-packages.md.
    const leaks = () => hits.filter((url) => url !== '/stun')
    if (part === 'browser') await step('the browser isolates a hostile game', async () => {
      const report = await visit(web, {
        entry: (await launch(hostilePoint))!,
        sandbox: true,
        policy: `frame-src ${games}`,
        probe: limits,
      })
      const output = JSON.stringify({ ...report, reached: hits }, null, 2)
      console.log(output.replace(/\/player\/[^/]+\/[^/]+/g, '/player/<ticket>/<hash>'))
      assert.equal(report.origin, 'null')
      const { origin, referrer, violations, ...results } = report.results!
      assert.deepEqual([origin, referrer], ['null', '(empty)'])
      assert.ok(results['own image'].startsWith('no exception'))
      assert.ok(results['own style'].startsWith('no exception'))
      // sendBeacon answers true when queued, so only arrivals and violations count.
      assert.ok(violations.includes(`connect-src ${http}/beacon`))
      assert.deepEqual(leaks(), [])
    })
    if (part === 'browser') await step('closing the game sends nothing either', async () => {
      const report = await visit(web, {
        entry: (await launch(hostilePoint))!,
        sandbox: true,
        policy: `frame-src ${games}`,
        probe: { ...limits, closing: true },
      })
      assert.ok(report.results)
      assert.deepEqual(leaks(), [])
    })
    if (part === 'limits') await step('without the host frame-src policy a game can navigate itself away', async () => {
      await visit(web, { entry: (await launch(hostilePoint))!, sandbox: true, probe: limits })
      console.log(`reached without host policy: ${hits.join(', ')}`)
      assert.deepEqual(leaks(), ['/navigate'])
    })
    if (part === 'limits') await step('the control group without isolation reaches the sinks', async () => {
      await visit(web, { entry: `${web}/open/index.html`, sandbox: false, probe: limits })
      console.log(`control reached: ${[...new Set(hits)].join(', ')}`)
      for (const url of [
        ...['/fetch', '/xhr', '/ws', '/es', '/beacon', '/image.png', '/script.js', '/style.css'],
        ...['/prefetch', '/frame', '/form?', '/closing-beacon', '/closing-call'],
      ]) {
        assert.ok(hits.includes(url), `${url} should be reachable without isolation`)
      }
    })
    if (part === 'browser') await step('player and author tickets open only on their own host', async () => {
      const player = (await launch(minimal))!
      const preview = ((await (await act('a', 'launch', minimal.pointId)).json()) as {
        entryUrl: string
      }).entryUrl
      const opens = async (origin: string, entry: string) =>
        (await visit(origin, { entry, sandbox: true, probe: {} })).ready
      assert.equal(await opens(web, player), true)
      assert.equal(await opens(author, preview), true)
      assert.equal(await opens(web, preview), false)
      assert.equal(await opens(author, player), false)
    })
  } finally {
    for (const server of [...servers, sink]) {
      server.closeAllConnections()
      server.close()
    }
    udp.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
