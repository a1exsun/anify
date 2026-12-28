import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'

import { authorized, session, type Env } from './session.ts'

const SESSION_KEY = 'key'
const WEB_ORIGIN = 'https://web.test'
const now = () => Math.floor(Date.now() / 1000)
const engine = (answer: () => Response, seen: unknown[] = []) => ({
  SESSION_KEY, WEB_ORIGIN, ENGINE: { fetch: async (url: string, init: object) => { seen.push({ url, ...init }); return answer() } },
}) as unknown as Env
const ok = () => Response.json({})
const ask = (env: Env, method = 'POST') => session(new Request('https://scene.test/session', { method, headers: { Origin: WEB_ORIGIN, Authorization: 'Bearer aaa.bbb.ccc' } }), env)
const cookie = (expiry: number, key = SESSION_KEY) => {
  const payload = `${expiry}.${crypto.randomUUID()}`
  return `__Host-UE=${payload}.${createHmac('sha256', key).update(payload).digest('base64')}`
}
const allowed = (Cookie: string, env = engine(ok)) => authorized(new Request('https://scene.test/', { headers: { Cookie } }), env)

test('a session ends in time and cannot be extended or made with another key', async () => {
  const valid = cookie(now() + 60)
  assert.equal(await allowed(`a=b; ${valid}`), true)
  assert.equal(await allowed(cookie(now() - 1)), false)
  assert.equal(await allowed(cookie(now() + 60, 'other')), false)
  assert.equal(await allowed(valid.replace(/=\d+/, `=${now() + 9999}`)), false)
  assert.equal(await allowed('__Host-UE=x'), false)
  assert.equal(await allowed(valid, { ...engine(ok), SESSION_KEY: undefined }), false)
})

test('a new session lasts 15 minutes and stays on this host', async () => {
  const value = (await ask(engine(ok))).headers.get('Set-Cookie')!
  assert.match(value, /^__Host-UE=\S+; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=900$/)
  assert.ok(Math.abs(Number(/=(\d+)/.exec(value)![1]) - now() - 900) <= 1)
  assert.equal(await allowed(value.split(';')[0]!), true)
})

test('only a JSON answer of Engine to the token of this player opens a session', async () => {
  const seen: unknown[] = []
  await ask(engine(ok, seen))
  assert.deepEqual(seen, [{ url: 'https://engine/api/v1/player/save', headers: { Authorization: 'Bearer aaa.bbb.ccc' }, redirect: 'manual' }])
  // This player has signed in but has no save yet.
  assert.equal((await ask(engine(() => Response.json({ initialized: false, record: null })))).status, 204)
  for (const answer of [() => Response.json({}, { status: 500 }), () => Response.json({}, { status: 302 }), () => new Response('<html>'), () => new Response(null)]) {
    const refused = await ask(engine(answer))
    assert.deepEqual([refused.status, refused.headers.get('Set-Cookie')], [401, null])
  }
})

test('the page of the parent can read each answer, and only POST opens a session', async () => {
  for (const [method, env, status] of [['OPTIONS', engine(ok), 204], ['GET', engine(ok), 405], ['POST', { ...engine(ok), SESSION_KEY: undefined }, 503], ['POST', engine(ok), 204]] as const) {
    const { status: actual, headers } = await ask(env, method)
    assert.deepEqual([actual, ...['Origin', 'Credentials', 'Methods', 'Headers'].map((name) => headers.get(`Access-Control-Allow-${name}`)), headers.get('Vary')], [status, WEB_ORIGIN, 'true', 'POST', 'Authorization', 'Origin'])
    assert.equal(headers.has('Set-Cookie'), method === 'POST' && status === 204)
  }
})
