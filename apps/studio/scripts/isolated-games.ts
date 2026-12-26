// Runs Studio, the game origin and their storage on this machine only.
//   node scripts/isolated-games.ts     keeps running until Ctrl+C, then deletes all data
// The operating system blocks every non-loopback connection of the started
// processes, and this is checked before the first write.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const WRANGLER = join(ROOT, 'node_modules/wrangler/bin/wrangler.js')
const NETWORK_POLICY = `(version 1)
(allow default)
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*"))
(allow network-outbound (remote unix-socket))`

export type IsolatedGames = {
  api: string
  games: string
  engine: string
  state: string
  /** WRANGLER_REGISTRY_PATH for another local Worker that binds to Studio. */
  registry: string
  tokens: { a: string; b: string }
  evidence: string[]
  /** Grants or revokes the publishing permission, as an operator would in D1. */
  setGrant: (account: 'a' | 'b', active: boolean) => Promise<boolean>
  stop: () => void
}

export async function startIsolatedGames({
  port = 8790,
  web = 'http://localhost:5173',
  studio = 'http://localhost:5174',
} = {}): Promise<IsolatedGames> {
  if (process.platform !== 'darwin') {
    throw new Error('The isolated environment needs the macOS sandbox to block outbound traffic')
  }
  const evidence: string[] = []
  const check = (passed: boolean, fact: string) => {
    if (!passed) throw new Error(`Isolation check failed, nothing was written: ${fact}`)
    evidence.push(fact)
  }

  // realpath: /var is a link on macOS and the sandbox sees resolved paths.
  const state = mkdtempSync(join(realpathSync(tmpdir()), 'anify-isolated-games-'))
  chmodSync(state, 0o700)
  const secretFile = (name: string, value: unknown) => {
    const path = join(state, name)
    writeFileSync(path, JSON.stringify(value, null, 2), { mode: 0o600 })
    return path
  }
  // Long enough for an environment that stays open for days.
  const token = (uid: string) => firebaseToken(uid, {}, { expires: '30d' })
  const tokens = { a: await token('creator-a'), b: await token('creator-b') }
  const secret = randomBytes(32).toString('hex')
  const games = `http://127.0.0.1:${port}`
  const common = { compatibility_date: '2026-07-16', observability: { enabled: false } }
  const bucket = [{ binding: 'GAME_PACKAGES', bucket_name: 'isolated-games' }]
  const entry = (name: string) => join(ROOT, 'tests/isolated-games', name)
  const configs: Record<string, Record<string, unknown>> = {
    gateway: {
      ...common,
      name: 'isolated-games-gateway',
      main: entry('gateway.ts'),
      services: [
        { binding: 'STUDIO', service: 'isolated-games-studio' },
        { binding: 'GAMES', service: 'isolated-games-origin' },
      ],
    },
    studio: {
      ...common,
      compatibility_flags: ['nodejs_compat'],
      name: 'isolated-games-studio',
      main: entry('studio.ts'),
      vars: {
        ENVIRONMENT: 'isolated-test',
        FIREBASE_PROJECT_ID: PROJECT,
        CORS_ORIGIN: studio,
        GAME_ORIGIN: games,
        GAME_URL_SECRET: secret,
        TEST_KEYS: keySet,
      },
      d1_databases: [
        {
          binding: 'CONTENT_DB',
          database_name: 'isolated-games',
          database_id: '00000000-0000-0000-0000-000000000000',
          migrations_dir: join(ROOT, 'migrations'),
        },
      ],
      r2_buckets: bucket,
    },
    origin: {
      ...common,
      compatibility_flags: ['nodejs_compat'],
      name: 'isolated-games-origin',
      main: join(ROOT, 'worker/game-packages/origin.ts'),
      vars: {
        GAME_ORIGIN: games,
        GAME_URL_SECRET: secret,
        GAME_PLAYER_ANCESTORS: web,
        GAME_AUTHOR_ANCESTORS: studio,
      },
      r2_buckets: bucket,
      services: [
        {
          binding: 'GAME_TICKETS',
          service: 'isolated-games-studio',
          entrypoint: 'GameTicketEntrypoint',
        },
      ],
    },
    engine: {
      ...common,
      name: 'isolated-games-engine',
      main: entry('engine.ts'),
      services: [
        {
          binding: 'GAME_STUDIO',
          service: 'isolated-games-studio',
          entrypoint: 'GamePlayerEntrypoint',
        },
        {
          binding: 'OPERATOR',
          service: 'isolated-games-studio',
          entrypoint: 'OperatorEntrypoint',
        },
      ],
    },
  }
  const files = Object.fromEntries(
    Object.entries(configs).map(([name, config]) => [name, secretFile(`${name}.json`, config)])
  )
  secretFile('accounts.json', tokens)
  mkdirSync(join(state, 'home'))

  // A fresh HOME and a short variable list leave no Cloudflare login behind.
  const env = {
    PATH: process.env.PATH,
    HOME: join(state, 'home'),
    TMPDIR: state,
    CI: '1',
    CLOUDFLARE_CF_FETCH_ENABLED: 'false',
    WRANGLER_SEND_METRICS: 'false',
    WRANGLER_REGISTRY_PATH: join(state, 'registry'),
  }
  const sandboxed = (args: string[]) => ['-p', NETWORK_POLICY, process.execPath, ...args]
  const run = (args: string[]) =>
    spawnSync('/usr/bin/sandbox-exec', sandboxed(args), { cwd: state, env, encoding: 'utf8' })

  const children: Array<ReturnType<typeof spawn>> = []
  const stop = () => {
    for (const child of children) {
      try {
        process.kill(-child.pid!, 'SIGKILL')
      } catch {
        // Already stopped.
      }
    }
    rmSync(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }

  try {
    const text = JSON.stringify(configs)
    check(
      !/"(?:account_id|routes?|remote|kv_namespaces|durable_objects|assets)"/.test(text),
      'configuration has no account, route, remote binding, KV, Durable Object or Engine binding'
    )
    const connect = (host: string) =>
      run([
        '-e',
        `const s=require('node:net').connect(443,${JSON.stringify(host)});` +
          `s.on('connect',()=>{console.log('open');process.exit()});` +
          `s.on('error',e=>{console.log(e.code);process.exit()});setTimeout(()=>process.exit(),5000)`,
      ]).stdout.trim()
    check(connect('1.1.1.1') === 'EPERM', 'the operating system refuses outbound TCP (EPERM)')
    check(connect('127.0.0.1') === 'ECONNREFUSED', 'loopback stays reachable')
    check(!existsSync(join(state, 'data')), `storage is a new private folder: ${state}/data`)

    const d1 = (args: string[]) => {
      const result = run([
        WRANGLER,
        'd1',
        ...args,
        '--local',
        '--persist-to',
        join(state, 'data'),
        '--config',
        files.studio,
      ])
      if (result.status !== 0) throw new Error(`Local D1 failed\n${result.stderr}${result.stdout}`)
    }
    d1(['migrations', 'apply', 'CONTENT_DB'])
    // Only creator-a may publish to players; creator-b may upload and preview.
    d1([
      'execute',
      'CONTENT_DB',
      '--yes',
      '--command',
      `INSERT INTO users (uid, email) VALUES
         ('creator-a', 'creator-a@test.invalid'), ('creator-b', 'creator-b@test.invalid');
       INSERT INTO worlds (id, owner_uid, display_name) VALUES
         ('world-a', 'creator-a', 'Synthetic A'), ('world-b', 'creator-b', 'Synthetic B');
       INSERT INTO game_publisher_grants (uid) VALUES ('creator-a');`,
    ])
    check(existsSync(join(state, 'data/v3/d1')), 'migrations ran in the local folder only')

    const serve = (names: string[], servePort: number) => {
      const log = join(state, `${names[0]}.log`)
      const output = openSync(log, 'w', 0o600)
      const child = spawn(
        '/usr/bin/sandbox-exec',
        sandboxed([
          WRANGLER,
          'dev',
          '--local',
          ...names.flatMap((name) => ['--config', files[name]]),
          ...['--ip', '127.0.0.1', '--port', String(servePort), '--inspector-port', '0'],
          ...['--persist-to', join(state, 'data')],
        ]),
        { cwd: state, env, detached: true, stdio: ['ignore', output, output] }
      )
      children.push(child)
      return { child, log }
    }
    const ready = async ({ child, log }: ReturnType<typeof serve>, url: string) => {
      for (let attempt = 0; attempt < 120; attempt++) {
        if (child.exitCode !== null) break
        if (await fetch(url).then((r) => r.status < 500, () => false)) return
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      const hidden = new RegExp([tokens.a, tokens.b, secret].join('|'), 'g')
      throw new Error(`Local service did not start\n${readFileSync(log, 'utf8').replace(hidden, '***')}`)
    }
    const api = `http://localhost:${port}`
    const engine = `http://localhost:${port + 1}`
    await ready(serve(['gateway', 'studio', 'origin'], port), `${api}/health`)
    await ready(serve(['engine'], port + 1), `${engine}/list`)
    const setGrant = async (account: 'a' | 'b', active: boolean) => {
      const response = await fetch(`${engine}/grant`, {
        method: 'POST',
        body: JSON.stringify({ account, active }),
      })
      if (!response.ok) throw new Error('The grant was not changed')
      return (await response.json()) as boolean
    }
    const registry = env.WRANGLER_REGISTRY_PATH
    return { api, games, engine, state, registry, tokens, evidence, setGrant, stop }
  } catch (error) {
    stop()
    throw error
  }
}

if (import.meta.main) {
  const running = await startIsolatedGames()
  console.log(running.evidence.map((fact) => `isolated: ${fact}`).join('\n'))
  console.log(`Studio API      ${running.api}`)
  console.log(`Game origin     ${running.games}`)
  console.log(`Engine stand-in ${running.engine} (/list, /launch, /grant)`)
  console.log(`Account tokens  ${running.state}/accounts.json (a publishes, b only previews)`)
  console.log(`Dev registry    WRANGLER_REGISTRY_PATH=${running.registry}`)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      running.stop()
      process.exit()
    })
  }
  setInterval(() => {}, 1 << 30)
}
