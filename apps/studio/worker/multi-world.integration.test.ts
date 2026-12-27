/// <reference types="node" />
import { readdirSync } from 'node:fs'
import { createTestHarness } from 'wrangler'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { STAR_PEAK, TIDE_HARBOR, playableWorldSource } from '../tests/fixtures/playable-worlds.ts'
import { buildPublishedBundle, type JsonObject, type PublishedWorldBundle } from './content-contract.ts'

vi.hoisted(() => {
  process.env.WRANGLER_SEND_METRICS = 'false'
  process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
})

// Never load wrangler.jsonc here: its environments, including local, bind shared remote data.
const server = createTestHarness({
  root: new URL('..', import.meta.url).pathname,
  workers: [{
    config: {
      name: 'studio-isolated-test',
      main: 'tests/fixtures/isolated-worker.ts',
      compatibility_date: '2026-07-16',
      compatibility_flags: ['nodejs_compat'],
      vars: { ENVIRONMENT: 'test', CORS_ORIGIN: '', FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet },
      d1_databases: [{ binding: 'CONTENT_DB', database_name: 'isolated', database_id: 'isolated', migrations_dir: 'migrations' }],
      kv_namespaces: [{ binding: 'WORLD_DATA', id: 'isolated' }],
      durable_objects: { bindings: [{ name: 'WORLD_PUBLISHER', class_name: 'WorldPublisher' }] },
      migrations: [{ tag: 'v1', new_sqlite_classes: ['WorldPublisher'] }],
    },
  }],
})
const worker = () => server.getWorker()
let db: D1Database
let kv: KVNamespace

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

const listed = async (id: string) => (await api('owner', '/worlds')).body.worlds.find((world: { id: string }) => world.id === id)
const publish = (uid: string, id: string, expectedRevision: number) => api(uid, `/worlds/${id}/publish`, 'POST', { expectedRevision })
const published = (id: string) => kv.get<PublishedWorldBundle>(`worlds:${id}:published`, 'json')

// Discovers worlds the way Engine does: page through the prefix, without worlds:index.
async function discover(): Promise<string[]> {
  const ids: string[] = []
  let cursor: string | undefined
  do {
    const page = await kv.list({ prefix: 'worlds:', limit: 1, cursor })
    ids.push(...page.keys.map(({ name }) => name))
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return ids.sort()
}

beforeAll(async () => {
  await server.listen()
  await worker().applyD1Migrations('CONTENT_DB')
  const env = await worker().getEnv()
  db = env.CONTENT_DB
  kv = env.WORLD_DATA
  await db.prepare("INSERT INTO users (uid, email, role) VALUES ('owner', 'owner@test.invalid', 'admin')").run()
}, 60_000)
afterAll(() => server.close())

it('names every applied migration, which the check of a deployment compares with the files', async () => {
  const { migrations } = await (await server.fetch('/health')).json() as { migrations: string[] }
  expect(migrations).toEqual(readdirSync(new URL('../migrations', import.meta.url)).sort())
})

it('publishes two worlds that never overwrite each other and keeps later drafts private', async () => {
  const [tide, star] = [await createWorld(TIDE_HARBOR), await createWorld(STAR_PEAK)]
  expect(await discover()).toEqual([])
  const results = await Promise.all([publish('owner', tide, 2), publish('owner', star, 2)])
  expect(results.map(({ status }) => status)).toEqual([200, 200])
  expect(await discover()).toEqual([`worlds:${tide}:published`, `worlds:${star}:published`].sort())
  for (const [id, texts] of [[tide, TIDE_HARBOR], [star, STAR_PEAK]] as const) {
    expect(await published(id)).toMatchObject({ schemaVersion: 1, worldId: id, revision: 2, locales: playableWorldSource(id, texts).locales })
  }

  const starBefore = await kv.get(`worlds:${star}:published`)
  const edited = playableWorldSource(tide, { ...TIDE_HARBOR, en: { ...TIDE_HARBOR.en, name: 'Private draft' } })
  expect((await api('owner', `/worlds/${tide}/source`, 'PUT', { baseRevision: 2, source: edited })).status).toBe(200)
  expect((await published(tide))?.revision).toBe(2)
  expect(JSON.stringify(await published(tide))).not.toContain('Private draft')
  expect((await publish('owner', tide, 3)).status).toBe(200)
  expect((await published(tide))?.locales.en.metadata.world).toMatchObject({ name: 'Private draft' })
  expect(await kv.get(`worlds:${star}:published`)).toBe(starBefore)
})

it('rejects outsiders, stale revisions and unplayable drafts without writing KV', async () => {
  const id = await createWorld(TIDE_HARBOR)
  expect((await publish('outsider', id, 2)).status).toBe(404)
  expect((await api('outsider', `/worlds/${id}/source`)).status).toBe(404)
  expect((await api('outsider', `/worlds/${id}`, 'DELETE')).status).toBe(404)
  expect((await api(null, `/worlds/${id}/publish`, 'POST', {})).status).toBe(401)
  expect((await publish('owner', id, 1)).status).toBe(409)

  const closed = playableWorldSource(id, TIDE_HARBOR)
  for (const locale of ['zh', 'en'] as const) closed.locales[locale].metadata.areas = []
  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 2, source: closed })).status).toBe(200)
  const rejected = await publish('owner', id, 3)
  expect(rejected.status).toBe(400)
  expect(rejected.body.issues).toEqual([expect.stringContaining('a playable world needs a starting town')])
  expect(await published(id)).toBeNull()

  expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: 3, source: playableWorldSource(id, TIDE_HARBOR) })).status).toBe(200)
  expect((await api('owner', `/worlds/${id}/members`, 'POST', { email: 'outsider@test.invalid' })).status).toBe(201)
  expect((await api('outsider', `/worlds/${id}`, 'DELETE')).status).toBe(403)
  // An editor may write the world, but only an admin may give it to the players.
  expect((await publish('outsider', id, 4)).status).toBe(403)
  expect(await published(id)).toBeNull()
  await db.prepare("UPDATE users SET role = 'admin' WHERE uid = 'outsider'").run()
  expect((await publish('outsider', id, 4)).status).toBe(200)
  await db.prepare("UPDATE users SET role = 'member' WHERE uid = 'outsider'").run()
})

it('recovers a half-finished publication after eviction and blocks deletion meanwhile', async () => {
  const id = await createWorld(TIDE_HARBOR)
  const other = await createWorld(STAR_PEAK)
  // The real D1 commit fails after KV was written, as in an outage between the two stores.
  await db.prepare(`CREATE TRIGGER outage BEFORE UPDATE OF published_revision ON worlds WHEN NEW.id = '${id}' BEGIN SELECT RAISE(ABORT, 'outage'); END`).run()
  expect((await publish('owner', id, 2)).status).toBe(503)
  expect((await published(id))?.revision).toBe(2)
  expect((await publish('owner', other, 2)).status).toBe(200)

  await worker().evictDurableObject('WORLD_PUBLISHER', { name: id })
  expect(await api('owner', `/worlds/${id}`, 'DELETE')).toMatchObject({ status: 409, body: { error: expect.stringContaining('being published') } })
  await db.prepare('DROP TRIGGER outage').run()
  expect((await publish('owner', id, 2)).status).toBe(200)
  expect((await listed(id)).publishedRevision).toBe(2)
  const rows = await db.prepare('SELECT DISTINCT status FROM world_publications WHERE world_id = ?1').bind(id).all()
  expect(rows.results).toEqual([{ status: 'published' }])
})

it('deletes drafts but protects the default world and every published world', async () => {
  await db.batch([
    db.prepare("INSERT INTO worlds (id, owner_uid, display_name, current_revision) VALUES ('default-world', 'owner', 'Default', 1)"),
    db.prepare("INSERT INTO world_revisions (world_id, revision, source_json, created_by) VALUES ('default-world', 1, ?1, 'owner')").bind(JSON.stringify(playableWorldSource('default-world', TIDE_HARBOR))),
  ])
  expect((await api('owner', '/worlds/default-world', 'DELETE')).status).toBe(409)
  expect((await publish('owner', 'default-world', 1)).status).toBe(200)
  expect((await listed('default-world')).isDefault).toBe(true)

  const draft = await createWorld(TIDE_HARBOR)
  expect((await api('owner', `/worlds/${draft}`, 'DELETE')).status).toBe(204)
  expect((await publish('owner', draft, 2)).status).toBe(404)
  expect(await published(draft)).toBeNull()

  const live = await createWorld(STAR_PEAK)
  expect((await publish('owner', live, 2)).status).toBe(200)
  expect((await api('owner', `/worlds/${live}`, 'DELETE')).status).toBe(409)
  expect(await published(live)).not.toBeNull()
})

it('applies availability only on republication and keeps the world published and undeletable', async () => {
  const id = await createWorld(TIDE_HARBOR)
  const live = async () => {
    const bundle = await published(id)
    return (['zh', 'en'] as const).map((locale) => (bundle?.locales[locale].metadata.world as JsonObject).available)
  }
  expect((await publish('owner', id, 2)).status).toBe(200)
  expect(await live()).toEqual([true, true])
  let revision = 2
  for (const next of [false, true]) {
    const source = playableWorldSource(id, TIDE_HARBOR)
    for (const locale of ['zh', 'en'] as const) (source.locales[locale].metadata.world as JsonObject).available = next
    expect((await api('owner', `/worlds/${id}/source`, 'PUT', { baseRevision: revision++, source })).status).toBe(200)
    expect(await live()).toEqual([!next, !next])
    expect((await publish('owner', id, revision)).status).toBe(200)
    expect(await live()).toEqual([next, next])
    expect((await listed(id)).publishedRevision).toBe(revision)
    expect((await api('owner', `/worlds/${id}`, 'DELETE')).status).toBe(409)
  }
})

it('never orphans a KV bundle when publication and deletion race', async () => {
  for (let round = 0; round < 6; round++) {
    const id = await createWorld(TIDE_HARBOR)
    const requests = [() => publish('owner', id, 2), () => api('owner', `/worlds/${id}`, 'DELETE')]
    if (round % 2) requests.reverse()
    const statuses = (await Promise.all(requests.map((send) => send()))).map(({ status }) => status).sort()
    const exists = Boolean(await listed(id))
    expect(statuses).toEqual(exists ? [200, 409] : [204, 404])
    expect((await published(id)) !== null).toBe(exists)
  }
})

it('keeps the Engine integration fixture equal to real publication output', async () => {
  const entries = []
  for (const [id, texts] of [['fixture-tide-harbor', TIDE_HARBOR], ['fixture-star-peak', STAR_PEAK]] as const) {
    const { bundle, serialized } = await buildPublishedBundle(playableWorldSource(id, texts), 1, '2026-12-18T00:00:00.000Z')
    entries.push({ key: `worlds:${id}:published`, value: serialized, metadata: { revision: bundle.revision, sourceHash: bundle.sourceHash } })
  }
  await expect(`${JSON.stringify(entries, null, 2)}\n`).toMatchFileSnapshot('../tests/fixtures/published-worlds.kv.json')
})
