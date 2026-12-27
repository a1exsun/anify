/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { createTestHarness } from 'wrangler'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { firebaseToken, keySet, PROJECT } from '../../tests/fixtures/firebase.ts'
import type { ImpatientRoomDraft } from '../../tests/fixtures/isolated-worker.ts'
import type { ToolResult } from './tools.ts'

vi.hoisted(() => {
  process.env.WRANGLER_SEND_METRICS = 'false'
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
})

const STUDIO = 'https://studio.test'
const server = createTestHarness({
  root: new URL('../..', import.meta.url).pathname,
  workers: [{
    config: {
      name: 'rooms-isolated-test',
      main: 'tests/fixtures/isolated-worker.ts',
      compatibility_date: '2026-07-16',
      compatibility_flags: ['nodejs_compat'],
      assets: { directory: 'public', binding: 'ASSETS', not_found_handling: 'single-page-application', run_worker_first: ['/mcp', '/room*'] },
      vars: { ENVIRONMENT: 'test', CORS_ORIGIN: 'https://known.test', STUDIO_ORIGIN: STUDIO, FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet },
      d1_databases: [{ binding: 'CONTENT_DB', database_name: 'rooms', database_id: 'rooms', migrations_dir: 'migrations' }],
      kv_namespaces: [{ binding: 'WORLD_DATA', id: 'rooms' }],
      durable_objects: { bindings: [{ name: 'ROOM_DRAFT', class_name: 'ImpatientRoomDraft' }] },
      migrations: [{ tag: 'v1', new_sqlite_classes: ['ImpatientRoomDraft'] }],
    },
  }],
})
let origin: URL
let db: D1Database
let drafts: DurableObjectNamespace<ImpatientRoomDraft>

const file = (name: string) => readFileSync(new URL(`../../../../rooms/pink-room/${name}`, import.meta.url))
const pinkRoom = JSON.parse(file('room.json').toString())
const pinkModel = file('room.glb')

async function rpc(uid: string, method: string, params: object = {}) {
  const response = await server.fetch('/mcp', {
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
const begin = async (uid: string) => JSON.parse(textOf(await call(uid, 'open'))).draft as string

function save(draft: string, { room = pinkRoom, model = pinkModel, cover }: { room?: unknown; model?: Uint8Array; cover?: Uint8Array } = {}) {
  const form = new FormData()
  form.set('room', JSON.stringify(room))
  form.set('model', new Blob([new Uint8Array(model)]))
  if (cover) form.set('cover', new Blob([new Uint8Array(cover)]))
  return fetch(new URL(`/room/${draft}/draft`, origin), { method: 'PUT', body: form, headers: { Origin: 'null' } })
}
const read = (draft: string, name: string) => server.fetch(`/room/${draft}/${name}`)

/** A page that answers each run, or does not when `answer` gives nothing. */
async function page(draft: string, answer: (code: string) => unknown = (code) => ({ value: code })) {
  const socket = new WebSocket(new URL(`/room/${draft}/socket`, origin.href.replace('http', 'ws')))
  const seen: string[] = []
  socket.onmessage = async ({ data }) => {
    const { job, code } = JSON.parse(data)
    seen.push(code)
    const sent = await answer(code)
    if (sent) socket.send(typeof sent === 'string' ? sent : JSON.stringify({ job, logs: [], ms: 1, issues: [], pictures: [], ...sent }))
  }
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }))
  return { seen, close: () => new Promise((resolve) => { socket.onclose = resolve; socket.close() }) }
}

beforeAll(async () => {
  origin = (await server.listen()).url
  await server.getWorker().applyD1Migrations('CONTENT_DB')
  const env = await server.getWorker().getEnv()
  db = env.CONTENT_DB
  drafts = env.ROOM_DRAFT
}, 60_000)
afterAll(() => server.close())

it('introduces itself to an MCP client and refuses everybody without a token', async () => {
  const { result } = await rpc('a', 'initialize')
  expect(result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'anify-studio' }, instructions: expect.stringContaining('CC BY 4.0') })
  expect((await rpc('a', 'tools/list')).result.tools.map(({ name }: { name: string }) => name)).toEqual(['open', 'run'])
  expect((await rpc('a', 'tools/call', { name: 'other' })).error?.code).toBe(-32602)
  expect((await rpc('a', 'other')).error?.code).toBe(-32601)
  expect((await server.fetch('/mcp', { method: 'POST', body: '{}' })).status).toBe(401)
  expect((await server.fetch('/mcp')).status).toBe(405)
})

it('keeps a model of 3 MB and gives it back, and replaces all files or none', async () => {
  const draft = await begin('saver')
  expect((await read(draft, 'room.json')).status).toBe(404)
  const large = new Uint8Array(3 * 1024 * 1024).map((_, at) => at % 251)
  large.set(new TextEncoder().encode('glTF'))
  expect((await save(draft, { model: large, cover: file('preview.jpg') })).status).toBe(204)
  const kept = async () => ({
    room: await (await read(draft, 'room.json')).json() as Record<string, unknown>,
    model: Buffer.from(await (await read(draft, 'room.glb')).arrayBuffer()),
    cover: Buffer.from(await (await read(draft, 'preview.jpg')).arrayBuffer()),
  })
  const before = await kept()
  expect(before.room).toEqual({ ...pinkRoom, model: `${STUDIO}/room/${draft}/room.glb`, preview: `${STUDIO}/room/${draft}/preview.jpg` })
  expect(before.model.equals(large)).toBe(true)
  expect(before.cover.equals(file('preview.jpg'))).toBe(true)

  const renamed = { ...pinkRoom, name: { zh: '新', en: 'New' } }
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
  expect((await save(draft, { model: Buffer.alloc(4 * 1024 * 1024) })).status).toBe(413)
  expect(await kept()).toEqual(before)

  // A smaller model leaves nothing of the larger one, and the cover stays.
  expect((await save(draft, { room: { ...renamed, author: '' } })).status).toBe(204)
  const after = await kept()
  expect(after.room.name).toEqual(renamed.name)
  expect(after.model.equals(pinkModel)).toBe(true)
  expect(after.cover.equals(before.cover)).toBe(true)
})

it('opens the address of a draft, and no other, to every origin', async () => {
  const draft = await begin('reader')
  const html = await server.fetch(`/room/${draft}`, { headers: { Origin: 'null' } })
  expect(html.status).toBe(200)
  expect(await html.text()).toContain('<title>Anify Studio</title>')
  expect(html.headers.get('Access-Control-Allow-Origin')).toBe('*')
  const policy = html.headers.get('Content-Security-Policy')!
  expect(policy).toMatch(/^sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; /)
  expect(policy).toContain(`connect-src blob: data: ${STUDIO}/room/${draft}/ wss://studio.test/room/${draft}/;`)
  expect(policy).not.toMatch(/unsafe-eval|allow-same-origin/)

  await save(draft, { cover: file('preview.jpg') })
  for (const name of ['room.json', 'room.glb', 'preview.jpg']) {
    const { status, headers } = await server.fetch(`/room/${draft}/${name}`, { headers: { Origin: 'https://web.test' } })
    expect([status, headers.get('Access-Control-Allow-Origin'), headers.get('Cache-Control')], name).toEqual([200, '*', 'no-store'])
  }

  const preflight = await server.fetch(`/room/${draft}/draft`, { method: 'OPTIONS', headers: { Origin: 'null', 'Access-Control-Request-Method': 'PUT' } })
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')
  expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('PUT')
  for (const path of ['/health', '/api/worlds', '/mcp']) {
    expect((await server.fetch(path, { method: 'OPTIONS', headers: { Origin: 'null' } })).headers.get('Access-Control-Allow-Origin')).toBeNull()
  }

  const unknown = 'x'.repeat(32)
  for (const path of ['/room', '/room.html', '/room/short', `/room/${unknown}`, `/room/${unknown}/room.json`, `/room/${draft}/other`]) {
    expect((await server.fetch(path, { redirect: 'manual' })).status, path).toBe(404)
  }
  expect((await save(unknown)).status).toBe(404)
  await expect(page(unknown)).rejects.toBeDefined()
})

it('runs the code of the owner alone, on the page that came last', async () => {
  const draft = await begin('owner')
  const nobody = await call('owner', 'run', { draft, code: 'return 1' })
  expect(nobody.isError).toBe(true)
  expect(textOf(nobody)).toContain(`Ask the user to open ${STUDIO}/room/${draft}`)

  const [first, second] = [await page(draft), await page(draft, () => ({ value: 7, logs: ['hi'], issues: ['room.glb: is empty'], pictures: ['/9j/AAAA'] }))]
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
  expect(first.seen).toEqual([])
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

it('limits the runs of a draft and the drafts of an account, and forgets a draft after its time', async () => {
  const draft = await begin('busy')
  await save(draft)
  const storage = await server.getWorker().getDurableObjectStorage('ROOM_DRAFT', { name: draft })
  expect(Object.keys(storage).length).toBeGreaterThan(0)
  const others = []
  for (let count = 1; count < 20; count += 1) others.push(await begin('busy'))
  const full = await call('busy', 'open')
  expect(full.isError).toBe(true)
  expect(textOf(full)).toContain('already has 20 drafts')
  const again = JSON.parse(textOf(await call('busy', 'open', { draft })))
  expect(again).toMatchObject({ draft, link: `${STUDIO}/room/${draft}` })
  expect(again.otherDrafts.map((other: { draft: string }) => other.draft).sort()).toEqual(others.sort())
  expect(JSON.parse(textOf(await call('busy', 'open', { draft: others[0] }))).otherDrafts).toContainEqual({ draft, name: pinkRoom.name.zh, changed: expect.any(String) })

  await drafts.getByName(draft).expire()
  expect((await read(draft, 'room.glb')).status).toBe(404)
  expect((await server.fetch(`/room/${draft}`)).status).toBe(404)
  expect(await db.prepare('SELECT 1 FROM room_drafts WHERE id = ?').bind(draft).first()).toBeNull()
  expect((await call('busy', 'open')).isError).toBe(false)
})
