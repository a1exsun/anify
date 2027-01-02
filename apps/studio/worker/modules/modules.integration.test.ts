/// <reference types="node" />
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTestHarness } from 'wrangler'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { emptyCharacter } from '../../../../packages/module-contract/src/character.ts'
import { CHARACTER_MODEL } from '../../../../packages/module-contract/src/character-limits.ts'
import { figureParts, jpeg, pack, sampleRoom, sampleWorld, testCharacter, webp } from '../../../../packages/module-contract/tests/sample.ts'
import { buildPage } from '../../module-page/build.ts'
import { firebaseToken, keySet, PROJECT } from '../../tests/fixtures/firebase.ts'
import { startGitHub } from '../../tests/fixtures/github.ts'
import type { ImpatientModuleDraft, ObservedModulePublisher } from '../../tests/fixtures/isolated-worker.ts'
import { listenAsTwoOrigins } from '../../tests/fixtures/two-origins.ts'
import type { ToolResult } from './tools.ts'

vi.hoisted(() => {
  process.env.WRANGLER_SEND_METRICS = 'false'
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
})

const assets = mkdtempSync(join(tmpdir(), 'anify-module-page-'))
const REPO = 'somebody/anify'
const github = await startGitHub({ repo: REPO, secret: 'webhook-test' })
const worker = (name: string, vars = {}) => ({
  config: {
    name,
    main: 'tests/fixtures/isolated-worker.ts',
    compatibility_date: '2026-07-16',
    compatibility_flags: ['nodejs_compat'],
    assets: { directory: assets, binding: 'ASSETS', not_found_handling: 'single-page-application' as const, run_worker_first: ['/api/*', '/mcp', '/room*', '/world', '/world.html', '/world/*', '/character/*', '/github'] },
    vars: { ENVIRONMENT: 'test', CORS_ORIGIN: 'http://localhost', FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet, GITHUB_API: github.origin, MODULES_REPO: REPO, ...vars },
    d1_databases: [{ binding: 'CONTENT_DB', database_name: name, database_id: name, migrations_dir: 'migrations' }],
    kv_namespaces: [{ binding: 'WORLD_DATA', id: name }],
    r2_buckets: [{ binding: 'PUBLIC_FILES', bucket_name: name }],
    ratelimits: [{ name: 'SAVE_LIMIT', namespace_id: '1', simple: { limit: 60, period: 60 as const } }],
    durable_objects: { bindings: [{ name: 'MODULE_DRAFT', class_name: 'ImpatientModuleDraft' }, { name: 'MODULE_PUBLISHER', class_name: 'ObservedModulePublisher' }] },
    migrations: [{ tag: 'v1', new_sqlite_classes: ['ImpatientModuleDraft', 'ObservedModulePublisher'] }],
  },
})
const server = createTestHarness()
/** Studio, and the isolated origin for whoever has the key of a draft. */
let STUDIO: string
let ISOLATED: string
const onStudio = (path: string, init?: RequestInit) => fetch(`${STUDIO}${path}`, init)
const onIsolated = (path: string, init?: RequestInit) => fetch(`${ISOLATED}${path}`, init)
let db: D1Database
let kv: KVNamespace
let files: R2Bucket
let drafts: DurableObjectNamespace<ImpatientModuleDraft>
let publisher: DurableObjectStub<ObservedModulePublisher>

const { 'room.json': roomText, 'room.glb': roomModel, 'preview.jpg': photo } = sampleRoom()
const { place: _, ...testRoom } = JSON.parse(roomText.toString())
/** Where a room stands that has no door of its own. */
const wild = { type: 'wild' }
const at = (unit: number) => ({ type: 'apartment', building: 'first', unit })

async function rpc(uid: string, method: string, params: object = {}) {
  const response = await onStudio('/mcp', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await firebaseToken(uid)}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  expect(response.status).toBe(200)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return await response.json() as { result: any; error?: { code: number } }
}
const call = async (uid: string, name: string, args: object = {}) => (await rpc(uid, 'tools/call', { name, arguments: args })).result as ToolResult
const textOf = ({ content: [first] }: ToolResult) => (first.type === 'text' ? first.text : '')
/** The key of each draft, which only its link holds. */
const keys = new Map<string, string>()
const keyOf = (draft: string) => keys.get(draft) ?? draft
function opened(result: ToolResult) {
  const answer = JSON.parse(textOf(result))
  keys.set(answer.draft, answer.link.split('/').pop())
  return answer
}
const begin = async (uid: string, kind = 'room', place: object = wild) => opened(await call(uid, 'open', { kind, ...(kind === 'room' && { place }) })).draft as string

/** The version of a draft, as a page reads it before a change. */
async function versionOf(path: string): Promise<number> {
  const response = await onIsolated(path)
  return response.ok ? (await response.json() as { version: number }).version : 0
}
async function save(draft: string, { room = testRoom, model = roomModel, cover, version }: { room?: unknown; model?: Uint8Array; cover?: Uint8Array; version?: number | string } = {}) {
  const form = new FormData()
  form.set('version', String(version ?? await versionOf(`/room/${keyOf(draft)}/room.json`)))
  form.set('room', JSON.stringify(room))
  form.set('model', new Blob([new Uint8Array(model)]))
  if (cover) form.set('cover', new Blob([new Uint8Array(cover)]))
  return onIsolated(`/room/${keyOf(draft)}/draft`, { method: 'PUT', body: form, headers: { Origin: 'null' } })
}
const read = (draft: string, name: string) => onIsolated(`/room/${keyOf(draft)}/${name}`)

/** A page that answers each run, or does not when `answer` gives nothing. */
async function page(draft: string, answer: (code: string, version: number) => unknown = (code) => ({ value: code })) {
  const socket = new WebSocket(`${ISOLATED.replace('http', 'ws')}/room/${keyOf(draft)}/socket`)
  const seen: string[] = []
  socket.onmessage = async ({ data }) => {
    const { job, code, version, replaced } = JSON.parse(data)
    if (replaced) return seen.push('replaced')
    seen.push(code)
    const sent = await answer(code, version)
    if (sent) socket.send(typeof sent === 'string' ? sent : JSON.stringify({ job, logs: [], ms: 1, issues: [], pictures: [], ...sent }))
  }
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }))
  return { seen, close: () => new Promise((resolve) => { socket.onclose = resolve; socket.close() }) }
}

beforeAll(async () => {
  writeFileSync(join(assets, 'room.html'), (await buildPage('room', 'test')).html)
  writeFileSync(join(assets, 'world.html'), '<title>World</title>')
  writeFileSync(join(assets, 'chat.html'), '<!doctype html>\n<html><title>Chat</title></html>')
  mkdirSync(join(assets, 'gallery'))
  writeFileSync(join(assets, 'gallery/background.webp'), 'background')
  ;({ studio: STUDIO, isolated: ISOLATED } = await listenAsTwoOrigins(server, {
    root: new URL('../..', import.meta.url).pathname,
    // The second one has no repository for rooms, and the third one no origin for drafts.
    workers: [
      worker('rooms', { GITHUB_APP_ID: github.app.id, GITHUB_APP_KEY: github.app.key, GITHUB_WEBHOOK_SECRET: 'webhook-test' }),
      worker('alone'),
      worker('closed', { GAME_ORIGIN: 'http://localhost:1' }),
    ],
  }))
  await server.getWorker().applyD1Migrations('CONTENT_DB')
  const env = await server.getWorker().getEnv()
  db = env.CONTENT_DB
  kv = env.WORLD_DATA
  files = env.PUBLIC_FILES
  drafts = env.MODULE_DRAFT
  publisher = env.MODULE_PUBLISHER.getByName('modules')
  github.connect(`${STUDIO}/github`)
}, 60_000)
afterAll(async () => {
  await server.close()
  github.close()
  rmSync(assets, { recursive: true })
})

it('introduces itself to an MCP client and refuses everybody without a token', async () => {
  const { result } = await rpc('a', 'initialize')
  expect(result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'anify-studio' }, instructions: expect.stringContaining('CC BY 4.0') })
  expect((await rpc('a', 'tools/list')).result.tools.map(({ name }: { name: string }) => name)).toEqual(['open', 'run', 'submit'])
  expect((await rpc('a', 'tools/call', { name: 'other' })).error?.code).toBe(-32602)
  const uri = 'ui://anify/live.html'
  const about = { uri, mimeType: 'text/html;profile=mcp-app' }
  const { tools } = (await rpc('a', 'tools/list')).result
  expect(tools.map(({ _meta }: { _meta: object }) => _meta)).toEqual([{ ui: { resourceUri: uri, visibility: ['model'] } }, { ui: { visibility: ['model'] } }, { ui: { visibility: ['model'] } }])
  expect(tools.map(({ annotations }: { annotations: { openWorldHint: boolean } }) => annotations.openWorldHint)).toEqual([false, false, true])
  expect((await rpc('a', 'resources/list')).result.resources).toEqual([expect.objectContaining(about)])
  expect((await rpc('a', 'resources/read', { uri })).result.contents).toEqual([expect.objectContaining({
    ...about,
    text: `<!doctype html>\n<html data-studio="${ISOLATED}"><title>Chat</title></html>`,
    _meta: { ui: { csp: { connectDomains: [ISOLATED, ISOLATED.replace('http', 'ws')], resourceDomains: [ISOLATED] }, prefersBorder: true } },
  })])
  expect((await rpc('a', 'resources/read', { uri: 'ui://anify/other.html' })).error?.code).toBe(-32002)
  expect((await rpc('a', 'resources/read')).error?.code).toBe(-32602)
  expect((await rpc('a', 'resources/templates/list')).result).toEqual({ resourceTemplates: [] })
  expect((await rpc('a', 'other')).error?.code).toBe(-32601)
  const garbled = await onStudio('/mcp', { method: 'POST', body: '{"jsonrpc":', headers: { Authorization: `Bearer ${await firebaseToken('a')}` } })
  expect(await garbled.json()).toMatchObject({ id: null, error: { code: -32700 } })
  expect((await onStudio('/mcp', { method: 'POST', body: '{}' })).status).toBe(401)
  expect((await onStudio('/mcp')).status).toBe(405)
})

it('keeps a model of 3 MB and gives it back, and replaces all files or none', async () => {
  const draft = await begin('saver')
  expect((await read(draft, 'room.json')).status).toBe(404)
  const large = new Uint8Array(3 * 1024 * 1024).map((_, at) => at % 251)
  large.set(new TextEncoder().encode('glTF'))
  expect((await save(draft, { model: large, cover: photo })).status).toBe(200)
  const kept = async () => ({
    room: await (await read(draft, 'room.json')).json() as Record<string, unknown>,
    model: Buffer.from(await (await read(draft, 'room.glb')).arrayBuffer()),
    cover: Buffer.from(await (await read(draft, 'preview.jpg')).arrayBuffer()),
  })
  const before = await kept()
  expect(before.room).toEqual({ ...testRoom, version: 1, model: `${ISOLATED}/room/${keyOf(draft)}/room.glb`, preview: `${ISOLATED}/room/${keyOf(draft)}/preview.jpg` })
  expect(before.model.equals(large)).toBe(true)
  expect(before.cover.equals(photo)).toBe(true)

  const renamed = { ...testRoom, name: { zh: '新', en: 'New' } }
  for (const [wrong, issue] of [
    [{ room: renamed, cover: Buffer.alloc(100_001, 0xff) }, 'preview.jpg: is not a JPEG'],
    [{ room: renamed, model: Buffer.concat([large, Buffer.alloc(1)]) }, 'the maximum is 3145728'],
    [{ room: renamed, model: Buffer.from('no model') }, 'is not a glTF'],
    [{ room: { ...renamed, spawn: 'here' } }, 'room.json'],
    [{ room: { ...renamed, id: 'New Room' } }, 'room.json'],
    [{ room: { ...renamed, author: 'x'.repeat(81) } }, 'at most 80 characters'],
    [{ room: { ...renamed, author: 'x'.repeat(70_000) } }, 'room.json'],
  ] as const) {
    const refused = await save(draft, wrong)
    expect(refused.status).toBe(400)
    expect((await refused.json() as { issues: string[] }).issues.join()).toContain(issue)
  }
  // The answer comes before the whole body is read, so the connection may close while this still writes.
  const tooLarge = await save(draft, { model: Buffer.alloc(4 * 1024 * 1024) }).then(({ status }) => status, (error) => error.cause?.code)
  expect([413, 'ECONNRESET', 'EPIPE']).toContain(tooLarge)
  const still = await kept()
  expect(still.room).toEqual(before.room)
  // toEqual would take seconds for 3 MB.
  expect(still.model.equals(large)).toBe(true)
  expect(still.cover.equals(before.cover)).toBe(true)

  // A smaller model leaves nothing of the larger one, and the cover stays.
  expect((await save(draft, { room: { ...renamed, author: '' } })).status).toBe(200)
  const after = await kept()
  expect(after.room.name).toEqual(renamed.name)
  expect(after.model.equals(roomModel)).toBe(true)
  expect(after.cover.equals(before.cover)).toBe(true)
})

it('refuses to save over a version that the page has not seen, and tells the page the version with every run', async () => {
  for (const kind of ['room', 'world']) {
    const draft = await begin('twice', kind)
    const put = (version?: number | string) => kind === 'room' ? save(draft, { version }) : saveWorld(draft, { version })
    // Two pages save at once.
    expect((await Promise.all([put(0), put(0)])).map(({ status }) => status).sort()).toEqual([200, 409])
    expect(await (await put(1)).json()).toMatchObject({ version: 2 })
    for (const version of [0, 1, 3, 'x', '']) {
      const refused = await put(version)
      expect([refused.status, await refused.text()], `${version}`).toEqual([409, expect.stringContaining('Another page changed the draft')])
    }
    expect(await versionOf(`/${kind}/${keyOf(draft)}/${kind === 'room' ? 'room.json' : 'draft'}`)).toBe(2)
  }
  const draft = await begin('twice')
  const told: number[] = []
  const { close } = await page(draft, (_, version) => ({ value: told.push(version) }))
  await call('twice', 'run', { draft, code: '1' })
  await save(draft)
  await call('twice', 'run', { draft, code: '2' })
  expect(told).toEqual([0, 1])
  await close()
})

it('opens the address of a draft, and no other, to every origin', async () => {
  const draft = await begin('reader')
  const html = await onIsolated(`/room/${keyOf(draft)}`, { headers: { Origin: 'null' } })
  expect(html.status).toBe(200)
  expect(await html.text()).toContain('<title>Anify Studio</title>')
  expect(html.headers.get('Access-Control-Allow-Origin')).toBe('*')
  const policy = html.headers.get('Content-Security-Policy')!
  expect(policy).toMatch(/^sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; /)
  expect(policy).toContain(`connect-src blob: data: ${ISOLATED}/room/${keyOf(draft)} ${ISOLATED}/room/${keyOf(draft)}/ ${ISOLATED.replace('http', 'ws')}/room/${keyOf(draft)}/;`)
  expect(policy).not.toMatch(/unsafe-eval|allow-same-origin/)

  await save(draft, { cover: photo })
  for (const name of ['room.json', 'room.glb', 'preview.jpg']) {
    const { status, headers } = await onStudio(`/room/${draft}/${name}`, { headers: { Origin: 'https://web.test' } })
    expect([status, headers.get('Access-Control-Allow-Origin'), headers.get('Cache-Control')], name).toEqual([200, '*', 'no-store'])
  }

  const preflight = await onIsolated(`/room/${keyOf(draft)}/draft`, { method: 'OPTIONS', headers: { Origin: 'null', 'Access-Control-Request-Method': 'PUT' } })
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')
  expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
  for (const path of ['/health', '/api/worlds', '/mcp']) {
    expect((await onStudio(path, { method: 'OPTIONS', headers: { Origin: 'null' } })).headers.get('Access-Control-Allow-Origin')).toBeNull()
  }

  const unknown = 'x'.repeat(43)
  for (const path of ['/room', '/room.html', '/room/short', `/room/${unknown}`, `/room/${unknown}/room.json`, `/room/${unknown.slice(11)}/room.json`, `/room/${keyOf(draft)}/other`]) {
    expect((await onIsolated(path, { redirect: 'manual' })).status, path).toBe(404)
  }
  expect((await save(unknown)).status).toBe(404)
  await expect(page(unknown)).rejects.toBeDefined()
})

/** Nothing that shows or changes a whole draft answers here under these names. */
async function expectClosed(origin: string, room: string, world: string) {
  for (const path of [`/room/${room}`, `/room/${room}/`, `/world/${world}`, `/world/${world}/draft`, `/world/${world}/world.json`, `/world/${world}/site/background.webp`]) expect((await fetch(origin + path)).status, path).toBe(404)
  for (const path of [`/room/${room}/draft`, `/world/${world}/draft`]) expect([404, 405], path).toContain((await fetch(origin + path, { method: 'PUT', body: 'x' })).status)
  for (const path of [`/room/${room}/socket`, `/world/${world}/socket`]) {
    await expect(new Promise((resolve, reject) => Object.assign(new WebSocket(origin.replace('http', 'ws') + path), { onopen: resolve, onerror: reject })), path).rejects.toBeDefined()
  }
}

it('serves what can change a draft only on the isolated origin, and there nothing else', async () => {
  const [room, world] = [await begin('mover'), await begin('mover', 'world')]
  await save(room, { cover: photo })
  await saveWorld(world)
  await expectClosed(STUDIO, keyOf(room), keyOf(world))
  for (const path of [`/room/${keyOf(room)}/room.json`, `/room/${keyOf(room)}/room.glb`, `/world/${keyOf(world)}/trial`, `/room/%${keyOf(room).charCodeAt(0).toString(16)}${keyOf(room).slice(1)}/room.json`]) {
    expect((await onStudio(path)).status, path).toBe(404)
  }

  await expectClosed(ISOLATED, room, world)
  for (const path of ['/', '/health', '/mcp', '/api/worlds', '/github', '/gallery/background.webp', `/room/${room}/room.json`, `/world/${world}/trial`, `/room/${keyOf(room)}x/room.json`, `/x/room/${keyOf(room)}`]) {
    const { status, headers } = await onIsolated(path)
    expect([status, headers.get('Content-Security-Policy')], path).toEqual([404, expect.stringMatching(/^sandbox allow-scripts; default-src 'none'/)])
  }
})

it('says why rooms and worlds are off where the isolated origin is missing or on the site of Studio', async () => {
  await server.getWorker('closed').applyD1Migrations('CONTENT_DB')
  const token = await firebaseToken('early')
  for (const name of ['open', 'run', 'submit']) {
    const response = await server.getWorker('closed').fetch('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { kind: 'room', place: wild } } }) })
    const { result } = await response.json() as { result: ToolResult }
    expect([result.isError, textOf(result)], name).toEqual([true, expect.stringContaining('GAME_ORIGIN')])
  }
})

it('lets the ID of a draft only try it out, and gives the key to the owner alone', async () => {
  const [room, world] = [await begin('sharer'), await begin('sharer', 'world')]
  await save(room, { cover: photo })
  await saveWorld(world)
  expect([room, world].map((id) => [id.length, keyOf(id).length])).toEqual([[32, 43], [32, 43]])

  const shown = await (await onStudio(`/room/${room}/room.json`)).json() as Record<string, string>
  expect([shown.model, shown.preview]).toEqual([`${STUDIO}/room/${room}/room.glb`, `${STUDIO}/room/${room}/preview.jpg`])
  for (const path of [`/room/${room}/room.glb`, `/room/${room}/preview.jpg`, `/world/${world}/trial`]) {
    const response = await onStudio(path)
    expect(response.status, path).toBe(200)
    expect(Buffer.from(await response.arrayBuffer()).includes(keyOf(room)), path).toBe(false)
  }
  // The page passes the ID on, and is itself only there for the key.
  expect(await (await onIsolated(`/room/${keyOf(room)}`)).text()).toContain(`data-draft="${room}"`)
  await expectClosed(STUDIO, room, world)

  // On another device the owner gets the same link again.
  expect(JSON.parse(textOf(await call('sharer', 'open', { draft: room }))).link).toBe(`${ISOLATED}/room/${keyOf(room)}`)
  const list = textOf(await call('sharer', 'open', { draft: world }))
  expect(list).toContain(room)
  expect(list).not.toContain(keyOf(room))
  expect(textOf(await call('stranger', 'open', { draft: room }))).not.toContain(keyOf(room))
})

it('gives the draft to a new account with the same email', async () => {
  const draft = await begin('before')
  const token = await firebaseToken('after', { email: 'before@test.invalid' })
  const response = await onStudio('/mcp', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'open', arguments: { draft } } }),
  })
  const { result } = await response.json() as { result: ToolResult }
  expect(JSON.parse(textOf(result))).toMatchObject({ draft, link: expect.stringContaining(keyOf(draft)) })
})

it('runs the code of the owner alone, on the page that came last', async () => {
  const draft = await begin('owner')
  const nobody = await call('owner', 'run', { draft, code: 'return 1' })
  expect(nobody.isError).toBe(true)
  expect(textOf(nobody)).toContain(`Ask the user to open ${ISOLATED}/room/${keyOf(draft)}`)

  // The page of a chat comes a moment after the call of open.
  const early = call('owner', 'run', { draft, code: 'early' })
  await new Promise((resolve) => setTimeout(resolve, 300))
  const first = await page(draft)
  expect(textOf(await early)).toContain('"value":"early"')
  expect(first.seen.splice(0)).toEqual(['early'])
  const second = await page(draft, () => ({ value: 7, logs: ['hi'], issues: ['room.glb: is empty'], pictures: ['/9j/AAAA'] }))
  expect(textOf(await call('other', 'run', { draft, code: 'return 1' }))).toContain('no such draft')
  expect(textOf(await call('other', 'open', { draft }))).toContain('no such draft')
  expect(second.seen).toEqual([])

  expect(await call('owner', 'run', { draft, code: 'return 7' })).toEqual({
    isError: false,
    content: [
      { type: 'text', text: JSON.stringify({ value: 7, logs: ['hi'], ms: 1, issues: ['room.glb: is empty'] }) },
      { type: 'image', data: '/9j/AAAA', mimeType: 'image/jpeg' },
    ],
  })
  expect(first.seen).toEqual(['replaced'])
  await second.close()
  expect(textOf(await call('owner', 'run', { draft, code: 'back' }))).toContain('"value":"back"')
  await first.close()

  const wrong = await page(draft, () => ({ error: 'line 3: sofa is not defined' }))
  expect(await call('owner', 'run', { draft, code: 'sofa' })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('line 3') }] })
  await wrong.close()
  for (const answer of ['not JSON', { pictures: Array(5).fill('/9j/AAAA') }, { pictures: ['PHN2Zz4='] }, { pictures: ['/9j/' + 'A'.repeat(700_000)] }]) {
    const open = await page(draft, () => answer)
    expect(textOf(await call('owner', 'run', { draft, code: 'x' }))).toContain('cannot be passed on')
    await open.close()
  }
})

it('lets later runs wait for the one before, gives up on a silent page and ignores its late answer', async () => {
  const draft = await begin('patient')
  let running = 0
  let most = 0
  const { seen, close } = await page(draft, async (code) => {
    most = Math.max(most, ++running)
    await new Promise((resolve) => setTimeout(resolve, code === 'slow' ? 2_300 : 50))
    running -= 1
    return { value: code }
  })
  const results = await Promise.all(['1', '2', '3'].map((code) => call('patient', 'run', { draft, code })))
  expect(results.map((result) => JSON.parse(textOf(result)).value)).toEqual(['1', '2', '3'])
  expect([most, seen.length]).toEqual([1, 3])

  const [silent, next] = await Promise.all([
    call('patient', 'run', { draft, code: 'slow' }),
    new Promise((resolve) => setTimeout(resolve, 100)).then(() => call('patient', 'run', { draft, code: 'next' })),
  ])
  expect(textOf(silent)).toContain('ask the user to bring it back')
  expect(JSON.parse(textOf(next)).value).toBe('next')
  await close()
})

it('forgets a run that waited longer than an AI does', async () => {
  const draft = await begin('waiting')
  const { seen, close } = await page(draft, (code) => code !== 'silent' && { value: code })
  const [, , late] = await Promise.all(['silent', 'silent', 'late'].map(async (code, at) => {
    await new Promise((resolve) => setTimeout(resolve, at * 200))
    return call('waiting', 'run', { draft, code })
  }))
  expect([late.isError, textOf(late)]).toEqual([true, expect.stringContaining('This code did not run')])
  expect(JSON.parse(textOf(await call('waiting', 'run', { draft, code: 'again' }))).value).toBe('again')
  expect(seen).toEqual(['silent', 'silent', 'again'])
  await close()
}, 15_000)

it('limits the runs of a draft and the drafts of an account, and forgets a draft after its time', async () => {
  const draft = await begin('busy')
  await save(draft)
  const storage = await server.getWorker().getDurableObjectStorage('MODULE_DRAFT', { name: draft })
  expect(Object.keys(storage).length).toBeGreaterThan(0)
  const others = []
  for (let count = 1; count < 20; count += 1) others.push(await begin('busy'))
  const full = await call('busy', 'open', { kind: 'world' })
  expect(full.isError).toBe(true)
  expect(textOf(full)).toContain('already has 20 drafts')
  const again = JSON.parse(textOf(await call('busy', 'open', { draft })))
  expect(again).toMatchObject({ draft, link: `${ISOLATED}/room/${keyOf(draft)}` })
  expect(again.otherDrafts.map((other: { draft: string }) => other.draft).sort()).toEqual(others.sort())
  expect(JSON.parse(textOf(await call('busy', 'open', { draft: others[0] }))).otherDrafts).toContainEqual({ draft, kind: 'room', name: testRoom.name.zh, changed: expect.any(String) })

  await drafts.getByName(draft).expire()
  expect((await read(draft, 'room.glb')).status).toBe(404)
  expect((await onIsolated(`/room/${keyOf(draft)}`)).status).toBe(404)
  expect(await db.prepare('SELECT 1 FROM module_drafts WHERE id = ?').bind(draft).first()).toBeNull()
  expect((await call('busy', 'open', { kind: 'room', place: wild })).isError).toBe(false)
})

const licence = 'CC-BY-4.0'
/** A finished draft of the pink room under another ID. */
async function finished(uid: string, id: string, change = {}) {
  const draft = await begin(uid)
  expect((await save(draft, { room: { ...testRoom, id, ...change }, cover: photo })).status).toBe(200)
  return draft
}
const submit = (uid: string, draft: string) => call(uid, 'submit', { draft, licence })
const roomFiles = (id: string, room: object = { ...testRoom, id, place: wild }) => ({
  [`rooms/${id}/room.json`]: Buffer.from(JSON.stringify(room)),
  [`rooms/${id}/room.glb`]: roomModel,
  [`rooms/${id}/preview.jpg`]: photo,
})
const listed = async () => (await kv.list({ prefix: 'rooms:' })).keys.map(({ name }) => name.slice('rooms:'.length)).sort()
const eventually = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 4_000, interval: 50 })

it('submits only what is complete, of the owner and agreed to', async () => {
  const draft = await finished('writer', 'blue-room')
  const refused = async (uid: string, args: object, reason: string) => {
    const result = await call(uid, 'submit', args)
    expect([result.isError, textOf(result)]).toEqual([true, expect.stringContaining(reason)])
  }
  await refused('other', { draft, licence }, 'no such draft')
  await refused('writer', { draft }, 'becomes public under CC BY 4.0')
  await refused('writer', { draft: await begin('writer'), licence }, 'still empty')
  const bare = await begin('writer')
  await save(bare)
  await refused('writer', { draft: bare, licence }, 'preview.jpg is missing')
  await refused('writer', { draft: await finished('writer', 'blue-room', { author: '' }), licence }, 'room.json: author: must not be empty')
  expect(github.pulls).toEqual([])
})

it('names the files of a room where no repository is set up', async () => {
  const alone = server.getWorker('alone')
  await alone.applyD1Migrations('CONTENT_DB')
  const token = await firebaseToken('writer')
  const tool = async (name: string, args: object) => {
    const response = await alone.fetch('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
    return textOf((await response.json() as { result: ToolResult }).result)
  }
  const { draft, link } = JSON.parse(await tool('open', { kind: 'room', place: wild }))
  const stub = (await alone.getEnv()).MODULE_DRAFT.getByName(draft)
  await stub.save(0, testRoom, new Uint8Array(roomModel), new Uint8Array(photo))
  const answer = await tool('submit', { draft, licence })
  for (const name of ['room.json', 'room.glb', 'preview.jpg']) expect(answer).toContain(`${link}/${name}`)
  expect((await alone.fetch('/github', { method: 'POST', body: '{}' })).status).toBe(401)
})

it('opens one pull request for a room, renews it, and gives players the room while it is on dev', async () => {
  const draft = await finished('author', 'blue-room', { name: { zh: '蓝', en: 'Fixes #1, @a/b#2, //github.com and GH-3' }, description: { zh: '蓝色', en: 'Blue\r@everyone closes #1' } })
  const { pullRequest } = JSON.parse(textOf(await submit('author', draft)))
  expect(github.pulls).toHaveLength(1)
  const [pull] = github.pulls
  expect(pull).toMatchObject({ html_url: pullRequest, title: 'Room: Fixes ＃1, ＠a／b＃2, ／／github.com and GH 3', base: { ref: 'dev' }, head: { ref: 'module/rooms/blue-room' } })
  for (const text of ['蓝', '蓝色', `Author: ${testRoom.author}`, `/rooms/blue-room/preview.jpg`, 'CC BY 4.0']) expect(pull.body).toContain(text)
  expect(pull.body).toContain('\n    @everyone closes #1')
  const { message } = github.commitOf('module/rooms/blue-room')
  expect(message).toMatch(/^feat\(rooms\): Add the room blue-room, because .{20,}$/)
  expect(message).not.toMatch(/fixes/i)
  for (const secret of [draft, keyOf(draft), 'author@test.invalid', STUDIO]) expect(`${pull.body}${pull.title}${message}`).not.toContain(secret)
  const branch = github.read('module/rooms/blue-room')
  expect([...branch.keys()]).toEqual(['README.md', 'rooms/blue-room/room.json', 'rooms/blue-room/room.glb', 'rooms/blue-room/preview.jpg'])
  expect(branch.get('rooms/blue-room/room.glb')!.equals(roomModel)).toBe(true)

  await save(draft, { room: { ...testRoom, id: 'blue-room', name: { zh: '蓝', en: 'Bluer' } } })
  expect(JSON.parse(textOf(await submit('author', draft))).pullRequest).toBe(pullRequest)
  expect(github.pulls.map(({ title }) => title)).toEqual(['Room: Bluer'])
  // One commit on top of dev, also after the second time.
  expect(github.commitOf('module/rooms/blue-room').parents).toEqual([github.commitOf('dev').sha])
  expect(textOf(await submit('thief', await finished('thief', 'blue-room')))).toContain('belongs to another room')

  expect(await listed()).toEqual([])
  expect(await github.merge(1)).toBe(202)
  await eventually(async () => expect(await listed()).toEqual(['blue-room']))
  // The addresses that the command of Engine writes too, which its own test checks.
  const key = (name: 'room.glb' | 'preview.jpg') => `modules/rooms/${createHash('sha256').update(sampleRoom()[name]).digest('hex')}.${name.split('.')[1]}`
  expect(await kv.get('rooms:blue-room', 'json')).toEqual({
    ...testRoom, id: 'blue-room', name: { zh: '蓝', en: 'Bluer' }, place: wild, model: `/r2/${key('room.glb')}`, preview: `/r2/${key('preview.jpg')}`,
  })
  expect((await kv.getWithMetadata('rooms:blue-room')).metadata).toEqual({ tree: expect.stringMatching(/^[0-9a-f]{40}$/), revision: 1 })
  const stored = (await files.get(key('room.glb')))!
  expect(stored.httpMetadata?.contentType).toBe('model/gltf-binary')
  expect(Buffer.from(await stored.arrayBuffer()).equals(roomModel)).toBe(true)

  expect(textOf(await submit('author', draft))).toContain('already in the game')
  // The merge also removed the branch. A change of the room on dev is a new pull request, and its commit says so.
  expect([...github.refs.keys()]).toEqual(['dev'])
  await save(draft, { room: { ...testRoom, id: 'blue-room' } })
  expect((await submit('author', draft)).isError).toBe(false)
  expect(github.pulls).toHaveLength(2)
  const update = github.commitOf('module/rooms/blue-room').message
  expect(update).toMatch(/^feat\(rooms\): Update the room blue-room, because /)
  // commitlint.config.ts, for the shortest and the longest ID.
  for (const text of [message, update]) for (const length of [2, 40]) expect(Math.abs(text.length - 'blue-room'.length + length - 140)).toBeLessThanOrEqual(60)
  await github.closePull(2)

  expect(await github.revert('blue-room')).toBe(202)
  await eventually(async () => expect(await listed()).toEqual([]))
  // Back again with the same content as before.
  await github.push(roomFiles('blue-room'))
  await eventually(async () => expect(await listed()).toEqual(['blue-room']))
  await github.revert('blue-room')
  await eventually(async () => expect(await listed()).toEqual([]))
})

it('opens another pull request on the new dev when the last one is merged while its update arrives', async () => {
  const draft = await finished('late', 'late-room')
  await submit('late', draft)
  const first = github.pulls.at(-1)!
  await save(draft, { room: { ...testRoom, id: 'late-room', name: { zh: '晚', en: 'Later' } } })
  github.hooks.before = async (path) => {
    if (!path.endsWith('/git/refs/heads/module/rooms/late-room')) return
    github.hooks.before = async () => {}
    await github.merge(first.number)
  }
  const { pullRequest } = JSON.parse(textOf(await submit('late', draft)))
  const second = github.pulls.at(-1)!
  expect([second.number, second.html_url, second.state, second.title]).toEqual([first.number + 1, pullRequest, 'open', 'Room: Later'])
  expect(github.commitOf('module/rooms/late-room')).toMatchObject({ parents: [github.commitOf('dev').sha], message: expect.stringContaining('Update the room') })
  await github.closePull(second.number)
  await github.revert('late-room')
  await eventually(async () => expect(await listed()).toEqual([]))
})

it('lets an account have three open pull requests', async () => {
  const ids = ['one', 'two', 'three', 'four']
  const own = []
  for (const id of ids) own.push(await finished('eager', `room-${id}`))
  for (const draft of own.slice(0, 3)) expect((await submit('eager', draft)).isError).toBe(false)
  const before = github.pulls.length
  expect(textOf(await submit('eager', own[3]))).toContain('already has 3 rooms, worlds or characters')
  // What is refused takes no ID, and an open one can still be renewed.
  expect((await submit('eager', own[0])).isError).toBe(false)
  expect(github.pulls).toHaveLength(before)
  expect((await submit('calm', await finished('calm', 'room-four'))).isError).toBe(false)
  github.pulls.forEach((pull) => { pull.state = 'closed' })
})

it('lets an account submit one thing at a time and ten in an hour, and forgets one that never ended', async () => {
  const [first, second] = [await finished('hasty', 'hasty-one'), await finished('hasty', 'hasty-two')]
  const both = await Promise.all([submit('hasty', first), submit('hasty', second)])
  expect(both.map(({ isError }) => isError).sort()).toEqual([false, true])
  const set = (values: string) => db.prepare(`UPDATE module_submits SET ${values} WHERE owner_uid = 'hasty'`).run()
  const allowed = async () => {
    const before = github.requests.length
    const { isError } = await submit('hasty', first)
    // What is refused costs GitHub nothing.
    expect(github.requests.length > before).toBe(!isError)
    return !isError
  }
  await set('busy_until = unixepoch() + 60')
  expect(await allowed()).toBe(false)
  await set('busy_until = unixepoch() - 1, count = 9')
  expect([await allowed(), await allowed()]).toEqual([true, false])
  await set('since = since - 3600')
  expect([await allowed(), await allowed()]).toEqual([true, true])
  github.pulls.forEach((pull) => { pull.state = 'closed' })
})

it('believes only what GitHub signed about dev', async () => {
  const before = github.requests.length
  expect(await github.deliver('push', { ref: 'refs/heads/dev' }, 'wrong')).toBe(401)
  expect((await onStudio('/github', { method: 'POST', body: '{"ref":"refs/heads/dev"}', headers: { 'X-GitHub-Event': 'push' } })).status).toBe(401)
  for (const ref of ['refs/heads/main', 'refs/heads/preview', 'refs/heads/module/rooms/blue-room', 'refs/tags/dev']) expect(await github.deliver('push', { ref })).toBe(202)
  expect(await github.deliver('ping', {})).toBe(202)
  expect(await github.deliver('pull_request', { action: 'opened', pull_request: github.pulls[0] })).toBe(202)
  await new Promise((resolve) => setTimeout(resolve, 200))
  expect(github.requests.slice(before)).toEqual([])
})

it('removes the branch of a closed pull request, and no other', async () => {
  const draft = await finished('tidy', 'tidy-room')
  await submit('tidy', draft)
  const pull = structuredClone(github.pulls.at(-1)!)
  const { ref, sha } = pull.head
  github.refs.set('feature/x', sha)
  github.refs.set('module/games/a#b', sha)
  const closed = (head: object) => github.deliver('pull_request', { action: 'closed', pull_request: { ...pull, head: { ...pull.head, ...head } } })
  const before = [...github.refs.keys()]
  expect(await closed({ repo: { full_name: 'stranger/anify' } })).toBe(202)
  // The fork is gone.
  expect(await closed({ repo: null })).toBe(202)
  expect(await closed({ ref: 'feature/x' })).toBe(202)
  expect(await closed({ ref: 'dev', sha: github.refs.get('dev') })).toBe(202)
  // Submitted again since then.
  expect(await closed({ sha: '0'.repeat(40) })).toBe(202)
  expect([...github.refs.keys()]).toEqual(before)

  expect(await github.closePull(pull.number)).toBe(202)
  expect(github.refs.has(ref)).toBe(false)
  expect(await closed({})).toBe(202)
  expect(await closed({ ref: 'module/games/a#b' })).toBe(202)
  expect([...github.refs.keys()]).toEqual(before.filter((name) => name !== ref && name !== 'module/games/a#b'))
  github.refs.delete('feature/x')
})

it('takes a room on dev without an owner for that of somebody else, also before it is published', async () => {
  // This one never passes the check of the publisher.
  await github.push(roomFiles('foreign', { id: 'foreign' }))
  expect(textOf(await submit('thief', await finished('thief', 'foreign')))).toContain('belongs to another room')
  expect(await db.prepare("SELECT 1 FROM module_owners WHERE module_id = 'foreign'").first()).toBeNull()
  await eventually(async () => expect(github.statuses).toHaveLength(1))
  await github.revert('foreign')
  github.statuses.length = 0
})

it('looks once more when a push arrives during its work, one time after the other', async () => {
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  let reads = 0
  let reached = () => {}
  const working = new Promise<void>((resolve) => { reached = resolve })
  github.hooks.before = async (path) => {
    if (path.endsWith('/git/ref/heads/dev')) reads += 1
    // By now the first run knows which rooms there are.
    if (path.includes('/git/blobs/') && reads === 1) {
      reached()
      await held
    }
  }
  await github.push(roomFiles('first'))
  await working
  await github.push(roomFiles('second'))
  await github.push(roomFiles('third'))
  await new Promise((resolve) => setTimeout(resolve, 200))
  expect([reads, await listed()]).toEqual([1, []])
  release()
  await eventually(async () => expect(await listed()).toEqual(['first', 'second', 'third']))
  expect(reads).toBe(2)
  github.hooks.before = async () => {}
})

it('skips a wrong room, says so at the commit, and removes every room that is not on dev', async () => {
  await kv.put('rooms:by-hand', '{}')
  expect(textOf(await submit('calm', await finished('calm', 'by-hand')))).toContain('belongs to another room')
  const before = await kv.get('rooms:first')
  await github.push({
    ...roomFiles('first', { ...testRoom, id: 'other', place: wild }),
    ...roomFiles('Wrong'),
    ...roomFiles('extra'), 'rooms/extra/run.js': Buffer.from('1'),
    ...roomFiles('fourth'),
    'rooms/README.md': Buffer.from('Rooms'),
  })
  await eventually(async () => expect(github.statuses).toHaveLength(3))
  expect(await listed()).toEqual(['first', 'fourth', 'second', 'third'])
  expect(await kv.get('rooms:first')).toBe(before)
  const commit = github.commitOf('dev').sha
  expect(github.statuses).toEqual([
    { commit, state: 'failure', context: 'rooms/first', description: expect.stringContaining('id must be the name of its folder') },
    { commit, state: 'failure', context: 'rooms/Wrong', description: expect.stringContaining('room.json: id') },
    { commit, state: 'failure', context: 'rooms/extra', description: 'must hold exactly room.json, room.glb, preview.jpg' },
  ])
})

it('takes rooms down although another one fails, and looks again without a message', async () => {
  const [bad, sha] = [Buffer.from('{}'), createHash('sha1').update('blob 2\0{}').digest('hex')]
  let broken = true
  github.hooks.before = async (path) => { if (broken && path.endsWith(sha)) throw new Error('Broken') }
  const before = github.statuses.length
  // The broken one comes before the others on dev.
  await github.push({ ...roomFiles('first'), 'rooms/first/room.json': bad, ...roomFiles('fifth'), ...Object.fromEntries(Object.keys(roomFiles('second')).map((path) => [path, null])) })
  await eventually(async () => expect(await listed()).toEqual(['fifth', 'first', 'fourth', 'third']))
  await eventually(async () => expect((await publisher.next())! - Date.now()).toBeGreaterThan(30_000))
  expect((await publisher.next())! - Date.now()).toBeLessThan(61_000)

  broken = false
  await publisher.request()
  await eventually(async () => expect((await publisher.next())! - Date.now()).toBeGreaterThan(9 * 60_000))
  // Now it can be read, but it is none. The others were refused at this commit before, and are not told of twice.
  const told = github.statuses.slice(before).map(({ context }) => context)
  expect(told.sort()).toEqual(['rooms/Wrong', 'rooms/extra', 'rooms/first'])
  const { length } = github.requests
  await publisher.request()
  await eventually(async () => expect(github.requests.length).toBeGreaterThan(length))
  await eventually(async () => expect((await publisher.next())! - Date.now()).toBeGreaterThan(9 * 60_000))
  expect(github.requests.slice(length).filter((request) => /blobs|statuses/.test(request))).toEqual([])
})

const testBay = sampleWorld()
async function saveWorld(draft: string, { world = testBay, pictures = [], files = {}, version }: { world?: unknown; pictures?: unknown; files?: Record<string, Uint8Array>; version?: number | string } = {}) {
  const form = new FormData()
  form.set('version', String(version ?? await versionOf(`/world/${keyOf(draft)}/draft`)))
  form.set('world', typeof world === 'string' ? world : JSON.stringify(world))
  form.set('pictures', JSON.stringify(pictures))
  for (const [path, bytes] of Object.entries(files)) form.append('file', new Blob([new Uint8Array(bytes)]), path)
  return onIsolated(`/world/${keyOf(draft)}/draft`, { method: 'PUT', body: form, headers: { Origin: 'null' } })
}
const readWorld = (draft: string, name: string) => onIsolated(`/world/${keyOf(draft)}/${name}`)
/** The sample world with one picture of its own as the cover. */
const withCover = (path = 'pictures/cover.jpg') => {
  const world = structuredClone(testBay)
  for (const { metadata } of Object.values(world.locales) as (typeof testBay.locales.zh)[]) metadata.world.coverImage = path
  return world
}

it('begins only a room or a world, each with its guide and its own address', async () => {
  expect(textOf(await call('worlds', 'open'))).toContain('"room" or a "world"')
  expect((await call('worlds', 'open', { kind: 'planet' })).isError).toBe(true)
  const room = opened(await call('worlds', 'open', { kind: 'room', place: wild }))
  const world = opened(await call('worlds', 'open', { kind: 'world' }))
  expect(room).toMatchObject({ kind: 'room', link: `${ISOLATED}/room/${keyOf(room.draft)}`, guide: expect.stringContaining('PointLight') })
  expect(world).toMatchObject({ kind: 'world', link: `${ISOLATED}/world/${keyOf(world.draft)}`, guide: expect.stringContaining('fight(') })
  expect(world.otherDrafts).toEqual([{ draft: room.draft, kind: 'room', name: '', changed: expect.any(String) }])
  // What a draft is does not change when somebody asks for something else.
  expect(JSON.parse(textOf(await call('worlds', 'open', { draft: world.draft, kind: 'room' }))).kind).toBe('world')

  for (const path of [`/world/${keyOf(room.draft)}`, `/room/${keyOf(world.draft)}`, '/world', '/world.html', '/world/short', `/world/${keyOf(world.draft)}/other`, `/world/${keyOf(world.draft)}/draft`, `/world/${keyOf(world.draft)}/trial`]) {
    expect((await onIsolated(path, { redirect: 'manual' })).status, path).toBe(404)
  }
  expect((await save(world.draft)).status).toBe(404)
  expect((await saveWorld(room.draft)).status).toBe(404)
  const page = await onIsolated(`/world/${keyOf(world.draft)}`)
  expect([page.status, page.headers.get('Content-Security-Policy')]).toEqual([200, expect.stringContaining(`img-src blob: data: ${ISOLATED}/world/${keyOf(world.draft)}/;`)])
  expect(textOf(await call('worlds', 'run', { draft: world.draft, code: 'return 1' }))).toContain(`Nobody has the world open. Ask the user to open ${ISOLATED}/world/`)
})

it('keeps a world with its pictures, takes only those that are new, and stores all or nothing', async () => {
  const draft = await begin('painter', 'world')
  const [first, second] = ['pictures/cover.jpg', 'pictures/town.jpg']
  expect(await (await saveWorld(draft, { pictures: [first, second], files: { [first]: photo, [second]: photo } })).json()).toEqual({ version: 1, pictures: { [first]: 1, [second]: 1 } })
  expect(await (await saveWorld(draft, { world: withCover(), pictures: [first] })).json()).toEqual({ version: 2, pictures: { [first]: 1 } })
  expect((await readWorld(draft, second)).status).toBe(404)
  const picture = await readWorld(draft, first)
  expect([picture.headers.get('Content-Type'), picture.headers.get('Access-Control-Allow-Origin')]).toEqual(['image/jpeg', '*'])
  expect(Buffer.from(await picture.arrayBuffer()).equals(photo)).toBe(true)
  const before = await (await readWorld(draft, 'draft')).json()
  expect(before).toEqual({ version: 2, world: withCover(), pictures: { [first]: 1 } })

  for (const [wrong, issue] of [
    [{ world: '{' }, 'is no world'],
    [{ world: [] }, 'is no world'],
    [{ world: { worldId: 'x', long: '长'.repeat(300_000) } }, 'the maximum is 900000'],
    [{ pictures: 3 }, 'must be a list'],
    [{ pictures: Array.from({ length: 61 }, (_, at) => `pictures/${at}.jpg`) }, 'at most 60'],
    [{ pictures: [second] }, `${second}: was never sent`],
    [{ pictures: [first], files: { [second]: photo } }, 'not in the list'],
    [{ pictures: [second], files: { [second]: Buffer.from('no picture') } }, 'no JPEG or WebP'],
    [{ pictures: ['../secret.jpg'], files: { '../secret.jpg': photo } }, 'must be pictures/<name>'],
  ] as const) {
    const refused = await saveWorld(draft, wrong)
    expect([refused.status, await refused.text()], issue).toEqual([400, expect.stringContaining(issue)])
  }
  expect(await (await readWorld(draft, 'draft')).json()).toEqual(before)
  // Unfinished is fine.
  expect((await saveWorld(draft, { world: { worldId: 'x', locales: { zh: 3 } } })).status).toBe(200)

  const saved = await drafts.getByName(draft).files()
  expect([saved?.kind, saved?.id, [...saved!.files.keys()]]).toEqual(['world', 'x', ['world.json']])
})

it('shows the cover of a world to whoever has its ID, and always the one of now', async () => {
  const { id, link } = (await ask('painter-2', '', 'POST', { kind: 'world' })).body
  keys.set(id, link.split('/').pop())
  const [first, second] = ['pictures/first.jpg', 'pictures/second.webp']
  const other = webp(8, 8)
  const preview = async () => (await ask('painter-2')).body.drafts[0].preview as string | null
  const gone = async () => expect([await preview(), (await onStudio(`/world/${id}/cover`)).status]).toEqual([null, 404])
  await gone()

  expect((await saveWorld(id, { world: withCover(first), pictures: [first, second], files: { [first]: photo, [second]: other } })).status).toBe(200)
  expect(await preview()).toBe(`${STUDIO}/world/${id}/cover?v=1`)
  const picture = await fetch((await preview())!)
  expect(Buffer.from(await picture.arrayBuffer()).equals(photo)).toBe(true)
  expect(['Content-Type', 'X-Content-Type-Options', 'Cache-Control', 'Cross-Origin-Resource-Policy'].map((name) => picture.headers.get(name))).toEqual(['image/jpeg', 'nosniff', 'no-store', 'cross-origin'])
  // The ID leads to no other picture.
  expect((await onStudio(`/world/${id}/${second}`)).status).toBe(404)

  // Another picture, and then another one under the same name.
  await saveWorld(id, { world: withCover(second), pictures: [first, second] })
  expect(await preview()).toBe(`${STUDIO}/world/${id}/cover?v=2`)
  const changed = await fetch((await preview())!)
  expect([changed.headers.get('Content-Type'), Buffer.from(await changed.arrayBuffer()).equals(Buffer.from(other))]).toEqual(['image/webp', true])
  await saveWorld(id, { world: withCover(first), pictures: [first], files: { [first]: photo } })
  expect(await preview()).toBe(`${STUDIO}/world/${id}/cover?v=3`)

  // One of the website, one that is missing, and none.
  for (const path of ['/background.webp', second, '']) {
    await saveWorld(id, { world: withCover(first), pictures: [first] })
    expect(await preview()).not.toBeNull()
    expect((await saveWorld(id, { world: withCover(path), pictures: [first] })).status).toBe(200)
    await gone()
  }
})

it('lets players try out a finished world under a new ID for every version', async () => {
  const draft = await begin('player', 'world')
  const trial = async () => {
    const response = await readWorld(draft, 'trial')
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
    return response.ok ? await response.json() as { worldId: string; coverImage: string } : response.status
  }
  await saveWorld(draft, { pictures: ['pictures/cover.jpg'], files: { 'pictures/cover.jpg': photo } })
  // A picture that nobody uses is an issue.
  expect(await trial()).toBe(404)
  await saveWorld(draft, { world: withCover(), pictures: ['pictures/cover.jpg'] })
  const [first, same] = await Promise.all([trial(), trial()]) as { worldId: string; coverImage: string }[]
  const { name, description } = testBay.locales.en.metadata.world
  const coverImage = `/r2/trials/${draft}/${createHash('sha256').update(photo).digest('hex')}.jpg`
  expect(first).toMatchObject({ worldId: `draft-${draft}-2`, version: 2, name: { en: name }, description: { en: description }, coverImage })
  expect(same).toEqual(first)
  // One that was tried out before the answer named its version can be submitted as well.
  await drafts.getByName(draft).forgetVersionOfTrial()
  expect(await trial()).toEqual(first)
  expect((await files.get(coverImage.slice('/r2/'.length)))?.httpMetadata?.contentType).toBe('image/jpeg')
  // Only a merged world gets a place that lasts.
  expect(await files.head(coverImage.replace(`/r2/trials/${draft}/`, 'modules/worlds/'))).toBeNull()

  const { keys } = await kv.list({ prefix: `trials:worlds:draft-${draft}` })
  expect(keys.map((key) => key.name)).toEqual([`trials:worlds:draft-${draft}-2`])
  expect(Math.abs(keys[0].expiration! - Date.now() / 1000 - 30 * 24 * 60 * 60)).toBeLessThan(60)
  const { worldId, revision, locales } = await kv.get(keys[0].name, 'json') as { worldId: string; revision: number; locales: typeof testBay.locales }
  expect([worldId, revision, locales.zh.metadata.world.id, locales.zh.metadata.realms[0].id]).toEqual([first.worldId, 2, first.worldId, first.worldId])

  await saveWorld(draft)
  expect(await trial()).toMatchObject({ worldId: `draft-${draft}-3`, coverImage: '/background.webp' })
  // Nobody goes on with the version before.
  expect((await kv.list({ prefix: `trials:worlds:draft-${draft}` })).keys.map((key) => key.name)).toEqual([`trials:worlds:draft-${draft}-3`])
  expect(await files.head(coverImage.slice('/r2/'.length))).toBeNull()
  await saveWorld(draft, { world: { ...testBay, worldId: 'other' } })
  expect(await trial()).toBe(404)
})

it('gives the page the pictures of the website, and no private file', async () => {
  const draft = await begin('viewer', 'world')
  const site = async (path: string) => (await readWorld(draft, `site${path}`)).status
  const background = await readWorld(draft, 'site/background.webp')
  expect([await background.text(), background.headers.get('Content-Type')]).toEqual(['background', 'image/webp'])
  await files.put('private-adventure-media/x.jpg', 'secret')
  const published = `modules/worlds/${'a'.repeat(64)}.jpg`
  await files.put(published, 'public')
  expect(await site(`/r2/${published}`)).toBe(200)
  for (const path of ['/r2/private-adventure-media/x.jpg', '/index.html', '/gallery/background.webp', `/r2/modules/worlds/..%2F..%2Fprivate-adventure-media%2Fx.jpg`]) expect(await site(path), path).toBe(404)
})

/** What Web asks for a player. */
async function ask(uid: string, path = '', method = 'GET', body?: unknown) {
  const response = await onStudio(`/api/drafts${path}`, { method, headers: { Authorization: `Bearer ${await firebaseToken(uid)}` }, ...(body !== undefined && { body: JSON.stringify(body) }) })
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (response.status === 204 ? null : await response.json()) as any }
}
/** Submits what the draft holds now, or the version in `body`. */
const hand = async (uid: string, id: string, body: object = {}) =>
  ask(uid, `/${id}/submit`, 'POST', { licence, author: 'Lin', version: (await drafts.getByName(id).files())?.version ?? 0, ...body })
/** A new draft of a player, with what a page has saved in it. */
async function made(uid: string, room?: object, place: object = wild) {
  const { id, link } = (await ask(uid, '', 'POST', { kind: 'room', place })).body
  keys.set(id, link.split('/').pop())
  if (room) expect((await save(id, { room: { ...testRoom, author: '', ...room }, cover: photo })).status).toBe(200)
  return id as string
}

it('gives a player their own drafts in the game, and the key to nobody else', async () => {
  expect((await onStudio('/api/drafts')).status).toBe(401)
  expect(await ask('player-1')).toEqual({ status: 200, body: { drafts: [] } })
  expect(await ask('player-1', '', 'POST', { kind: 'planet' })).toEqual({ status: 400, body: { error: 'kind' } })
  const { status, body: draft } = await ask('player-1', '', 'POST', { kind: 'room', place: wild })
  keys.set(draft.id, draft.link.split('/').pop())
  const { link, guide, ...listed } = draft
  expect(status).toBe(201)
  expect(listed).toEqual({ id: expect.stringMatching(/^[\w-]{32}$/), kind: 'room', name: '', changedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/), preview: null, changed: false, state: 'draft', pullRequest: null, place: wild })
  expect(link).toMatch(new RegExp(`^${ISOLATED}/room/[\\w-]{43}$`))
  expect(guide).toContain('leave author empty')
  expect((await ask('player-1', `/${draft.id}`)).body).toEqual(draft)

  await save(draft.id)
  expect((await (await read(draft.id, 'room.json')).json() as { preview: unknown }).preview).toBeNull()
  expect((await ask('player-1')).body.drafts[0].preview).toBeNull()
  await save(draft.id, { cover: photo })
  await save(draft.id)
  const { drafts: [shown] } = (await ask('player-1')).body
  expect(shown).toMatchObject({ id: draft.id, name: testRoom.name.zh, preview: `${STUDIO}/room/${draft.id}/preview.jpg?v=3` })
  expect((await fetch(shown.preview)).status).toBe(200)
  expect(JSON.stringify(shown)).not.toContain(keyOf(draft.id))

  // The answer for a draft of somebody else is the one for none.
  for (const id of [draft.id, 'x'.repeat(32), 'short', keyOf(draft.id)]) {
    for (const [path, method] of [[`/${id}`, 'GET'], [`/${id}`, 'DELETE'], [`/${id}/submit`, 'POST']]) {
      expect(await ask('player-2', path, method, method === 'POST' ? { licence, author: 'Thief' } : undefined), `${method} ${path}`).toEqual({ status: 404, body: { error: 'not_found' } })
    }
  }
  expect((await ask('player-2')).body.drafts).toEqual([])
  expect((await ask('player-1', `/${draft.id}`)).status).toBe(200)
})

it('deletes a draft at once, also in the page that shows it, and makes room for another', async () => {
  const draft = await made('cleaner', {})
  for (let count = 1; count < 20; count += 1) await made('cleaner')
  expect(await ask('cleaner', '', 'POST', { kind: 'room', place: wild })).toEqual({ status: 409, body: { error: 'too_many_drafts' } })
  const socket = new WebSocket(`${ISOLATED.replace('http', 'ws')}/room/${keyOf(draft)}/socket`)
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }))
  const closed = new Promise((resolve) => { socket.onclose = resolve })
  expect(await ask('cleaner', `/${draft}`, 'DELETE')).toEqual({ status: 204, body: null })
  // The runtime takes some seconds to end the connection.
  await closed
  expect((await onIsolated(`/room/${keyOf(draft)}`)).status).toBe(404)
  expect((await onStudio(`/room/${draft}/room.json`)).status).toBe(404)
  expect((await save(draft, { version: 1 })).status).toBe(404)
  expect((await ask('cleaner', `/${draft}`, 'DELETE')).status).toBe(404)
  expect((await ask('cleaner', '', 'POST', { kind: 'room', place: wild })).status).toBe(201)
}, 15_000)

it('submits a room with the name that the player gives, and says what became of it', async () => {
  const draft = await made('creator', { id: 'player-room' })
  const send = (id: string, body: object = {}) => hand('creator', id, { author: ' Lin ', ...body })
  expect(await send(draft, { licence: 'other' })).toEqual({ status: 400, body: { error: 'licence' } })
  for (const author of ['', '  ', 7, 'x'.repeat(81), ['lin', 'players.dev'].join('@')]) expect(await send(draft, { author }), `${author}`).toEqual({ status: 400, body: { error: 'author' } })
  expect(await send(await made('creator'))).toEqual({ status: 422, body: { error: 'issues', issues: [expect.stringContaining('still empty')] } })
  expect(await send(await made('creator', { id: 'bad-room', name: { zh: '', en: '' } }))).toEqual({ status: 422, body: { error: 'issues', issues: [expect.stringContaining('name.zh'), expect.stringContaining('name.en')] } })

  const { status, body } = await send(draft)
  const pull = github.pulls.at(-1)!
  expect([status, body]).toEqual([200, { state: 'submitted', pullRequest: pull.html_url }])
  expect(JSON.parse(github.read('module/rooms/player-room').get('rooms/player-room/room.json')!.toString()).author).toBe('Lin')
  const state = async () => {
    const { drafts: all } = (await ask('creator')).body
    const { state, pullRequest } = all.find(({ id }: { id: string }) => id === draft)
    return [state, pullRequest]
  }
  expect(await state()).toEqual(['submitted', pull.html_url])
  const taken = await made('rival', { id: 'player-room' })
  expect(await hand('rival', taken)).toEqual({ status: 409, body: { error: 'id_taken' } })

  await github.closePull(pull.number)
  expect(await state()).toEqual(['declined', pull.html_url])
  await save(draft, { room: { ...testRoom, id: 'player-room', name: { zh: '新', en: 'New' } } })
  const again = (await send(draft)).body.pullRequest
  expect(again).not.toBe(pull.html_url)
  await github.merge(github.pulls.length)
  expect(await state()).toEqual(['live', again])
  expect((await send(draft)).body).toEqual({ state: 'live', pullRequest: null })

  // It stays for its author, and a draft that was never submitted does not.
  await drafts.getByName(draft).expire()
  expect((await ask('creator', `/${draft}`)).body.state).toBe('live')
  expect((await read(draft, 'room.glb')).status).toBe(200)
  expect((await server.getWorker().getDurableObjectStorage('MODULE_DRAFT', { name: draft }))).toBeTruthy()
  await github.revert('player-room')
  await db.prepare("UPDATE module_submits SET busy_until = unixepoch() + 60 WHERE owner_uid = 'creator'").run()
  expect(await send(draft)).toEqual({ status: 429, body: { error: 'busy' } })
  // What was submitted stays when the draft goes.
  expect((await ask('creator', `/${draft}`, 'DELETE')).status).toBe(204)
})

it('takes a world from a player like a room, and writes the name of its author into it', async () => {
  const { status, body: draft } = await ask('teller', '', 'POST', { kind: 'world' })
  keys.set(draft.id, draft.link.split('/').pop())
  expect([status, draft.kind, draft.preview]).toEqual([201, 'world', null])
  expect(draft.link).toMatch(new RegExp(`^${ISOLATED}/world/[\\w-]{43}$`))
  expect(draft.guide).toContain('leave author empty')
  expect((await ask('teller', `/${draft.id}`)).body).toEqual(draft)

  const send = (author = 'Lin') => hand('teller', draft.id, { author })
  expect(await send()).toEqual({ status: 422, body: { error: 'issues', issues: [expect.stringContaining('still empty')] } })
  const world = (id: string, author: string) => {
    const changed = { ...structuredClone(testBay), worldId: id, author }
    for (const { metadata } of Object.values(changed.locales)) metadata.world.id = id
    return changed
  }
  await saveWorld(draft.id, { world: world('told-bay', '') })
  // Its trial needs no author, whom only the submission names.
  expect((await readWorld(draft.id, 'trial')).status).toBe(200)
  expect(await send('x'.repeat(81))).toEqual({ status: 400, body: { error: 'author' } })
  // The AI of an MCP has nobody else to give the name.
  expect(textOf(await call('teller', 'submit', { draft: draft.id, licence }))).toContain('author: must not be empty')
  const { body } = await send(' Lin ')
  const pull = github.pulls.at(-1)!
  expect(body).toEqual({ state: 'submitted', pullRequest: pull.html_url })
  expect(pull.body).toContain('Author: Lin')
  expect(JSON.parse(github.read('module/worlds/told-bay').get('worlds/told-bay/world.json')!.toString())).toEqual(world('told-bay', 'Lin'))
  await github.merge(github.pulls.length)
  await eventually(async () => expect(await kv.get('worlds:told-bay:published', 'json')).toMatchObject({ author: 'Lin' }))
})

/** What a player saves of a character. Without a portrait or a model the last one stays, and an empty text deletes it. */
async function saveCharacter(uid: string, draft: string, version: number, character: unknown, portrait?: Uint8Array | '', model?: Uint8Array | '') {
  const form = new FormData()
  form.set('version', String(version))
  form.set('character', JSON.stringify(character))
  for (const [name, file] of Object.entries({ portrait, model })) if (file !== undefined) form.set(name, file === '' ? '' : new Blob([new Uint8Array(file)]))
  const response = await onStudio(`/api/drafts/${draft}/character`, { method: 'PUT', headers: { Authorization: `Bearer ${await firebaseToken(uid)}` }, body: form })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: await response.json() as any }
}
const beginCharacter = async (uid: string) => (await ask(uid, '', 'POST', { kind: 'character' })).body.id as string
const friend = { ...testCharacter(), author: '' }

it('keeps a character with or without a portrait, although it has issues, and stores all or nothing', async () => {
  const { status, body: draft } = await ask('maker', '', 'POST', { kind: 'character' })
  expect([status, draft.kind, draft.link, draft.preview]).toEqual([201, 'character', null, null])
  expect(draft.guide).toContain('draw_portrait')
  const read = async () => (await ask('maker', `/${draft.id}/character`)).body
  const first = await read()
  expect(first).toMatchObject({ version: 0, character: emptyCharacter(), portrait: null, trial: false })
  expect(first.issues).toEqual(expect.arrayContaining(['age: must be a whole number from 18', expect.stringMatching(/^portrait\.webp: is missing/)]))
  expect(first.issues.join()).not.toMatch(/author|face|figure/)

  const half = { ...emptyCharacter(), name: { zh: '守灯人', en: '' } }
  const saved = await saveCharacter('maker', draft.id, 0, half)
  expect(saved).toEqual({ status: 200, body: await read() })
  expect(saved.body).toMatchObject({ version: 1, character: half })

  // Another page read version 0 as well.
  expect(await saveCharacter('maker', draft.id, 0, friend)).toEqual({ status: 409, body: { error: 'stale' } })
  expect(await saveCharacter('maker', draft.id, 1, { ...half, age: 17, title: { zh: 'x'.repeat(81), en: '' }, extra: 1 }, webp(600, 900))).toEqual({
    status: 400, body: { error: 'character', issues: ['age: must be at least 18', 'title.zh: must have at most 80 characters', 'extra is not part of the character format'] },
  })
  expect((await saveCharacter('maker', draft.id, 1, friend, jpeg(600, 900))).body.issues).toEqual(['portrait.webp: is a JPEG picture; it must be a WebP'])
  expect((await saveCharacter('maker', draft.id, 1, friend, Buffer.alloc(CHARACTER_MODEL.bytes + 1_300_000))).body).toEqual({ error: 'too_large' })
  expect(await read()).toEqual(saved.body)

  const { body: whole } = await saveCharacter('maker', draft.id, 1, friend, webp(600, 900))
  expect(whole).toEqual({ version: 2, character: friend, portrait: `${STUDIO}/character/${draft.id}/portrait.webp?v=2`, model: null, issues: [], trial: true })
  const preview = async () => (await ask('maker')).body.drafts[0].preview
  const picture = await fetch(await preview())
  expect([picture.status, picture.headers.get('Content-Type'), picture.headers.get('Cache-Control')]).toEqual([200, 'image/webp', 'no-store'])
  expect(Buffer.from(await picture.arrayBuffer()).equals(webp(600, 900))).toBe(true)
  // Without a new one it stays, and its address with it.
  expect((await saveCharacter('maker', draft.id, 2, friend)).body.portrait).toBe(whole.portrait)
  expect((await saveCharacter('maker', draft.id, 3, friend, webp(500, 900))).body.portrait).toMatch(/v=4$/)
  const { body: without } = await saveCharacter('maker', draft.id, 4, { ...friend, face: null, figure: null }, '')
  expect(without).toMatchObject({ portrait: null, issues: [expect.stringMatching(/^portrait\.webp: is missing/)], trial: true })
  expect(await preview()).toBeNull()
  expect((await onStudio(`/character/${draft.id}/portrait.webp`)).status).toBe(404)
})

it('gives a character to its owner alone, and to no page that runs code', async () => {
  const draft = await beginCharacter('maker')
  const room = (await ask('maker', '', 'POST', { kind: 'room', place: wild })).body.id
  const none = { status: 404, body: { error: 'not_found' } }
  for (const [uid, id] of [['thief', draft], ['thief', 'x'.repeat(32)], ['maker', room]]) {
    expect(await ask(uid, `/${id}/character`), uid).toEqual(none)
    expect(await saveCharacter(uid, id, 0, friend), uid).toEqual(none)
  }
  expect((await onStudio(`/api/drafts/${draft}/character`)).status).toBe(401)
  for (const [name, args] of [['open', { draft }], ['run', { draft, code: '1' }], ['submit', { draft, licence }]] as const) {
    expect(textOf(await call('maker', name, args)), name).toContain('no such draft')
  }
  expect(textOf(await call('maker', 'open', { kind: 'character' }))).toContain('"room" or a "world"')
  expect(JSON.parse(textOf(await call('maker', 'open', { kind: 'room', place: wild }))).otherDrafts.map(({ kind }: { kind: string }) => kind)).not.toContain('character')
  // Characters need no address of their own for code.
  const closed = await server.getWorker('closed')
  await closed.applyD1Migrations('CONTENT_DB')
  expect((await closed.fetch('/api/drafts', { method: 'POST', headers: { Authorization: `Bearer ${await firebaseToken('maker')}` }, body: JSON.stringify({ kind: 'character' }) })).status).toBe(201)
})

it('lets players talk to a character that is not finished, under a new ID for every version', async () => {
  const draft = await beginCharacter('maker')
  const trial = async () => {
    const response = await onStudio(`/character/${draft}/trial`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return response.ok ? await response.json() as any : response.status
  }
  expect(await trial()).toBe(404)
  await saveCharacter('maker', draft, 0, { ...friend, persona: '' })
  expect(await trial()).toBe(404)
  const { body: { trial: ready } } = await saveCharacter('maker', draft, 1, { ...friend, face: null, figure: null })
  expect(ready).toBe(true)
  const { persona, ...listed } = friend
  const id = `draft-${draft}-2`
  expect(await trial()).toEqual({ ...listed, characterId: id, id, face: null, figure: null, portrait: null, model: null })
  expect(await kv.get(`trials:characters:${id}`, 'json')).toEqual({ ...listed, id, face: null, figure: null, portrait: null, model: null, persona })
  const { keys: [{ expiration }] } = await kv.list({ prefix: `trials:characters:${id}` })
  expect(expiration! - Date.now() / 1000).toBeCloseTo(30 * 24 * 60 * 60, -2)

  await saveCharacter('maker', draft, 2, friend, webp(600, 900))
  const { characterId, portrait } = await trial()
  expect(characterId).toBe(`draft-${draft}-3`)
  expect(portrait).toMatch(new RegExp(`^/r2/trials/${draft}/[0-9a-f]{64}\\.webp$`))
  expect(await files.head(portrait.slice('/r2/'.length))).toMatchObject({ httpMetadata: { contentType: 'image/webp' } })
  // The draft of one kind is no trial of another.
  expect((await onStudio(`/world/${draft}/trial`)).status).toBe(404)
  await github.push({})
  await eventually(async () => expect(await kv.get(`trials:characters:${characterId}`)).not.toBeNull())

  // Only the last version is left, and nothing after the draft.
  const left = async () => (await kv.list({ prefix: `trials:characters:draft-${draft}` })).keys.map(({ name }) => name)
  expect(await left()).toEqual([`trials:characters:${characterId}`])
  await saveCharacter('maker', draft, 3, friend, webp(500, 900))
  const next = await trial()
  expect(await left()).toEqual([`trials:characters:${next.characterId}`])
  expect(await files.head(portrait.slice('/r2/'.length))).toBeNull()
  await saveCharacter('maker', draft, 4, friend)
  // One that is being made while the draft goes leaves nothing either.
  await Promise.all([trial(), ask('maker', `/${draft}`, 'DELETE')])
  expect(await left()).toEqual([])
  expect((await files.list({ prefix: `trials/${draft}/` })).objects).toEqual([])
  expect(await trial()).toBe(404)
})

/** A model of exactly this size, whose content tells it from others. */
function figure(size: number, mark: number): Buffer {
  const { gltf, binary } = figureParts()
  const least = pack({ gltf, binary }).length
  return pack({ gltf, binary: Buffer.concat([binary, Buffer.alloc(size - least, mark)]) })
}

it('keeps the largest 3D model of a character whole, for its owner alone, until it is replaced or deleted', async () => {
  const draft = await beginCharacter('sculptor')
  const model = async (uid = 'sculptor') => onStudio(`/api/drafts/${draft}/model.glb`, { headers: { Authorization: `Bearer ${await firebaseToken(uid)}` } })
  const isNow = async (expected: Buffer) => expect(Buffer.from(await (await model()).arrayBuffer()).equals(expected)).toBe(true)
  const [large, small] = [figure(CHARACTER_MODEL.bytes, 7), figure(1_600_000, 8)]
  expect((await model()).status).toBe(404)
  expect((await saveCharacter('sculptor', draft, 0, friend, webp(600, 900), large)).body).toMatchObject({ version: 1, model: large.length, issues: [] })
  await isNow(large)
  expect((await model()).headers.get('Content-Type')).toBe('model/gltf-binary')
  expect([(await model('thief')).status, (await onStudio(`/api/drafts/${draft}/model.glb`)).status, (await onStudio(`/character/${draft}/model.glb`)).status]).toEqual([404, 401, 404])

  // None of these changes anything.
  const gltf = { ...figureParts().gltf, asset: { version: '2.0', copyright: ['somebody', 'players.dev'].join('@') } }
  for (const [file, issue] of [
    [figure(CHARACTER_MODEL.bytes + 4, 7), /^model\.glb: is 8388612 bytes; the maximum is 8388608$/], [Buffer.from('glTF'), /^model\.glb: is not a glTF/], [pack({ ...figureParts(), gltf }), /^model\.glb: holds an email address/],
  ] as const) expect((await saveCharacter('sculptor', draft, 1, friend, undefined, file)).body).toEqual({ error: 'character', issues: [expect.stringMatching(issue)] })
  expect((await saveCharacter('sculptor', draft, 0, friend, undefined, small)).body).toEqual({ error: 'stale' })
  expect((await saveCharacter('sculptor', draft, 1, friend)).body).toMatchObject({ version: 2, model: large.length })
  await isNow(large)

  const tried = async () => await (await onStudio(`/character/${draft}/trial`)).json() as { model: string | null }
  const { model: address } = await tried()
  expect(address).toMatch(new RegExp(`^/r2/trials/${draft}/[0-9a-f]{64}\\.glb$`))
  expect(await files.head(address!.slice('/r2/'.length))).toMatchObject({ size: large.length, httpMetadata: { contentType: 'model/gltf-binary' } })

  // Nothing of the longer one stays behind it.
  expect((await saveCharacter('sculptor', draft, 2, friend, undefined, small)).body.model).toBe(small.length)
  await isNow(small)
  expect((await saveCharacter('sculptor', draft, 3, friend, undefined, '')).body).toMatchObject({ model: null, portrait: expect.stringMatching(/v=1$/) })
  expect((await model()).status).toBe(404)
  expect((await tried()).model).toBeNull()
  expect(await files.head(address!.slice('/r2/'.length))).toBeNull()
})

it('publishes the 3D model of a character through its pull request and takes it back with a later one', async () => {
  const draft = await beginCharacter('sculptor')
  const made = { ...friend, id: 'solid-friend' }
  const large = figure(CHARACTER_MODEL.bytes, 9)
  const path = 'characters/solid-friend/model.glb'
  const listed = async () => (await kv.get('characters:solid-friend', 'json')) as { model: string | null } | null
  await saveCharacter('sculptor', draft, 0, made, webp(610, 900), large)
  expect((await hand('sculptor', draft)).status).toBe(200)
  expect(github.pulls.at(-1)!.body).toContain(`/${path})`)
  expect(github.read('module/characters/solid-friend').get(path)!.equals(large)).toBe(true)
  await github.merge(github.pulls.length)
  await eventually(async () => expect((await listed())?.model).toMatch(/^\/r2\/modules\/characters\/[0-9a-f]{64}\.glb$/))
  const stored = await files.get((await listed())!.model!.slice('/r2/'.length))
  expect(stored!.httpMetadata).toMatchObject({ contentType: 'model/gltf-binary' })
  expect(Buffer.from(await stored!.arrayBuffer()).equals(large)).toBe(true)

  await saveCharacter('sculptor', draft, 1, made, undefined, '')
  expect((await hand('sculptor', draft)).status).toBe(200)
  expect(github.pulls.at(-1)!.body).not.toContain('model.glb')
  expect([...github.read('module/characters/solid-friend').keys()].filter((name) => name.startsWith('characters/solid-friend/'))).toEqual(['characters/solid-friend/character.json', 'characters/solid-friend/portrait.webp'])
  await github.merge(github.pulls.length)
  await eventually(async () => expect((await listed())?.model).toBeNull())
})

it('lets an account save a character sixty times in a minute', async () => {
  const draft = await beginCharacter('typist')
  let version = 0
  let last = 200
  while (last === 200 && version < 130) {
    const { status } = await saveCharacter('typist', draft, version, friend)
    if (status === 200) version += 1
    last = status
  }
  // A new minute may begin on the way.
  expect([last, version >= 60, version < 130]).toEqual([429, true, true])
  expect((await saveCharacter('maker', await beginCharacter('maker'), 0, friend)).status).toBe(200)
})

it('takes a character from a player, publishes it when it is merged and takes it down when that is reverted', async () => {
  const draft = await beginCharacter('maker')
  const send = () => hand('maker', draft)
  await saveCharacter('maker', draft, 0, friend)
  expect(await send()).toEqual({ status: 422, body: { error: 'issues', issues: [expect.stringMatching(/^portrait\.webp: is missing/)] } })
  await saveCharacter('maker', draft, 1, { ...friend, figure: null, age: null }, webp(600, 900))
  expect((await send()).body.issues).toEqual([expect.stringMatching(/^age: /), expect.stringMatching(/^figure: /)])
  await saveCharacter('maker', draft, 2, friend)
  const { body } = await send()
  const pull = github.pulls.at(-1)!
  expect(body).toEqual({ state: 'submitted', pullRequest: pull.html_url })
  expect(pull.title).toBe('Character: Keeper')
  for (const text of ['/characters/test-friend/portrait.webp)', 'Age: 30\n    R18: off', friend.persona, 'Author: Lin', 'characters/LICENSE']) expect(pull.body).toContain(text)
  const branch = github.read('module/characters/test-friend')
  expect(JSON.parse(branch.get('characters/test-friend/character.json')!.toString())).toEqual({ ...friend, author: 'Lin' })

  // What somebody else tries out stays through every push.
  const { characterId } = await (await onStudio(`/character/${draft}/trial`)).json() as { characterId: string }
  await github.merge(github.pulls.length)
  await eventually(async () => expect(await kv.get('characters:test-friend', 'json')).toMatchObject({ author: 'Lin', persona: friend.persona }))
  const { portrait } = (await kv.get('characters:test-friend', 'json')) as { portrait: string }
  expect(await files.head(portrait.slice('/r2/'.length))).not.toBeNull()
  await github.revert('test-friend', 'characters')
  await eventually(async () => expect(await kv.get('characters:test-friend')).toBeNull())
  await eventually(async () => expect(await files.head(portrait.slice('/r2/'.length))).toBeNull())
  expect(await kv.get(`trials:characters:${characterId}`)).not.toBeNull()
})

it('submits only the version that the player saw, and tells which drafts changed after that', async () => {
  const shown = async (id: string) => {
    const { state, changed } = (await ask('careful')).body.drafts.find((draft: { id: string }) => draft.id === id)
    return [state, changed]
  }
  const character = async (id: string, version: number, persona: string, portrait?: Uint8Array) =>
    expect((await saveCharacter('careful', id, version, { ...friend, id: 'seen-friend', persona }, portrait)).status).toBe(200)
  const room = await made('careful', { id: 'seen-room' })
  const friendly = await beginCharacter('careful')
  const world = (await ask('careful', '', 'POST', { kind: 'world' })).body
  keys.set(world.id, world.link.split('/').pop())
  await character(friendly, 0, 'Seen.', webp(600, 900))
  await saveWorld(world.id, { world: testBay })

  // Another device saves while the panel is open.
  const before = github.pulls.length
  await character(friendly, 1, 'Never seen.')
  await save(room, { room: { ...testRoom, author: '', id: 'seen-room' } })
  await saveWorld(world.id, { world: testBay })
  for (const id of [friendly, room, world.id]) {
    expect(await hand('careful', id, { version: 1 }), id).toEqual({ status: 409, body: { error: 'stale' } })
    for (const version of [undefined, null, '2']) expect(await hand('careful', id, { version }), id).toEqual({ status: 400, body: { error: 'version' } })
    expect(await shown(id)).toEqual(['draft', false])
  }
  expect(github.pulls.length).toBe(before)

  expect((await hand('careful', friendly, { version: 2 })).status).toBe(200)
  expect(await shown(friendly)).toEqual(['submitted', false])
  await github.merge(github.pulls.length)
  expect(await shown(friendly)).toEqual(['live', false])
  await character(friendly, 2, 'Better.')
  expect(await shown(friendly)).toEqual(['live', true])
  expect((await hand('careful', friendly, { version: 3 })).status).toBe(200)
  expect(await shown(friendly)).toEqual(['submitted', false])
  for (const [id, change] of [
    [room, () => save(room, { room: { ...testRoom, author: '', id: 'seen-room' } })],
    [world.id, () => saveWorld(world.id, { world: testBay })],
  ] as const) {
    expect((await hand('careful', id)).status, id).toBe(200)
    expect(await shown(id)).toEqual(['submitted', false])
    await change()
    expect(await shown(id)).toEqual(['submitted', true])
  }

  // One that is saved during the submission is either refused or not in it, and counts as changed.
  const [{ status }] = await Promise.all([hand('careful', friendly, { version: 3 }), character(friendly, 3, 'Too late.')])
  expect([200, 409]).toContain(status)
  if (status === 200) expect(JSON.parse(github.read('module/characters/seen-friend').get('characters/seen-friend/character.json')!.toString()).persona).toBe('Better.')
  expect((await shown(friendly))[1]).toBe(true)
})

it('says to a player when three rooms wait already, and where nothing can be made or submitted', async () => {
  const waiting: string[] = []
  for (const id of ['wait-one', 'wait-two', 'wait-three']) waiting.push((await hand('keen', await made('keen', { id }))).body.pullRequest)
  expect(await hand('keen', await made('keen', { id: 'wait-four' }))).toEqual({ status: 409, body: { error: 'too_many_open', pullRequests: expect.arrayContaining(waiting) } })
  github.pulls.forEach((pull) => { pull.state = 'closed' })

  const on = async (name: string, path: string, method: string, body: object) => {
    const response = await server.getWorker(name).fetch(`/api/drafts${path}`, { method, headers: { Authorization: `Bearer ${await firebaseToken('keen')}` }, body: JSON.stringify(body) })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return [response.status, await response.json() as any] as const
  }
  expect(await on('closed', '', 'POST', { kind: 'room', place: wild })).toEqual([503, { error: 'off' }])
  const [, { id }] = await on('alone', '', 'POST', { kind: 'room', place: wild })
  await (await server.getWorker('alone').getEnv()).MODULE_DRAFT.getByName(id).save(0, { ...testRoom, author: '' }, new Uint8Array(roomModel), new Uint8Array(photo))
  expect(await on('alone', `/${id}/submit`, 'POST', { licence, author: 'Keen', version: 1 })).toEqual([503, { error: 'no_repository' }])
})

/** The door numbers that somebody has, each with the room in it if that belongs to this player. */
const doors = async (uid: string) => Object.fromEntries((await ask(uid, '/apartments')).body.taken.map(({ unit, room }: { unit: number; room: string | null }) => [unit, room]))

it('keeps a player choosing where a room stands, and submits it only with a place', async () => {
  for (const place of [undefined, {}, { type: 'castle' }, at(1201), at(102), { ...at(1301), floor: 1 }, { ...wild, unit: 1301 }]) {
    expect(await ask('mover', '', 'POST', { kind: 'room', place }), JSON.stringify(place)).toEqual({ status: 400, body: { error: 'place' } })
  }
  const draft = await made('mover', { id: 'moving-room' }, at(2901))
  const guide = async () => (await ask('mover', `/${draft}`)).body.guide
  expect(await guide()).toContain('four walls and a ceiling')
  expect(await ask('mover', `/${draft}/place`, 'PUT', at(1201))).toEqual({ status: 400, body: { error: 'place' } })
  for (const [uid, id] of [['thief', draft], ['mover', await beginCharacter('mover')]]) expect((await ask(uid, `/${id}/place`, 'PUT', wild)).status).toBe(404)
  expect((await ask('mover', `/${draft}/place`, 'PUT', { type: 'town' })).status).toBe(204)
  expect((await ask('mover', `/${draft}`)).body.place).toEqual({ type: 'town' })
  expect(await guide()).toContain('a place in a town')
  // The AI cannot choose it.
  expect(await (await save(draft, { room: { ...testRoom, place: wild } })).text()).toContain('place')

  // As a draft from before places were chosen.
  await db.prepare('UPDATE module_drafts SET place = NULL WHERE id = ?').bind(draft).run()
  expect(await hand('mover', draft)).toEqual({ status: 400, body: { error: 'place' } })
  await ask('mover', `/${draft}/place`, 'PUT', wild)
  const { body: { pullRequest } } = await hand('mover', draft)
  expect(JSON.parse(github.read('module/rooms/moving-room').get('rooms/moving-room/room.json')!.toString()).place).toEqual(wild)
  expect(github.pulls.at(-1)!.body).toContain('Place: Wilderness')
  const changed = async () => (await ask('mover', `/${draft}`)).body.changed
  await ask('mover', `/${draft}/place`, 'PUT', wild)
  expect(await changed()).toBe(false)
  await ask('mover', `/${draft}/place`, 'PUT', at(2901))
  expect(await changed()).toBe(true)
  expect((await hand('mover', draft)).body.pullRequest).toBe(pullRequest)
  expect([await changed(), (await doors('mover'))[2901]]).toEqual([false, 'moving-room'])
  await github.closePull(github.pulls.length)
})

it('gives an apartment to one of two players who submit at once, and to the other when it is free again', async () => {
  const players = ['left', 'right']
  const own = Object.fromEntries(await Promise.all(players.map(async (uid) => [uid, await made(uid, { id: `${uid}-room` }, at(2501))])))
  // A draft alone takes nothing.
  expect(await doors('left')).not.toHaveProperty('2501')
  const answers = await Promise.all(players.map((uid) => hand(uid, own[uid])))
  const winner = players[answers.findIndex(({ status }) => status === 200)]
  const loser = players.find((uid) => uid !== winner)!
  expect(answers[players.indexOf(loser)]).toEqual({ status: 409, body: { error: 'unit_taken' } })
  expect(await doors(winner)).toMatchObject({ 1201: null, 2501: `${winner}-room` })
  // Others only learn that somebody is there.
  expect((await doors(loser))[2501]).toBeNull()
  const pull = github.pulls.at(-1)!
  // Again in the same apartment.
  expect((await hand(winner, own[winner])).body.pullRequest).toBe(pull.html_url)
  // Somewhere else, so the first one is free.
  await ask(winner, `/${own[winner]}/place`, 'PUT', at(2601))
  expect((await hand(winner, own[winner])).status).toBe(200)
  expect(await doors(winner)).not.toHaveProperty('2501')
  expect((await hand(loser, own[loser])).status).toBe(200)
  // A fork closes a pull request with the same branch.
  await github.deliver('pull_request', { action: 'closed', pull_request: { ...pull, html_url: 'https://github.test/fork', head: { ...pull.head, repo: null } } })
  expect(await doors(winner)).toMatchObject({ 2501: null, 2601: `${winner}-room` })
  await github.closePull(pull.number)
  expect(await doors(winner)).not.toHaveProperty('2601')
  await github.closePull(github.pulls.length)
  expect(await doors(winner)).not.toHaveProperty('2501')
})

it('leaves no apartment taken when the pull request cannot be opened', async () => {
  const draft = await made('unlucky', { id: 'unlucky-room' }, at(2401))
  github.hooks.before = async (path) => { if (path.endsWith('/git/commits')) throw new Error('Broken') }
  expect((await onStudio(`/api/drafts/${draft}/submit`, { method: 'POST', headers: { Authorization: `Bearer ${await firebaseToken('unlucky')}` }, body: JSON.stringify({ licence, author: 'Lin', version: 1 }) })).status).toBe(500)
  github.hooks.before = async () => {}
  expect(await doors('unlucky')).not.toHaveProperty('2401')
})

it('keeps the apartment of a published room until it is taken down or has moved, whoever published it', async () => {
  const draft = await made('settler', { id: 'settled-room' }, at(2301))
  await hand('settler', draft)
  await github.push(roomFiles('of-the-house', { ...testRoom, id: 'of-the-house', place: at(2101) }))
  await eventually(async () => expect(await doors('settler')).toMatchObject({ 2301: 'settled-room', 2101: null }))
  expect(await hand('guest', await made('guest', { id: 'guest-room' }, at(2101)))).toEqual({ status: 409, body: { error: 'unit_taken' } })

  await github.merge(github.pulls.length)
  const isLiveAt = (unit: number) => eventually(async () => {
    expect((await kv.get('rooms:settled-room', 'json') as { place: unknown } | null)?.place).toEqual(at(unit))
    expect(await db.prepare('SELECT unit FROM module_apartments WHERE module_id = ? AND published').bind('settled-room').all().then(({ results }) => results)).toEqual([{ unit }])
  })
  await isLiveAt(2301)
  // While a move waits for its review, both are taken, and a refusal frees only the new one.
  await ask('settler', `/${draft}/place`, 'PUT', at(2201))
  await hand('settler', draft)
  expect(await doors('settler')).toMatchObject({ 2301: 'settled-room', 2201: 'settled-room' })
  await github.closePull(github.pulls.length)
  expect(await doors('settler')).toMatchObject({ 2301: 'settled-room' })
  expect(await doors('settler')).not.toHaveProperty('2201')
  await hand('settler', draft)
  await github.merge(github.pulls.length)
  await isLiveAt(2201)
  await eventually(async () => expect(await doors('settler')).not.toHaveProperty('2301'))

  await github.revert('settled-room')
  await eventually(async () => expect(await doors('settler')).not.toHaveProperty('2201'))

  // GitHub never told of the end of a pull request.
  await hand('settler', draft)
  github.pulls.at(-1)!.state = 'closed'
  await publisher.request()
  await eventually(async () => expect((await publisher.next())! - Date.now()).toBeGreaterThan(9 * 60_000))
  expect(await doors('settler')).toHaveProperty('2201')
  await db.prepare('UPDATE module_apartments SET claimed_at = claimed_at - 600').run()
  await publisher.request()
  await eventually(async () => expect(await doors('settler')).not.toHaveProperty('2201'))
  await github.revert('of-the-house')
  await eventually(async () => expect(await doors('settler')).not.toHaveProperty('2101'))
})

it('tells an AI how to name a place, and which apartments are taken', async () => {
  const refused = async (args: object) => {
    const result = await call('agent', 'open', { kind: 'room', ...args })
    expect(result.isError).toBe(true)
    return textOf(result)
  }
  expect(await refused({})).toMatch(/Ask the user where the room stands.*"town".*101, 201 and so on up to 3001.*taken: 1201/)
  expect(await refused({ place: at(7) })).toContain('"apartment"')
  const draft = await begin('agent', 'room', at(1901))
  await save(draft, { room: { ...testRoom, id: 'agent-room' }, cover: photo })
  expect((await submit('agent', draft)).isError).toBe(false)
  expect(await refused({ place: at(1901) })).toContain('The apartment 1901 is taken')
  expect(textOf(await call('agent', 'submit', { draft, licence, place: at(1201) }))).toContain('say it with place')
  expect((await call('agent', 'submit', { draft, licence, place: { type: 'town' } })).isError).toBe(false)
  expect(opened(await call('agent', 'open', { draft }))).toMatchObject({ place: { type: 'town' }, guide: expect.stringContaining('a place in a town') })
  expect(await doors('agent')).not.toHaveProperty('1901')
  expect(textOf(await call('agent', 'submit', { draft: await begin('agent', 'world'), licence, place: wild }))).toContain('Only a room has a place')
  await github.closePull(github.pulls.length)
})
