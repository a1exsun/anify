import { expect, it, vi } from 'vitest'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { AdminAccess } from './admin-access.ts'
import app from './index.ts'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))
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

function fixture() {
  const { db, prepare, addWorld } = contentDb('admin', 'member', 'owner', 'editor')
  addWorld('world', {})
  db.exec(`UPDATE users SET role='admin' WHERE uid='admin';
    INSERT INTO admin_test_players(uid) VALUES ('test-player');
    INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','editor','editor')`)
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
  return { db, env, prepare, engine, request, check }
}

const save = '/api/admin/players/test-player/save'
const promote = '/api/admin/worlds/world/members/editor/promote'
const joinWorld = "INSERT INTO world_members(world_id,user_uid,role) VALUES ('world','admin','editor')"

// The tokens of all accounts claim the role admin. The preview token carries the UID of a real admin.
it('refuses everything for admins to world owners, editors, caller claims and the preview token', async () => {
  const f = fixture()
  f.db.exec(joinWorld)
  const requests = [
    ['/api/admin/test-players', 'GET'],
    [save, 'PUT'],
    ['/api/admin/prompts/state', 'GET'],
    [promote, 'POST'],
  ]
  for (const uid of ['member', 'owner', 'editor', 'preview-token']) {
    expect(await (await f.request(uid, '/api/session')).json()).toMatchObject({ role: 'member' })
    for (const [path, method] of requests) {
      expect([uid, path, (await f.request(uid, path, method)).status]).toEqual([uid, path, 403])
    }
  }
  for (const [path, method] of requests) {
    expect((await f.request(null, path, method)).status).toBe(401)
  }
  const refused = await f.request('unknown', '/api/admin/test-players')
  expect(refused.status).toBe(401)
  expect(await refused.json()).toEqual({ error: 'Sign in is required' })
  expect(f.engine).not.toHaveBeenCalled()
  expect(f.db.prepare("SELECT uid FROM users WHERE role='admin'").all()).toEqual([{ uid: 'admin' }])
  expect(() => f.db.exec("UPDATE users SET role='owner' WHERE uid='member'")).toThrow()

  f.db.exec("UPDATE users SET role='member' WHERE uid='admin'")
  for (const [path, method] of requests) {
    expect((await f.request('admin', path, method)).status).toBe(403)
  }
})

it('reads fresh admin and target grants on each binding call and fails on database outages', async () => {
  const f = fixture()
  for (const uid of ['member', 'owner', 'editor']) expect((await f.check(uid)).status).toBe(403)
  expect((await f.check('admin')).status).toBe(204)
  expect((await f.check('admin', 'real-player')).status).toBe(403)
  f.db.exec("DELETE FROM admin_test_players WHERE uid='test-player'")
  expect((await f.check('admin')).status).toBe(403)
  f.db.exec("INSERT INTO admin_test_players(uid) VALUES ('test-player'); UPDATE users SET role='member' WHERE uid='admin'")
  expect((await f.check('admin')).status).toBe(403)
  f.prepare.mockImplementation(() => { throw new Error('storage unavailable') })
  await expect(f.check('admin')).rejects.toThrow()
})

it('has no admin pages outside preview, not even for an admin', async () => {
  const f = fixture()
  f.env.ENVIRONMENT = 'production'
  expect((await f.request('admin', '/api/admin/test-players')).status).toBe(404)
  expect((await f.request('admin', save, 'PUT', {})).status).toBe(404)
  expect(f.engine).not.toHaveBeenCalled()
})

it('answers the Engine only in preview, and only the one question with both people named', async () => {
  const { env } = fixture()
  const ask = async (path: string, method = 'GET', vars = {}) =>
    (await new AdminAccess({} as ExecutionContext, { ...env, ...vars }).fetch(new Request(`https://studio.internal${path}`, { method }))).status
  const question = '/player-save-access?actorUid=admin&playerUid=test-player'
  expect(await ask(question)).toBe(204)
  expect(await ask(question, 'GET', { ENVIRONMENT: 'production' })).toBe(404)
  expect(await ask(question, 'POST')).toBe(404)
  expect(await ask(question.replace('player-save-access', 'other'))).toBe(404)
  expect(await ask('/player-save-access?actorUid=admin')).toBe(400)
  expect(await ask('/player-save-access?playerUid=test-player')).toBe(400)
})

it.each([
  [save, 'PUT', '/api/v1/admin/players/test-player/save'],
  ['/api/admin/prompts/state', 'PUT', '/api/v1/prompts/admin/state'],
  ['/api/admin/prompts/publish', 'POST', '/api/v1/prompts/admin/publish'],
])('forwards %s to Engine with the bearer, body and idempotency key of the admin', async (path, method, target) => {
  const f = fixture()
  const body = { expectedVersion: 12 }
  expect((await f.request('admin', path, method, body)).status).toBe(200)
  const request = f.engine.mock.calls[0][0]
  expect([request.method, new URL(request.url).pathname]).toEqual([method, target])
  expect(request.headers.get('authorization')).toBe('Bearer admin')
  expect(request.headers.get('idempotency-key')).toBe('edit-1')
  expect(await request.json()).toEqual(body)
})

it('shows an admin their role, the test players and old prompts, and offers no other way to a role or a save', async () => {
  const f = fixture()
  expect((await f.request('admin', '/api/admin/prompts/history/3')).status).toBe(200)
  expect(await (await f.request('admin', '/api/session')).json()).toEqual({ uid: 'admin', role: 'admin' })
  expect(await (await f.request('admin', '/api/admin/test-players')).json()).toEqual({ players: [{ uid: 'test-player' }] })
  expect((await f.request('admin', '/player-save-access?actorUid=admin&playerUid=test-player')).status).toBe(404)
  expect((await f.request('admin', '/api/admin/users/member', 'PUT', { role: 'admin' })).status).toBe(404)
})

it('lets an admin promote another editor of their world without changing the world membership', async () => {
  const f = fixture()
  expect((await f.request('admin', promote, 'POST')).status).toBe(404)
  f.db.exec(joinWorld)
  for (const [target, status] of [
    ['world/members/owner', 404],
    ['world/members/member', 404],
    ['world/members/missing', 404],
    ['missing/members/editor', 404],
    ['world/members/admin', 400],
  ]) {
    expect([target, (await f.request('admin', `/api/admin/worlds/${target}/promote`, 'POST')).status]).toEqual([target, status])
  }
  expect((await f.request('editor', '/api/admin/test-players')).status).toBe(403)

  // An editor of another world is not theirs to promote.
  f.db.exec("INSERT INTO worlds(id,owner_uid,display_name) VALUES ('other','owner','Other'); INSERT INTO world_members(world_id,user_uid,role) VALUES ('other','member','editor')")
  expect((await f.request('admin', '/api/admin/worlds/world/members/member/promote', 'POST')).status).toBe(404)
  expect((await f.request('admin', promote, 'POST')).status).toBe(204)
  expect((await f.request('admin', promote, 'POST')).status).toBe(204)
  expect(await (await f.request('editor', '/api/session')).json()).toEqual({ uid: 'editor', role: 'admin' })
  expect((await f.request('editor', '/api/admin/test-players')).status).toBe(200)
  const { members } = await (await f.request('admin', '/api/worlds/world/members')).json() as { members: unknown[] }
  expect(members).toContainEqual(expect.objectContaining({ userId: 'editor', role: 'editor', accountRole: 'admin' }))
  expect((await f.request('editor', '/api/worlds/world/members/admin', 'DELETE')).status).toBe(403)
})
