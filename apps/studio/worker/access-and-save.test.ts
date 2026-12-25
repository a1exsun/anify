/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import app from './index.ts'
import { createEmptyWorldSource } from './content-contract.ts'
import { WorldPublisher } from './world-publisher.ts'

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(protected ctx: unknown, protected env: unknown) {} }, WorkerEntrypoint: class {} }))
const databases: DatabaseSync[] = []
afterEach(() => { for (const db of databases.splice(0)) db.close() })

function fixture() {
  const db = new DatabaseSync(':memory:')
  databases.push(db)
  for (const file of ['0001_content_source.sql', '0004_stackable_items.sql', '0005_admin_access.sql']) db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'))
  for (const uid of ['owner', 'editor', 'outsider']) db.prepare('INSERT INTO users(uid,email) VALUES (?,?)').run(uid, `${uid}@example.test`)
  for (const id of ['draft', 'anthromyth']) {
    db.prepare('INSERT INTO worlds(id,owner_uid,display_name,current_revision) VALUES (?,?,?,1)').run(id, 'owner', id)
    db.prepare('INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES (?,1,?,?)').run(id, JSON.stringify(createEmptyWorldSource(id, id)), 'owner')
    db.prepare('INSERT INTO world_members(world_id,user_uid,role) VALUES (?,?,?)').run(id, 'editor', 'editor')
  }
  const prepare = (sql: string) => {
    const statement = db.prepare(sql.replace(/\?(\d+)/g, ':p$1'))
    let args: Record<string, string | number | null> = {}
    const bound = {
      bind: (...values: Array<string | number | null>) => { args = Object.fromEntries(values.map((v, i) => [`p${i + 1}`, v])); return bound },
      first: async () => statement.get(args) ?? null,
      all: async () => ({ results: statement.all(args) }),
      run: async () => ({ success: true, meta: statement.run(args) }),
    }
    return bound
  }
  const batch = vi.fn(async (statements: Array<{ run: () => Promise<unknown> }>) => {
    db.exec('BEGIN')
    try { const result = []; for (const s of statements) result.push(await s.run()); db.exec('COMMIT'); return result }
    catch (error) { db.exec('ROLLBACK'); throw error }
  })
  const publish = vi.fn(async () => new Response(JSON.stringify({ published: true }), { status: 200 }))
  const publisher = new WorldPublisher({ storage: { get: async () => undefined } } as unknown as DurableObjectState, { CONTENT_DB: { prepare } } as unknown as Env)
  const remove = publisher.remove.bind(publisher)
  const request = (uid: string | null, path: string, method = 'GET', body?: unknown) => app.request(`https://studio.test/api${path}`, {
    method, headers: { ...(uid ? { Authorization: 'Bearer isolated-test-token' } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, {
    ENVIRONMENT: 'test', CORS_ORIGIN: 'https://studio.test', ANIFY_E2E_AUTH_TOKEN: 'isolated-test-token',
    ANIFY_E2E_AUTH_UID: uid, ANIFY_E2E_AUTH_EMAIL: `${uid}@example.test`,
    CONTENT_DB: { prepare, batch }, WORLD_PUBLISHER: { getByName: () => ({ publish, remove }) },
  } as unknown as Env)
  return { db, request, publish, batch }
}

it('rejects unauthenticated requests and hides unrelated worlds from authenticated outsiders', async () => {
  const f = fixture()
  expect((await f.request(null, '/worlds')).status).toBe(401)
  expect(await (await f.request('outsider', '/worlds')).json()).toEqual({ worlds: [] })
  for (const [path, method] of [['/worlds/draft', 'GET'], ['/worlds/draft/source', 'GET'], ['/worlds/draft/source', 'PUT'], ['/worlds/draft', 'DELETE'], ['/worlds/draft/members', 'GET'], ['/worlds/draft/members', 'POST'], ['/worlds/draft/members/editor', 'DELETE'], ['/worlds/anthromyth/publish', 'POST'], ['/worlds/draft/publish', 'POST']]) {
    expect((await f.request('outsider', path, method, method === 'PUT' || method === 'POST' ? {} : undefined)).status).toBe(404)
  }
  expect(f.publish).not.toHaveBeenCalled()
  expect(f.batch).not.toHaveBeenCalled()
})

it('allows editor reads, saves and publication but reserves membership and deletion for owners', async () => {
  const f = fixture()
  expect((await f.request('editor', '/worlds/draft/source')).status).toBe(200)
  expect((await f.request('editor', '/worlds/draft/source', 'PUT', { baseRevision: 1, source: createEmptyWorldSource('draft', 'Edited') })).status).toBe(200)
  for (const [path, method] of [['/worlds/draft', 'DELETE'], ['/worlds/draft/members', 'POST'], ['/worlds/draft/members/owner', 'DELETE']]) {
    expect((await f.request('editor', path, method, method === 'POST' ? { email: 'outsider@example.test' } : undefined)).status).toBe(403)
  }
  expect((await f.request('editor', '/worlds/anthromyth/publish', 'POST', { expectedRevision: 1 })).status).toBe(200)
  expect(f.publish).toHaveBeenCalledWith('anthromyth', 'editor', 1)
  expect((await f.request('editor', '/worlds/draft/publish', 'POST', { expectedRevision: 2 })).status).toBe(200)
  expect(f.publish).toHaveBeenLastCalledWith('draft', 'editor', 2)
  expect((await f.request('owner', '/worlds/draft/members/editor', 'DELETE')).status).toBe(204)
  expect((await f.request('editor', '/worlds/draft/source')).status).toBe(404)
  expect((await f.request('owner', '/worlds/draft', 'DELETE')).status).toBe(204)
  expect(f.db.prepare("SELECT * FROM world_revisions WHERE world_id='draft'").all()).toEqual([])
})

it('rejects stale saves and publishes without overwriting the winning draft or calling publisher', async () => {
  const f = fixture()
  const source = createEmptyWorldSource('anthromyth', 'Winner')
  expect((await f.request('owner', '/worlds/anthromyth/source', 'PUT', { baseRevision: 1, source })).status).toBe(200)
  expect((await f.request('editor', '/worlds/anthromyth/source', 'PUT', { baseRevision: 1, source: createEmptyWorldSource('anthromyth', 'Stale') })).status).toBe(409)
  expect((await f.request('owner', '/worlds/anthromyth/publish', 'POST', { expectedRevision: 1 })).status).toBe(409)
  const saved = await (await f.request('editor', '/worlds/anthromyth/source')).json() as { baseRevision: number; source: unknown; publishedRevision: unknown }
  expect(saved).toMatchObject({ baseRevision: 2, source, publishedRevision: null })
  expect(f.publish).not.toHaveBeenCalled()
})

it('reports storage outages as server errors rather than claiming a conflicting edit', async () => {
  const f = fixture()
  f.batch.mockRejectedValueOnce(new Error('database unavailable'))
  const response = await f.request('owner', '/worlds/draft/source', 'PUT', { baseRevision: 1, source: createEmptyWorldSource('draft', 'Test') })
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
  expect((await f.request('owner', '/worlds/draft/source', 'PUT', { baseRevision: 1, source: createEmptyWorldSource('draft', 'Loser') })).status).toBe(409)
  const saved = await (await f.request('owner', '/worlds/draft/source')).json()
  expect(saved).toMatchObject({ baseRevision: 2, source: winningSource })
})

it('reports a failing user table as a server error, not as an invalid session', async () => {
  const { db, request } = fixture()
  db.exec('ALTER TABLE users RENAME TO unavailable')
  expect((await request('owner', '/worlds')).status).toBe(500)
})
