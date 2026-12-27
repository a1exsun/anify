import assert from 'node:assert/strict'
import test from 'node:test'

import release from './release.json' with { type: 'json' }
import worker from './scene.ts'
import type { Env } from './session.ts'

const files = Object.fromEntries(['index.html', 'index.html.br', 'app.js', 'app.json', 'app.wasm', 'app.pak', 'sw.js'].map((name) => [`${release.version}/${name}`, `${name}:012345`]))
Object.assign(release.files, Object.fromEntries(Object.entries(files).map(([key, body]) => [key.slice(release.version.length + 1), { size: body.length, sha256: key }])))
const SCENE = {
  get: async (key: string, { range }: { range?: { offset: number; length: number } } = {}) => files[key]
    ? { body: range ? files[key].substr(range.offset, range.length) : files[key] } : null,
}
const env = { WEB_ORIGIN: 'https://web.test', SCENE, SESSION_KEY: 'key', ENGINE: { fetch: async () => Response.json({}) } } as unknown as Env
const login = await worker.fetch(new Request('https://scene.test/session', { method: 'POST', headers: { Origin: 'https://web.test', Authorization: 'Bearer a.b.c' } }), env)
const Cookie = login.headers.get('Set-Cookie')!.split(';')[0]!
const get = (path: string, headers = {}, method = 'GET') => worker.fetch(new Request(`https://scene.test/${path}`, { method, headers: { Cookie, ...headers } }), env)

test('every answer keeps the scene isolated, and only files of the package are served', async () => {
  for (const [path, status] of [['', 200], ['app.pak', 200], ['missing', 404], ['sw.js', 200], ['index.html.br', 404], ['%69ndex.html', 404]] as const) {
    const { headers, status: actual } = await get(path)
    assert.equal(actual, status, path)
    assert.deepEqual(['Opener-Policy', 'Embedder-Policy', 'Resource-Policy'].map((name) => headers.get(`Cross-Origin-${name}`)), ['same-origin', 'require-corp', 'cross-origin'])
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff')
  }
})

test('each file has its type, as the browser does not guess one', async () => {
  for (const [path, type] of [['', 'text/html; charset=utf-8'], ['app.js', 'text/javascript; charset=utf-8'], ['app.json', 'application/json'], ['app.wasm', 'application/wasm'], ['app.pak', 'application/octet-stream']] as const) {
    assert.equal((await get(path)).headers.get('Content-Type'), type)
  }
})

test('a compressed file says so, and a part always comes from the plain file', async () => {
  const br = { 'Accept-Encoding': 'gzip, br' }
  for (const method of ['GET', 'HEAD']) {
    const { headers } = await get('', br, method)
    assert.deepEqual([headers.get('Content-Encoding'), headers.get('Content-Length')], ['br', '20'])
  }
  const part = await get('', { ...br, Range: 'bytes=0-4' })
  assert.deepEqual([part.status, part.headers.get('Content-Encoding'), await part.text()], [206, null, 'index'])
})

test('a part names its place in the file, also when more is asked for than there is', async () => {
  for (const [range, status, place, length] of [['0-4', 206, '0-4/15', '5'], ['9-99', 206, '9-14/15', '6'], ['-99', 206, '0-14/15', '15'], ['15-', 416, '*/15', null]] as const) {
    const { status: actual, headers } = await get('app.wasm', { Range: `bytes=${range}` })
    assert.deepEqual([actual, headers.get('Content-Range'), headers.get('Content-Length')], [status, `bytes ${place}`, length])
  }
  const { status, headers } = await get('app.wasm', { Range: 'bytes=0-4' }, 'HEAD')
  assert.deepEqual([status, headers.get('Content-Length'), headers.get('Accept-Ranges')], [200, '15', 'bytes'])
})
