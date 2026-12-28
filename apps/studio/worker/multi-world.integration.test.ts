/// <reference types="node" />
import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { createTestHarness } from 'wrangler'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { sampleRoom } from '../../../packages/module-contract/tests/sample.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { STAR_PEAK, TIDE_HARBOR, playableWorldSource } from '../tests/fixtures/playable-worlds.ts'
import { startGitHub } from '../tests/fixtures/github.ts'
import type { JsonObject, WorldSource } from '@anify/module-contract/check'

vi.hoisted(() => {
  process.env.WRANGLER_SEND_METRICS = 'false'
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
})

const REPO = 'somebody/anify'
const github = await startGitHub({ repo: REPO, secret: 'webhook-test' })
// Never load wrangler.jsonc here: its environments, including local, bind shared remote data.
const server = createTestHarness({
  root: new URL('..', import.meta.url).pathname,
  workers: [{
    config: {
      name: 'studio-isolated-test',
      main: 'tests/fixtures/isolated-worker.ts',
      compatibility_date: '2026-07-16',
      compatibility_flags: ['nodejs_compat'],
      vars: { ENVIRONMENT: 'test', CORS_ORIGIN: '', FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet, GITHUB_API: github.origin, MODULES_REPO: REPO, GITHUB_APP_ID: github.app.id, GITHUB_APP_KEY: github.app.key, GITHUB_WEBHOOK_SECRET: 'webhook-test' },
      d1_databases: [{ binding: 'CONTENT_DB', database_name: 'isolated', database_id: 'isolated', migrations_dir: 'migrations' }],
      kv_namespaces: [{ binding: 'WORLD_DATA', id: 'isolated' }],
      r2_buckets: [{ binding: 'PUBLIC_FILES', bucket_name: 'isolated' }],
      durable_objects: { bindings: [{ name: 'MODULE_PUBLISHER', class_name: 'ModulePublisher' }] },
      migrations: [{ tag: 'v1', new_sqlite_classes: ['ModulePublisher'] }],
    },
  }],
})
const worker = () => server.getWorker()
let db: D1Database
let kv: KVNamespace
let files: R2Bucket

async function api(uid: string | null, path: string, method = 'GET', body?: unknown) {
  const response = await server.fetch(`/api${path}`, {
    method,
    headers: uid ? { Authorization: `Bearer ${await firebaseToken(uid)}` } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

async function createWorld(texts: typeof TIDE_HARBOR): Promise<string> {
  const { status, body } = await api('owner', '/worlds', 'POST', { name: texts.zh.name })
  expect(status).toBe(201)
  const id = body.world.id as string
  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 1, source: playableWorldSource(id, texts) })).status).toBe(200)
  return id
}

const licence = 'CC-BY-4.0'
const submit = (uid: string, id: string, expectedRevision: number) => api(uid, `/worlds/${id}/submit`, 'POST', { expectedRevision, licence })
const published = (id: string) => kv.get<WorldSource & { revision: number }>(`worlds:${id}:published`, 'json')
const discover = async () => (await kv.list({ prefix: 'worlds:' })).keys.map(({ name }) => name.split(':')[1]).sort()
const eventually = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 4_000, interval: 50 })
/** The world as somebody writes it who works in the repository, with a cover of its own. */
function folder(id: string, texts: typeof TIDE_HARBOR, picture: Uint8Array, name = 'cover') {
  const source = playableWorldSource(id, texts)
  for (const { metadata } of Object.values(source.locales)) (metadata.world as JsonObject).coverImage = `pictures/${name}.jpg`
  return { [`worlds/${id}/world.json`]: Buffer.from(JSON.stringify(source)), [`worlds/${id}/pictures/${name}.jpg`]: picture }
}
const cover = sampleRoom()['preview.jpg']
const address = `/r2/modules/worlds/${createHash('sha256').update(cover).digest('hex')}.jpg`

beforeAll(async () => {
  const { url } = await server.listen()
  github.connect(new URL('/github', url).href)
  await worker().applyD1Migrations('CONTENT_DB')
  const env = await worker().getEnv()
  db = env.CONTENT_DB
  kv = env.WORLD_DATA
  files = env.PUBLIC_FILES
  await db.prepare("INSERT INTO users (uid, email, role) VALUES ('owner', 'owner@test.invalid', 'admin')").run()
}, 60_000)
afterAll(async () => {
  await server.close()
  github.close()
})

it('names every applied migration, which the check of a deployment compares with the files', async () => {
  const { migrations } = await (await server.fetch('/health')).json() as { migrations: string[] }
  expect(migrations).toEqual(readdirSync(new URL('../migrations', import.meta.url)).sort())
})

it('gives the ID of the home world to the first world of an admin and to no other', async () => {
  const create = async (uid: string) => (await api(uid, '/worlds', 'POST', { name: 'New' })).body.world
  expect(await create('outsider')).toMatchObject({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), isDefault: false })
  expect(await create('owner')).toMatchObject({ id: 'default-world', isDefault: true })
  expect(await create('owner')).toMatchObject({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), isDefault: false })
})

it('submits a world as a pull request, gives it to players once it is merged and keeps later drafts private', async () => {
  const [tide, star] = [await createWorld(TIDE_HARBOR), await createWorld(STAR_PEAK)]
  const { status, body } = await submit('owner', tide, 2)
  expect([status, body]).toEqual([200, { pullRequest: github.pulls[0].html_url }])
  expect((await submit('owner', star, 2)).status).toBe(200)
  const [pull] = github.pulls
  expect(pull).toMatchObject({ title: `World: ${TIDE_HARBOR.en.name}`, base: { ref: 'dev' }, head: { ref: `module/worlds/${tide}` } })
  for (const text of [TIDE_HARBOR.zh.name, TIDE_HARBOR.zh.description, TIDE_HARBOR.en.description, 'areas: 2', 'campaigns: 1', 'pictures: 0', 'Cover: none', 'worlds/LICENSE']) expect(pull.body).toContain(text)
  const { message } = github.commitOf(`module/worlds/${tide}`)
  expect(message).toMatch(/^feat\(worlds\): Add the world /)
  // commitlint.config.ts, for the shortest and the longest ID.
  for (const length of [2, 40]) expect(Math.abs(message.length - tide.length + length - 140)).toBeLessThanOrEqual(60)
  expect(await discover()).toEqual([])

  await github.merge(1)
  await github.merge(2)
  await eventually(async () => expect(await discover()).toEqual([tide, star].sort()))
  for (const [id, texts] of [[tide, TIDE_HARBOR], [star, STAR_PEAK]] as const) expect(await published(id)).toEqual({ ...playableWorldSource(id, texts), revision: 1 })
  const starBefore = await kv.get(`worlds:${star}:published`)

  expect(await submit('owner', tide, 2)).toMatchObject({ status: 200, body: { pullRequest: null } })
  const edited = playableWorldSource(tide, { ...TIDE_HARBOR, en: { ...TIDE_HARBOR.en, name: 'Private draft' } })
  expect((await api('owner', `/worlds/${tide}/source`, 'PUT', { baseRevision: 2, source: edited })).status).toBe(200)
  expect(JSON.stringify(await published(tide))).not.toContain('Private draft')
  expect((await submit('owner', tide, 3)).status).toBe(200)
  expect(github.commitOf(`module/worlds/${tide}`).message).toMatch(/^feat\(worlds\): Update the world /)
  await github.merge(3)
  await eventually(async () => expect(await published(tide)).toEqual({ ...edited, revision: 2 }))
  expect(await kv.get(`worlds:${star}:published`)).toBe(starBefore)

  // Players keep what is in the repository when the draft is gone.
  expect((await api('owner', `/worlds/${star}`, 'DELETE')).status).toBe(204)
  expect(await kv.get(`worlds:${star}:published`)).toBe(starBefore)
})

it('refuses outsiders, editors, old revisions, unplayable drafts and the world of somebody else', async () => {
  const id = await createWorld(TIDE_HARBOR)
  const before = github.pulls.length
  for (const [path, method] of [['source', 'GET'], ['published', 'GET'], ['submit', 'POST']]) {
    expect((await api('outsider', `/worlds/${id}/${path}`, method, method === 'POST' ? {} : undefined)).status).toBe(404)
  }
  expect((await api('owner', `/worlds/${id}/members`, 'POST', { email: 'outsider@test.invalid' })).status).toBe(201)
  expect((await submit('outsider', id, 2)).status).toBe(403)
  expect((await submit('owner', id, 1)).status).toBe(409)

  const closed = playableWorldSource(id, TIDE_HARBOR)
  for (const locale of ['zh', 'en'] as const) closed.locales[locale].metadata.areas = []
  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 2, source: closed })).status).toBe(200)
  const rejected = await submit('owner', id, 3)
  expect(rejected.status).toBe(400)
  expect(rejected.body.issues).toEqual([expect.stringContaining('a playable world needs a starting town')])

  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 3, source: playableWorldSource(id, TIDE_HARBOR) })).status).toBe(200)
  await db.prepare("INSERT INTO module_owners (kind, module_id, owner_uid) VALUES ('world', ?1, 'outsider')").bind(id).run()
  expect(await submit('owner', id, 4)).toMatchObject({ status: 422, body: { error: expect.stringContaining('belongs to another world') } })
  expect(github.pulls).toHaveLength(before)
})

it('stores the pictures of a world, gives it back to the editor and removes from the repository what it no longer uses', async () => {
  const id = await createWorld(TIDE_HARBOR)
  await github.push(folder(id, TIDE_HARBOR, cover))
  await eventually(async () => expect((await published(id))?.locales.zh.metadata.world).toMatchObject({ coverImage: address }))
  const stored = (await files.get(address.slice('/r2/'.length)))!
  expect(stored.httpMetadata?.contentType).toBe('image/jpeg')
  expect(Buffer.from(await stored.arrayBuffer()).equals(cover)).toBe(true)

  const { source } = (await api('owner', `/worlds/${id}/published`)).body
  expect(Object.keys(source)).toEqual(['schemaVersion', 'worldId', 'author', 'locales'])
  for (const { metadata } of Object.values((source as WorldSource).locales)) (metadata.world as JsonObject).version = '2.0.0'
  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 2, source })).status).toBe(200)
  const sent = () => github.requests.filter((request) => request === `POST /repos/${REPO}/git/blobs`).length
  const before = sent()
  expect((await submit('owner', id, 3)).status).toBe(200)
  // Only world.json, because the picture is there already.
  expect(sent() - before).toBe(1)
  const branch = github.read(`module/worlds/${id}`)
  const name = `pictures/${address.split('/').at(-1)!.slice(0, 16)}.jpg`
  expect([...branch.keys()].filter((path) => path.startsWith(`worlds/${id}/`)).sort()).toEqual([`worlds/${id}/${name}`, `worlds/${id}/world.json`])
  expect(JSON.parse(branch.get(`worlds/${id}/world.json`)!.toString()).locales.en.metadata.world.coverImage).toBe(name)
  expect(github.pulls.at(-1)!.body).toContain(`/worlds/${id}/${name})`)
  await github.merge(github.pulls.length)
  await eventually(async () => expect((await published(id))?.revision).toBe(2))
  expect((await published(id))?.locales).toEqual((source as WorldSource).locales)
})

it('takes down what left dev, but never the home world or a trial, and keeps the last good version of a broken world', async () => {
  const id = 'reef'
  await kv.put('worlds:default-world:published', '{"home":true}')
  await kv.put('trials:worlds:draft-abc-1', '{"trial":true}')
  await kv.put('worlds:by-hand:published', '{}', { metadata: { revision: 4 } })
  await github.push(folder(id, STAR_PEAK, cover))
  await eventually(async () => expect(await discover()).toEqual(expect.arrayContaining(['default-world', id])))
  await eventually(async () => expect(await discover()).not.toContain('by-hand'))

  const last = await kv.get(`worlds:${id}:published`)
  await github.push({ [`worlds/${id}/pictures/spare.jpg`]: cover })
  await eventually(async () => expect(github.statuses.at(-1)).toMatchObject({ state: 'failure', context: `worlds/${id}`, description: expect.stringContaining('pictures/spare.jpg: is not used') }))
  expect(await kv.get(`worlds:${id}:published`)).toBe(last)

  await github.revert(id, 'worlds')
  await eventually(async () => expect(await discover()).not.toContain(id))
  // Engine tells by the revision that the world is another one than before.
  await github.push(folder(id, STAR_PEAK, cover))
  await eventually(async () => expect((await published(id))?.revision).toBe(2))
  await github.push(folder('default-world', TIDE_HARBOR, cover))
  await eventually(async () => expect((await published('default-world'))?.revision).toBe(1))
  await github.revert('default-world', 'worlds')
  await github.push(folder('other', TIDE_HARBOR, cover))
  await eventually(async () => expect(await discover()).toContain('other'))
  expect(await discover()).toContain('default-world')
  expect(await kv.get('trials:worlds:draft-abc-1')).not.toBeNull()
})

it('deletes the pictures of a world that was taken down, unless another world or a trial uses them', async () => {
  const pictures = [1, 2, 3, 4].map((byte) => Buffer.concat([cover, Buffer.from([byte])]))
  const addressOf = (bytes: Buffer) => `modules/worlds/${createHash('sha256').update(bytes).digest('hex')}.jpg`
  const [old, shared, tried, own] = pictures.map(addressOf)
  const id = await createWorld(TIDE_HARBOR)
  /** The harbour with these pictures, the first as its cover and the others on its areas. */
  const world = (name: string, ...used: Buffer[]) => {
    const source = playableWorldSource(name, TIDE_HARBOR)
    for (const { metadata } of Object.values(source.locales)) {
      (metadata.world as JsonObject).coverImage = 'pictures/0.jpg'
      used.slice(1).forEach((_, at) => { (metadata.areas as JsonObject[])[at].backgroundUrl = `pictures/${at + 1}.jpg` })
    }
    return { [`worlds/${name}/world.json`]: Buffer.from(JSON.stringify(source)), ...Object.fromEntries(used.map((bytes, at) => [`worlds/${name}/pictures/${at}.jpg`, bytes])) }
  }
  const kept = async () => (await Promise.all([old, shared, tried, own].map((key) => files.head(key)))).map(Boolean)
  await github.push({ ...world(id, pictures[0]), ...world('neighbour', pictures[1]) })
  await eventually(async () => expect((await published(id))?.revision).toBe(1))
  await github.push({ ...world(id, pictures[1], pictures[2]), [`worlds/${id}/pictures/0.jpg`]: pictures[1] })
  await eventually(async () => expect((await published(id))?.revision).toBe(2))
  await github.push({ ...world(id, pictures[3], pictures[2]) })
  await eventually(async () => expect((await published(id))?.revision).toBe(3))
  const { source } = (await api('owner', `/worlds/${id}/published`)).body
  await kv.put('trials:worlds:draft-shared-1', JSON.stringify({ cover: `/r2/${tried}` }))
  expect(await kept()).toEqual([true, true, true, true])

  await github.revert(id, 'worlds')
  await eventually(async () => expect(await kept()).toEqual([false, true, true, false]))
  // The editor still names them.
  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 2, source })).status).toBe(200)
  expect(await submit('owner', id, 3)).toMatchObject({ status: 400, body: { issues: [expect.stringMatching(/coverImage names pictures\/\w{16}\.jpg, which does not exist/)] } })
  await kv.delete('trials:worlds:draft-shared-1')
  await github.revert('neighbour', 'worlds')
  await eventually(async () => expect(await kept()).toEqual([false, false, true, false]))
})

it('does not delete the home world', async () => {
  expect((await api('owner', '/worlds/default-world', 'DELETE')).status).toBe(409)
})
