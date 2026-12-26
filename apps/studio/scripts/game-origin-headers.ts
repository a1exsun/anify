// Checks the responses of the real game origin in real workerd, on this machine only.
//   node scripts/game-origin-headers.ts
// It starts no browser and uploads nothing: a page without scripts and its records are
// written straight into new local storage. Tickets come from the production signing
// code with a key that lives for this run, and stay in memory. Any surprise stops it.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WRANGLER = join(ROOT, 'node_modules/wrangler/bin/wrangler.js')
const PORT = 8840
const GAMES = `http://127.0.0.1:${PORT}`
const STUDIO = `http://localhost:${PORT}`
const ENGINE = `http://localhost:${PORT + 1}`
const WEB_HOST = 'http://localhost:5173'
const AUTHOR_HOST = 'http://localhost:5174'
const NETWORK_POLICY = `(version 1)
(allow default)
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))
(allow network-outbound (remote unix-socket))`

const PAGE: Record<string, { type: string; bytes: Buffer }> = {
  'index.html': {
    type: 'text/html; charset=utf-8',
    bytes: Buffer.from(
      '<!doctype html><meta charset="utf-8"><title>Static</title><link rel="stylesheet" href="static.css"><img src="images/dot.png" alt="">'
    ),
  },
  'static.css': { type: 'text/css; charset=utf-8', bytes: Buffer.from('body{margin:0}') },
  'images/dot.png': {
    type: 'image/png',
    bytes: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    ),
  },
}
// "open" is published by creator-a, "closed" belongs to creator-b and is private.
const open = { uploadId: randomBytes(16).toString('hex'), sha256: randomBytes(32).toString('hex') }
const closed = { uploadId: randomBytes(16).toString('hex'), sha256: randomBytes(32).toString('hex') }
const SEED = `
  INSERT INTO users (uid, email) VALUES
    ('creator-a', 'creator-a@test.invalid'), ('creator-b', 'creator-b@test.invalid');
  INSERT INTO game_publisher_grants (uid) VALUES ('creator-a');
  INSERT INTO game_packages
    (upload_id, owner_uid, game_id, major, minor, patch, title, content_hash) VALUES
    ('${open.uploadId}', 'creator-a', 'static-page', 1, 0, 0, 'Open', '${open.sha256}'),
    ('${closed.uploadId}', 'creator-b', 'static-page', 1, 0, 0, 'Closed', '${closed.sha256}');
  INSERT INTO game_releases (owner_uid, game_id, upload_id, grant_id, epoch)
    SELECT uid, 'static-page', '${open.uploadId}', grant_id, 1 FROM game_publisher_grants;`

if (process.platform !== 'darwin') throw new Error('This check needs the macOS sandbox')
const state = mkdtempSync(join(realpathSync(tmpdir()), 'anify-game-origin-'))
const data = join(state, 'data')
const tokens = { a: randomBytes(32).toString('hex'), b: randomBytes(32).toString('hex') }
const key = randomBytes(32).toString('hex')
const issued: string[] = []
const mask = (text: string) =>
  [tokens.a, tokens.b, key].reduce(
    (result, value) => result.replaceAll(value, '***'),
    text.replace(/\/(player|author)\/[^/\s]{80,}/g, '/$1/***')
  )
const children: ChildProcess[] = []
let output = ''
const stop = () => {
  for (const { pid } of children) {
    try {
      process.kill(-pid!, 'SIGKILL')
    } catch {
      // Already stopped.
    }
  }
  rmSync(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stop()
    process.exit(1)
  })
}

mkdirSync(join(state, 'home'))
const env = {
  PATH: process.env.PATH,
  HOME: join(state, 'home'),
  TMPDIR: state,
  CI: '1',
  CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  WRANGLER_REGISTRY_PATH: join(state, 'registry'),
  WRANGLER_SEND_METRICS: 'false',
  // Request logs would put tickets on disk.
  WRANGLER_WRITE_LOGS: 'false',
  // Shows everything that a Worker logs, so that the last step can see it.
  WRANGLER_LOG: 'log',
  // Wrangler's own trace view would store every request address, whatever the Worker logs.
  X_LOCAL_OBSERVABILITY: 'false',
} as unknown as NodeJS.ProcessEnv
const sandboxed = (args: string[]) => ['-p', NETWORK_POLICY, process.execPath, ...args]
const run = (args: string[]) =>
  spawnSync('/usr/bin/sandbox-exec', sandboxed(args), { cwd: state, env, encoding: 'utf8' })

const test = (name: string) => join(ROOT, 'tests/isolated-games', name)
const common = { compatibility_date: '2026-07-16', observability: { enabled: false } }
const bucket = [{ binding: 'GAME_PACKAGES', bucket_name: 'game-origin-check' }]
const bind = (binding: string, service: string, entrypoint?: string) => ({
  binding,
  service: `game-origin-check-${service}`,
  entrypoint,
})
const configs: Record<string, Record<string, unknown>> = {
  gateway: {
    main: test('gateway.ts'),
    services: [bind('STUDIO', 'studio'), bind('GAMES', 'origin')],
  },
  studio: {
    main: test('studio.ts'),
    compatibility_flags: ['nodejs_compat'],
    vars: {
      ENVIRONMENT: 'isolated-test',
      FIREBASE_PROJECT_ID: 'isolated-test',
      CORS_ORIGIN: AUTHOR_HOST,
      GAME_ORIGIN: GAMES,
      GAME_URL_SECRET: key,
      ISOLATED_TOKENS: tokens,
    },
    d1_databases: [
      {
        binding: 'CONTENT_DB',
        database_name: 'game-origin-check',
        database_id: '00000000-0000-0000-0000-000000000000',
        migrations_dir: join(ROOT, 'migrations'),
      },
    ],
    r2_buckets: bucket,
  },
  origin: {
    main: join(ROOT, 'worker/game-packages/origin.ts'),
    compatibility_flags: ['nodejs_compat'],
    vars: {
      GAME_ORIGIN: GAMES,
      GAME_URL_SECRET: key,
      GAME_PLAYER_ANCESTORS: WEB_HOST,
      GAME_AUTHOR_ANCESTORS: AUTHOR_HOST,
    },
    r2_buckets: bucket,
    services: [bind('GAME_TICKETS', 'studio', 'GameTicketEntrypoint')],
  },
  engine: {
    main: test('engine.ts'),
    services: [
      bind('GAME_STUDIO', 'studio', 'GamePlayerEntrypoint'),
      bind('OPERATOR', 'studio', 'OperatorEntrypoint'),
    ],
  },
}
const config = (name: string) => join(state, `${name}.json`)

/** Reads the sockets of every started process and refuses any that leave loopback. */
function checkSockets() {
  const groups = new Set(children.map(({ pid }) => String(pid)))
  const pids = execFileSync('ps', ['-axo', 'pid=,pgid=,comm='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([, group]) => groups.has(group))
  assert.ok(
    pids.some(([, , command]) => command.endsWith('workerd')),
    'workerd is not running'
  )
  const { stdout } = spawnSync(
    'lsof',
    ['-nP', '-a', '-i', '-Fn', '-p', pids.map(([pid]) => pid).join()],
    { encoding: 'utf8' }
  )
  const sockets = stdout.split('\n').filter((line) => line.startsWith('n'))
  assert.ok(sockets.length, 'no socket was seen, so nothing was checked')
  const ends = sockets.flatMap((line) => line.slice(1).split('->'))
  assert.deepEqual(
    ends.filter((end) => !/^(127\.0\.0\.1|\[::1\]):\d+$/.test(end)),
    [],
    'a socket is not on loopback'
  )
  return sockets.length
}

type Answer = { status: number; headers: Record<string, unknown>; body: Buffer }
/** Sends the path untouched; fetch would normalise it and add headers of its own. */
const send = (url: string, { method = 'GET', headers = {}, body = '' } = {}) =>
  new Promise<Answer>((resolve, reject) => {
    const { hostname, port } = new URL(url)
    const path = url.slice(new URL(url).origin.length)
    const call = request({ hostname, port, path, method, headers }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('end', () =>
        resolve({
          status: response.statusCode!,
          headers: response.headers,
          body: Buffer.concat(chunks),
        })
      )
    })
    call.on('error', reject)
    call.end(body)
  })
const json = async (url: string, body: unknown, token?: string) => {
  const answer = await send(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  })
  const text = answer.body.toString()
  return { status: answer.status, value: text ? JSON.parse(text) : null }
}
const launchPlayer = async (game: typeof open): Promise<string | null> => {
  const { value } = await json(`${ENGINE}/launch`, {
    pointId: `game:${game.uploadId}`,
    sha256: game.sha256,
    launchId: randomUUID(),
  })
  if (value) issued.push(value.entryUrl)
  return value?.entryUrl ?? null
}
const launchAuthor = async (game: typeof open, token?: string) => {
  const pointId = `game:${game.uploadId}`
  const { status, value } = await json(`${STUDIO}/api/game-points/launch`, { pointId }, token)
  if (value.entryUrl) issued.push(value.entryUrl)
  return { status, url: value.entryUrl as string }
}

// The expected policy is written out here, not imported from the code under test.
const policy = (own: string, ancestors: string) =>
  `sandbox allow-scripts; default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own}; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}`
const TRANSPORT = ['connection', 'content-length', 'date', 'keep-alive', 'transfer-encoding']

function checkHeaders({ headers }: Answer, expected: Record<string, string>) {
  const { 'permissions-policy': permissions, ...rest } = headers
  const features = String(permissions).split(', ')
  assert.deepEqual(features.filter((feature) => !/^[a-z-]+=\(\)$/.test(feature)), [])
  for (const name of ['camera', 'microphone', 'geolocation', 'usb', 'cross-origin-isolated']) {
    assert.ok(features.includes(`${name}=()`), `${name} is not denied`)
  }
  for (const name of TRANSPORT) delete rest[name]
  // Exact: an added CORS, cookie, redirect or caching header fails here too.
  assert.deepEqual(rest, {
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-dns-prefetch-control': 'off',
    ...expected,
  })
}
async function checkFile(url: string, file: string, ancestors: string) {
  const folder = url.slice(0, -'index.html'.length)
  const { type, bytes } = PAGE[file]
  for (const headers of [{}, { Origin: 'null' }, { Origin: WEB_HOST, Cookie: 'a=b' }]) {
    for (const method of ['GET', 'HEAD']) {
      const answer = await send(folder + file, { method, headers })
      assert.equal(answer.status, 200)
      assert.deepEqual(answer.body, method === 'GET' ? bytes : Buffer.alloc(0))
      checkHeaders(answer, {
        'content-type': type,
        'content-security-policy': policy(folder, ancestors),
        'cross-origin-resource-policy': 'cross-origin',
        ...(file === 'index.html' && { 'cross-origin-embedder-policy': 'require-corp' }),
      })
    }
  }
}
async function checkRefused(url: string, status = 404, options = {}) {
  const answer = await send(url, options)
  assert.equal(answer.status, status, mask(url))
  assert.equal(answer.body.length, 0)
  checkHeaders(answer, {
    'content-security-policy': policy("'none'", "'none'"),
    'cross-origin-resource-policy': 'same-origin',
    ...(status === 405 && { allow: 'GET, HEAD' }),
  })
}

let passed = 0
const step = async (name: string, check: () => Promise<void>) => {
  await check()
  checkSockets()
  passed++
  console.log(`ok: ${name}`)
}

try {
  for (const [name, value] of Object.entries(configs)) {
    const file = { ...common, name: `game-origin-check-${name}`, ...value }
    writeFileSync(config(name), JSON.stringify(file), { mode: 0o600 })
  }
  assert.ok(
    !/"(account_id|routes?|remote|kv_namespaces|durable_objects|assets)"/.test(
      JSON.stringify(configs)
    )
  )
  // 192.0.2.1 is reserved for documentation, so even a broken sandbox reaches nobody.
  const probe = run([
    '-e',
    `require('node:net').connect(443,'192.0.2.1').on('error',e=>{console.log(e.code);process.exit()});setTimeout(()=>process.exit(),3000)`,
  ])
  assert.equal(probe.stdout.trim(), 'EPERM', 'outbound connections are not blocked')
  console.log('isolated: no remote binding in the configuration, outbound TCP refused (EPERM)')

  const local = (...args: string[]) => {
    const flags = ['--local', '--persist-to', data, '--config', config('studio')]
    const result = run([WRANGLER, ...args, ...flags])
    assert.equal(result.status, 0, mask(result.stderr + result.stdout))
  }
  local('d1', 'migrations', 'apply', 'CONTENT_DB')
  local('d1', 'execute', 'CONTENT_DB', '--yes', '--command', SEED)
  const source = join(state, 'bytes')
  for (const [file, { bytes }] of Object.entries(PAGE)) {
    writeFileSync(source, bytes)
    local('r2', 'object', 'put', `game-origin-check/${open.uploadId}/${file}`, '--file', source)
  }
  console.log(`seeded: ${Object.keys(PAGE).length} static files and 2 synthetic versions`)

  const serve = (names: string[], port: number) => {
    const child = spawn(
      '/usr/bin/sandbox-exec',
      sandboxed([
        ...[WRANGLER, 'dev', '--local', '--persist-to', data],
        ...names.flatMap((name) => ['--config', config(name)]),
        ...['--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'],
      ]),
      { cwd: state, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    for (const stream of [child.stdout!, child.stderr!]) {
      stream.on('data', (chunk) => (output += chunk))
    }
    children.push(child)
  }
  const ready = async (url: string) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      const status = await send(url).then((answer) => answer.status, () => 0)
      if (status && status < 500) return
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    throw new Error('The local service did not start')
  }
  serve(['gateway', 'studio', 'origin'], PORT)
  await ready(`${STUDIO}/health`)
  serve(['engine'], PORT + 1)
  await ready(`${ENGINE}/list`)

  const player = (await launchPlayer(open))!
  const author = await launchAuthor(open, tokens.a)
  const [, , , , ticket, hash] = player.split('/')

  await step('player and author files have exactly the expected headers', async () => {
    assert.equal(author.status, 200)
    for (const file of Object.keys(PAGE)) {
      await checkFile(player, file, WEB_HOST)
      await checkFile(author.url, file, AUTHOR_HOST)
    }
  })

  await step('no ticket is issued without authorization', async () => {
    assert.equal(await launchPlayer(closed), null)
    assert.equal(await launchPlayer({ ...open, sha256: closed.sha256 }), null)
    assert.equal((await launchAuthor(open)).status, 401)
    assert.equal((await launchAuthor(open, 'unknown')).status, 401)
    assert.equal((await launchAuthor(open, tokens.b)).status, 404)
    assert.equal((await launchAuthor(closed, tokens.a)).status, 404)
  })

  await step('altered tickets and unknown paths get a bare 404', async () => {
    const folder = `${GAMES}/player/${ticket}/${hash}/`
    const forged = `${ticket.slice(0, -43)}${'A'.repeat(43)}`
    for (const url of [
      `${GAMES}/`,
      `${GAMES}/index.html`,
      `${GAMES}/health`,
      `${GAMES}/api/game-points`,
      `${GAMES}/player/${forged}/${hash}/index.html`,
      `${GAMES}/author/${ticket}/${hash}/index.html`,
      `${GAMES}/player/${ticket}/${closed.sha256}/index.html`,
      `${GAMES}/player/${closed.uploadId}${ticket.slice(32)}/${hash}/index.html`,
      folder,
      `${folder}missing.png`,
      `${folder}manifest.json`,
      `${folder}%69ndex.html`,
      `${folder}images/../../index.html`,
      `${folder}index.html?x=1`,
    ]) {
      await checkRefused(url)
    }
  })

  await step('other methods get 405, preflights included', async () => {
    const headers = {
      Origin: WEB_HOST,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization',
    }
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      await checkRefused(player, 405, { method, headers })
    }
  })

  await step('revoking the grant and withdrawing turn valid tickets into 404', async () => {
    assert.equal((await json(`${ENGINE}/grant`, { account: 'a', active: false })).value, true)
    await checkRefused(player)
    assert.equal(await launchPlayer(open), null)
    await checkFile(author.url, 'index.html', AUTHOR_HOST)
    const body = { pointId: `game:${open.uploadId}` }
    const withdrawn = await json(`${STUDIO}/api/game-points/unpublish`, body, tokens.a)
    assert.equal(withdrawn.status, 204)
    await checkRefused(author.url)
  })

  await step('no ticket was logged or written to disk', async () => {
    const signatures = issued.map((url) => url.split('/')[4].slice(-43))
    assert.equal(signatures.length, 2)
    const stored = readdirSync(state, { recursive: true })
      .map((name) => join(state, String(name)))
      .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile())
    assert.ok(stored.length)
    for (const path of stored) {
      const content = readFileSync(path)
      assert.ok(!signatures.some((signature) => content.includes(signature)), path)
    }
    // Wrangler prints one line of its own for each request. All other lines come from the Workers.
    const lines = output.split('\n')
    const logged = lines.filter((line) => !line.startsWith('[wrangler:info] '))
    assert.ok(logged.length < lines.length, 'the output of the services was not seen')
    assert.ok(
      !logged.some((line) => signatures.some((signature) => line.includes(signature))),
      'a Worker logged a ticket'
    )
  })
  console.log(`${passed} steps passed, ${checkSockets()} sockets, all on loopback`)
} catch (error) {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
  console.error(mask(text))
  if (output) console.error(mask(output).slice(-8192))
  process.exitCode = 1
} finally {
  stop()
}
