/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import { AdminAccess } from './admin-access.ts'
import app from './index.ts'

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {
    constructor(
      _ctx: unknown,
      public env: Env
    ) {}
  },
}))
vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(),
  jwtVerify: async (token: string) => {
    if (!['admin', 'member', 'owner', 'editor'].includes(token))
      throw new Error('Invalid token')
    return {
      payload: {
        sub: token,
        email: `${token}@test.invalid`,
        email_verified: true,
        role: 'admin',
      },
    }
  },
}))
const databases: DatabaseSync[] = []
afterEach(() => {
  for (const db of databases.splice(0)) db.close()
})

function fixture() {
  const db = new DatabaseSync(':memory:')
  databases.push(db)
  for (const name of ['0001_content_source.sql', '0005_admin_access.sql'])
    db.exec(
      readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8')
    )
  for (const uid of ['admin', 'member', 'owner', 'editor'])
    db.prepare('INSERT INTO users(uid,email) VALUES (?,?)').run(
      uid,
      `${uid}@test.invalid`
    )
  db.exec(
    "UPDATE users SET role='admin' WHERE uid='admin'; INSERT INTO admin_test_players(uid) VALUES ('test-player'); INSERT INTO worlds(id,owner_uid,display_name) VALUES ('world','owner','World'); INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','editor','editor')"
  )
  const prepare = (sql: string) => {
    const statement = db.prepare(sql.replace(/\?(\d+)/g, ':p$1'))
    let args: Record<string, string | number | null> = {}
    const query = {
      bind: (...values: Array<string | number | null>) => {
        args = Object.fromEntries(values.map((v, i) => [`p${i + 1}`, v]))
        return query
      },
      first: async () => statement.get(args) ?? null,
      all: async () => ({ results: statement.all(args) }),
      run: async () => ({ success: true, meta: statement.run(args) }),
    }
    return query
  }
  const engine = vi.fn(async (request: Request) =>
    Response.json({ method: request.method }, { status: 200 })
  )
  const env = {
    ENVIRONMENT: 'preview',
    FIREBASE_PROJECT_ID: 'test',
    CORS_ORIGIN: 'https://studio.test',
    CONTENT_DB: { prepare },
    ANIFY_ENGINE: { fetch: engine },
    ANIFY_E2E_AUTH_TOKEN: 'preview-token',
    ANIFY_E2E_AUTH_UID: 'admin',
    ANIFY_E2E_AUTH_EMAIL: 'admin@test.invalid',
  } as unknown as Env
  const request = (
    uid: string | null,
    path: string,
    method = 'GET',
    body?: unknown
  ) =>
    app.request(
      `https://studio.test${path}`,
      {
        method,
        headers: {
          ...(uid ? { Authorization: `Bearer ${uid}` } : {}),
          'Content-Type': 'application/json',
          'Idempotency-Key': 'edit-1',
          'x-admin': 'true',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      env
    )
  const binding = new AdminAccess({} as ExecutionContext, env)
  const check = (actor: string, player = 'test-player') =>
    binding.fetch(
      new Request(
        `https://studio.internal/player-save-access?actorUid=${actor}&playerUid=${player}`
      )
    )
  return { db, env, engine, request, check }
}

it('defaults all users to member and never promotes world owners, editors or caller claims', async () => {
  const f = fixture()
  for (const uid of ['member', 'owner', 'editor']) {
    expect(await (await f.request(uid, '/api/session')).json()).toEqual({
      uid,
      role: 'member',
    })
    expect((await f.request(uid, '/api/admin/test-players')).status).toBe(403)
    expect(
      (await f.request(uid, '/api/admin/players/test-player/save', 'PUT', {}))
        .status
    ).toBe(403)
    expect((await f.check(uid)).status).toBe(403)
  }
  expect((await f.request(null, '/api/admin/test-players')).status).toBe(401)
  const refused = await f.request('unknown', '/api/admin/test-players')
  expect(refused.status).toBe(401)
  expect(await refused.json()).toEqual({ error: 'Sign in is required' })
  expect(f.engine).not.toHaveBeenCalled()
  expect(() =>
    f.db.exec("UPDATE users SET role='owner' WHERE uid='member'")
  ).toThrow()
})

it('reads fresh admin and target grants on each binding call and fails on database outages', async () => {
  const f = fixture()
  expect((await f.check('admin')).status).toBe(204)
  expect((await f.check('admin', 'real-player')).status).toBe(403)
  f.db.exec("DELETE FROM admin_test_players WHERE uid='test-player'")
  expect((await f.check('admin')).status).toBe(403)
  f.db.exec(
    "INSERT INTO admin_test_players(uid) VALUES ('test-player'); UPDATE users SET role='member' WHERE uid='admin'"
  )
  expect((await f.check('admin')).status).toBe(403)
  vi.spyOn(f.env.CONTENT_DB, 'prepare').mockImplementation(() => {
    throw new Error('storage unavailable')
  })
  await expect(f.check('admin')).rejects.toThrow()
})

it('forwards admin save requests with their actor bearer, target, body and idempotency key intact', async () => {
  const f = fixture()
  expect(await (await f.request('admin', '/api/session')).json()).toEqual({
    uid: 'admin',
    role: 'admin',
  })
  expect(
    await (await f.request('admin', '/api/admin/test-players')).json()
  ).toEqual({ players: [{ uid: 'test-player' }] })
  const body = { record: { uid: 'test-player' }, expectedVersion: 12 }
  expect(
    (
      await f.request(
        'admin',
        '/api/admin/players/test-player/save',
        'PUT',
        body
      )
    ).status
  ).toBe(200)
  const request = f.engine.mock.calls[0][0]
  expect(new URL(request.url).pathname).toBe(
    '/api/v1/admin/players/test-player/save'
  )
  expect(request.headers.get('authorization')).toBe('Bearer admin')
  expect(request.headers.get('idempotency-key')).toBe('edit-1')
  expect(await request.json()).toEqual(body)
  expect(
    (
      await f.request(
        'admin',
        '/player-save-access?actorUid=admin&playerUid=test-player'
      )
    ).status
  ).toBe(404)
  expect(
    (
      await f.request('admin', '/api/admin/users/member', 'PUT', {
        role: 'admin',
      })
    ).status
  ).toBe(404)
})

it('does not let the preview auth bypass acquire admin privileges even when its UID belongs to an admin', async () => {
  const f = fixture()
  expect(
    await (await f.request('preview-token', '/api/session')).json()
  ).toEqual({ uid: 'admin', role: 'member' })
  expect(
    (await f.request('preview-token', '/api/admin/test-players')).status
  ).toBe(403)
  expect(
    (
      await f.request(
        'preview-token',
        '/api/admin/players/test-player/save',
        'PUT',
        {}
      )
    ).status
  ).toBe(403)
  expect(f.engine).not.toHaveBeenCalled()
})

it('proxies prompt draft, publication and history only for an authenticated administrator', async () => {
  const f = fixture()
  for (const uid of ['member', 'owner', 'editor', 'preview-token']) {
    expect((await f.request(uid, '/api/admin/prompts/state')).status).toBe(403)
  }
  expect((await f.request(null, '/api/admin/prompts/state')).status).toBe(401)
  const body = { expectedRevision: 3, documents: [] }
  expect((await f.request('admin', '/api/admin/prompts/state', 'PUT', body)).status).toBe(200)
  const request = f.engine.mock.calls.at(-1)![0] as Request
  expect(new URL(request.url).pathname).toBe('/api/v1/prompts/admin/state')
  expect(request.headers.get('authorization')).toBe('Bearer admin')
  expect(await request.json()).toEqual(body)
  expect((await f.request('admin', '/api/admin/prompts/publish', 'POST', { expectedRevision: 4 })).status).toBe(200)
  expect((await f.request('admin', '/api/admin/prompts/history/3')).status).toBe(200)
})

it('lets an admin promote another editor and exposes their account role without changing world membership', async () => {
  const f = fixture()
  f.db.exec("INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','admin','editor')")
  const path = '/api/admin/worlds/world/members/editor/promote'
  expect((await f.request('admin', path, 'POST')).status).toBe(204)
  expect((await f.request('admin', path, 'POST')).status).toBe(204)
  expect(await (await f.request('editor', '/api/session')).json()).toEqual({ uid: 'editor', role: 'admin' })
  expect((await f.request('editor', '/api/admin/test-players')).status).toBe(200)
  const list = await (await f.request('admin', '/api/worlds/world/members')).json() as { members: unknown[] }
  expect(list.members).toContainEqual(expect.objectContaining({ userId: 'editor', role: 'editor', accountRole: 'admin' }))
  expect((await f.request('editor', '/api/worlds/world/members/admin', 'DELETE')).status).toBe(403)
})

it('rejects promotion by non-admins, unauthenticated callers and preview tokens', async () => {
  const f = fixture()
  f.db.exec("INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','admin','editor')")
  const path = '/api/admin/worlds/world/members/editor/promote'
  for (const uid of ['owner', 'editor', 'member', 'preview-token']) {
    expect((await f.request(uid, path, 'POST')).status).toBe(403)
  }
  expect((await f.request(null, path, 'POST')).status).toBe(401)
  expect(f.db.prepare("SELECT role FROM users WHERE uid='editor'").get()).toEqual({ role: 'member' })
  f.db.exec("UPDATE users SET role='member' WHERE uid='admin'")
  expect((await f.request('admin', path, 'POST')).status).toBe(403)
})

it('limits promotion to other editors in an accessible world', async () => {
  const f = fixture()
  expect((await f.request('admin', '/api/admin/worlds/world/members/editor/promote', 'POST')).status).toBe(404)
  f.db.exec("INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','admin','editor')")
  for (const uid of ['owner', 'member', 'missing']) {
    expect((await f.request('admin', `/api/admin/worlds/world/members/${uid}/promote`, 'POST')).status).toBe(404)
  }
  expect((await f.request('admin', '/api/admin/worlds/missing/members/editor/promote', 'POST')).status).toBe(404)
  expect((await f.request('admin', '/api/admin/worlds/world/members/admin/promote', 'POST')).status).toBe(400)
  expect(f.db.prepare("SELECT role FROM users WHERE uid='editor'").get()).toEqual({ role: 'member' })
})
