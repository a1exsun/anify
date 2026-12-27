import { expect, it, vi } from 'vitest'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { TIDE_HARBOR, playableWorldSource } from '../tests/fixtures/playable-worlds.ts'
import { serveKeys } from '../tests/fixtures/serve-keys.ts'
import app from './index.ts'
import { createEmptyWorldSource, type JsonObject } from '@anify/module-contract/check'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))
serveKeys(keySet)

function fixture() {
  const { db, prepare, batch, addWorld } = contentDb('owner', 'editor', 'outsider')
  for (const id of ['draft', 'anthromyth']) {
    addWorld(id, createEmptyWorldSource(id, id))
    db.prepare("INSERT INTO world_members(world_id,user_uid,role) VALUES (?,'editor','editor')").run(id)
  }
  const request = async (uid: string | null, path: string, method = 'GET', body?: unknown) => app.request(`https://studio.test/api${path}`, {
    method, headers: { ...(uid ? { Authorization: `Bearer ${await firebaseToken(uid)}` } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, {
    ENVIRONMENT: 'test', CORS_ORIGIN: 'https://studio.test', FIREBASE_PROJECT_ID: PROJECT,
    CONTENT_DB: { prepare, batch }, WORLD_DATA: { get: async () => null },
  } as unknown as Env)
  const save = (uid: string, id: string, baseRevision: number, source: unknown) =>
    request(uid, `/worlds/${id}/source`, 'PUT', { baseRevision, source })
  return { db, request, save, batch }
}

it('rejects unauthenticated requests and hides unrelated worlds from authenticated outsiders', async () => {
  const f = fixture()
  expect((await f.request(null, '/worlds')).status).toBe(401)
  expect(await (await f.request('outsider', '/worlds')).json()).toEqual({ worlds: [] })
  for (const [path, method] of [['/worlds/draft/source', 'GET'], ['/worlds/draft/source', 'PUT'], ['/worlds/draft', 'DELETE'], ['/worlds/draft/members', 'GET'], ['/worlds/draft/members', 'POST'], ['/worlds/draft/members/editor', 'DELETE'], ['/worlds/draft/published', 'GET'], ['/worlds/draft/submit', 'POST']]) {
    expect((await f.request('outsider', path, method, method === 'PUT' || method === 'POST' ? {} : undefined)).status).toBe(404)
  }
  expect(f.batch).not.toHaveBeenCalled()
})

it('allows editor reads and saves, but reserves membership, deletion and submission for owners', async () => {
  const f = fixture()
  expect((await f.request('editor', '/worlds/draft/source')).status).toBe(200)
  expect((await f.save('editor', 'draft', 1, createEmptyWorldSource('draft', 'Edited'))).status).toBe(200)
  for (const [path, method] of [['/worlds/draft', 'DELETE'], ['/worlds/draft/members', 'POST'], ['/worlds/draft/members/owner', 'DELETE'], ['/worlds/draft/submit', 'POST']]) {
    expect((await f.request('editor', path, method, method === 'POST' ? { email: 'outsider@test.invalid' } : undefined)).status).toBe(403)
  }
  expect((await f.request('owner', '/worlds/draft/members/editor', 'DELETE')).status).toBe(204)
  expect((await f.request('editor', '/worlds/draft/source')).status).toBe(404)
  expect((await f.request('owner', '/worlds/draft', 'DELETE')).status).toBe(204)
  expect(f.db.prepare("SELECT * FROM world_revisions WHERE world_id='draft'").all()).toEqual([])
  // The other world keeps its editor and its content.
  expect((await f.request('editor', '/worlds/anthromyth/source')).status).toBe(200)
})

it('rejects stale saves and submissions without overwriting the winning draft', async () => {
  const f = fixture()
  const source = createEmptyWorldSource('anthromyth', 'Winner')
  expect((await f.save('owner', 'anthromyth', 1, source)).status).toBe(200)
  expect((await f.save('editor', 'anthromyth', 1, createEmptyWorldSource('anthromyth', 'Stale'))).status).toBe(409)
  expect((await f.save('editor', 'anthromyth', 9, createEmptyWorldSource('anthromyth', 'Ahead'))).status).toBe(409)
  const submit = (body: object) => f.request('owner', '/worlds/anthromyth/submit', 'POST', body)
  expect((await submit({ expectedRevision: 1, licence: 'CC-BY-4.0' })).status).toBe(409)
  expect((await submit({ expectedRevision: 2 })).status).toBe(400)
  const saved = await (await f.request('editor', '/worlds/anthromyth/source')).json() as { baseRevision: number; source: unknown }
  expect(saved).toMatchObject({ baseRevision: 2, source })
  expect((await f.request('owner', '/worlds/anthromyth/published')).status).toBe(404)
})

it('names the command for publishing where no repository is set up', async () => {
  const f = fixture()
  expect((await f.save('owner', 'draft', 1, playableWorldSource('draft', TIDE_HARBOR))).status).toBe(200)
  const response = await f.request('owner', '/worlds/draft/submit', 'POST', { expectedRevision: 2, licence: 'CC-BY-4.0' })
  expect([response.status, await response.json()]).toEqual([422, { error: expect.stringContaining('publish-module') }])
})

it('lists every world with the role, the Chinese name and the last change first', async () => {
  const f = fixture()
  f.db.exec("UPDATE worlds SET updated_at='2020-01-01' WHERE id='draft'; UPDATE worlds SET updated_at='2021-01-01' WHERE id='anthromyth'")
  const list = async (uid: string) => (await (await f.request(uid, '/worlds')).json() as { worlds: Array<{ id: string; name: string; role: string }> }).worlds.map(({ id, name, role }) => [id, name, role])
  expect(await list('editor')).toEqual([['anthromyth', 'anthromyth', 'editor'], ['draft', 'draft', 'editor']])
  const renamed = createEmptyWorldSource('draft', 'New name')
  ;(renamed.locales.zh.metadata.world as JsonObject).name = '新名字'
  expect((await f.save('editor', 'draft', 1, renamed)).status).toBe(200)
  expect(await list('owner')).toEqual([['draft', '新名字', 'owner'], ['anthromyth', 'anthromyth', 'owner']])
})

it('creates a world only with a name, ready to be opened by its owner alone', async () => {
  const f = fixture()
  for (const name of [undefined, 7, ' ']) expect((await f.request('owner', '/worlds', 'POST', { name })).status).toBe(400)
  const response = await f.request('owner', '/worlds', 'POST', { name: ' Harbor ' })
  expect(response.status).toBe(201)
  const { world } = await response.json() as { world: { id: string } }
  expect(world).toMatchObject({ name: 'Harbor', role: 'owner', currentRevision: 1 })
  expect((await f.request('owner', `/worlds/${world.id}/source`)).status).toBe(200)
  expect((await f.request('editor', `/worlds/${world.id}/source`)).status).toBe(404)
})

it('limits the worlds of an account to 20 and the saved versions of a world to 500, and says so', async () => {
  const f = fixture()
  const create = async (uid: string) => f.request(uid, '/worlds', 'POST', { name: 'World' })
  // The fixture already gave the owner two.
  for (let index = 2; index < 20; index++) expect((await create('owner')).status).toBe(201)
  const refused = await create('owner')
  expect([refused.status, await refused.json()]).toEqual([403, { error: 'You already own 20 worlds, which is the limit. Delete one to create another.' }])
  expect((await create('editor')).status).toBe(201)
  expect((await f.request('owner', '/worlds/draft', 'DELETE')).status).toBe(204)
  expect((await create('owner')).status).toBe(201)

  const source = createEmptyWorldSource('anthromyth', 'Full')
  f.db.prepare("INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES ('anthromyth',499,?,'owner')").run(JSON.stringify(source))
  f.db.exec("UPDATE worlds SET current_revision=499 WHERE id='anthromyth'")
  expect((await f.save('owner', 'anthromyth', 499, source)).status).toBe(200)
  const full = await f.save('owner', 'anthromyth', 500, source)
  expect([full.status, await full.json()]).toEqual([403, { error: 'Not saved: this world already has 500 saved versions, which is the limit. It can still be submitted.' }])
})

it('lets only the pages of Studio call it from a browser', async () => {
  const ask = async (method: string, Origin: string) => {
    const response = await app.request('https://api.test/none', { method, headers: { Origin } }, { CORS_ORIGIN: 'https://studio.test, https://other.test' } as unknown as Env)
    return [response.status, response.headers.get('Access-Control-Allow-Origin'), response.headers.get('Access-Control-Allow-Methods')]
  }
  expect(await ask('OPTIONS', 'https://other.test')).toEqual([204, 'https://other.test', 'DELETE, GET, OPTIONS, POST, PUT'])
  expect(await ask('OPTIONS', 'https://evil.test')).toEqual([204, null, null])
  expect(await ask('GET', 'https://studio.test')).toEqual([404, 'https://studio.test', null])
  expect(await ask('GET', 'https://evil.test')).toEqual([404, null, null])
})

it('adds a person who has signed in once, by email in any case and as often as asked', async () => {
  const f = fixture()
  const add = async (email?: unknown) => (await f.request('owner', '/worlds/draft/members', 'POST', { email })).status
  expect([await add(), await add(' '), await add('nobody@test.invalid'), await add('owner@test.invalid')]).toEqual([400, 400, 404, 409])
  expect([await add(' Outsider@Test.invalid '), await add('outsider@test.invalid')]).toEqual([201, 201])
  expect((await f.request('outsider', '/worlds/draft/members')).status).toBe(200)
  expect((await f.request('outsider', '/worlds/anthromyth/members')).status).toBe(404)
})

it('keeps an item stackable from one draft to the next, until it was deleted, and only in its own world', async () => {
  const f = fixture()
  const item = (id: string, stackable?: boolean) => {
    const source = createEmptyWorldSource(id, id)
    for (const locale of ['zh', 'en'] as const) source.locales[locale].metadata.items = [{ id: 'potion', ...(stackable === undefined ? {} : { stackable }) }]
    return source
  }
  const half = item('draft', true)
  half.locales.en.metadata.items = [{ id: 'potion' }]
  expect((await f.save('owner', 'draft', 1, half)).status).toBe(400)
  expect((await f.save('owner', 'draft', 1, item('draft', true))).status).toBe(200)
  for (const stackable of [false, undefined]) {
    const refused = await f.save('owner', 'draft', 2, item('draft', stackable))
    expect([refused.status, await refused.text()]).toEqual([400, expect.stringMatching(/可叠放.*Stackable cannot be turned off/)])
  }
  expect((await f.save('owner', 'anthromyth', 1, item('anthromyth', false))).status).toBe(200)
  expect((await f.save('owner', 'draft', 2, createEmptyWorldSource('draft', 'draft'))).status).toBe(200)
  expect((await f.save('owner', 'draft', 3, item('draft', false))).status).toBe(200)
  expect((await f.save('owner', 'draft', 4, item('draft', true))).status).toBe(200)
})

it('gives every saved version of a world back to its owner and editors alone', async () => {
  const f = fixture()
  const second = createEmptyWorldSource('draft', 'Second')
  expect((await f.save('owner', 'draft', 1, second)).status).toBe(200)
  const { revisions } = await (await f.request('editor', '/worlds/draft/revisions')).json() as { revisions: object[] }
  expect(revisions).toEqual([2, 1].map((revision) => ({ revision, createdAt: expect.any(String) })))
  const read = async (uid: string, revision: string) => {
    const response = await f.request(uid, `/worlds/draft/revisions/${revision}`)
    return [response.status, await response.json()]
  }
  expect(await read('editor', '1')).toEqual([200, { source: createEmptyWorldSource('draft', 'draft') }])
  expect(await read('owner', '2')).toEqual([200, { source: second }])
  for (const wrong of ['3', 'x']) expect((await read('owner', wrong))[0]).toBe(404)
  expect((await read('outsider', '1'))[0]).toBe(404)
  expect((await f.request('outsider', '/worlds/draft/revisions')).status).toBe(404)
})

it('lets an editor leave a world, but not remove another editor', async () => {
  const f = fixture()
  expect((await f.request('owner', '/worlds/draft/members', 'POST', { email: 'outsider@test.invalid' })).status).toBe(201)
  expect((await f.request('editor', '/worlds/draft/members/outsider', 'DELETE')).status).toBe(403)
  expect((await f.request('editor', '/worlds/draft/members/editor', 'DELETE')).status).toBe(204)
  expect((await f.request('editor', '/worlds/draft/source')).status).toBe(404)
  expect((await f.request('outsider', '/worlds/draft/source')).status).toBe(200)
  expect((await f.request('editor', '/worlds/anthromyth/source')).status).toBe(200)
})

it('refuses to save the content of one world into another', async () => {
  const f = fixture()
  expect((await f.save('owner', 'draft', 1, createEmptyWorldSource('anthromyth', 'Copy'))).status).toBe(400)
  expect((await f.save('owner', 'draft', 1, null)).status).toBe(400)
})

it('reports storage outages as server errors rather than claiming a conflicting edit', async () => {
  const f = fixture()
  f.batch.mockRejectedValueOnce(new Error('database unavailable'))
  const response = await f.save('owner', 'draft', 1, createEmptyWorldSource('draft', 'Test'))
  expect(response.status).toBe(500)
  expect(f.db.prepare("SELECT current_revision FROM worlds WHERE id='draft'").get()).toEqual({ current_revision: 1 })
})

it('recognizes a concurrent committed revision when the losing batch fails', async () => {
  const f = fixture()
  const winningSource = createEmptyWorldSource('draft', 'Concurrent winner')
  f.batch.mockImplementationOnce(async () => {
    f.db.prepare('INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES (?,2,?,?)').run('draft', JSON.stringify(winningSource), 'editor')
    f.db.prepare("UPDATE worlds SET current_revision=2 WHERE id='draft'").run()
    throw new Error('UNIQUE constraint failed: world_revisions.world_id, world_revisions.revision')
  })
  expect((await f.save('owner', 'draft', 1, createEmptyWorldSource('draft', 'Loser'))).status).toBe(409)
  const saved = await (await f.request('owner', '/worlds/draft/source')).json()
  expect(saved).toMatchObject({ baseRevision: 2, source: winningSource })
})

it('reports a failing user table as a server error, not as an invalid session', async () => {
  const { db, request } = fixture()
  db.exec('ALTER TABLE users RENAME TO unavailable')
  expect((await request('owner', '/worlds')).status).toBe(500)
})
