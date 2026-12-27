import assert from 'node:assert/strict'
import test from 'node:test'

import release from './release.json' with { type: 'json' }
import worker from './scene.ts'
import type { Env } from './session.ts'

const { version } = release
const names = { 'index.html': 'html', 'index.html.br': 'br', 'app.wasm': '012345' }
const files = new Map(Object.entries(names).map(([name, body]) => [`${version}/${name}`, body]))
Object.assign(release.files, Object.fromEntries(Object.entries(names).map(([name, body]) => [name, { size: body.length, sha256: `hash of ${name}` }])))
const SCENE = {
  get(key: string, { range }: { range?: { offset: number; length: number } } = {}) {
    const value = files.get(key)
    if (!value) return null
    return {body:range ? value.slice(range.offset, range.offset + range.length) : value}
  },
}
const env = { WEB_ORIGIN: 'https://web.test', SCENE, SESSION_KEY: crypto.randomUUID(), ENGINE: { fetch: async () => Response.json({}) } } as unknown as Env
const login = (origin = 'https://web.test', auth = 'Bearer aaa.bbb.ccc', bindings = env) =>
  worker.fetch(new Request('https://scene.test/session', {method:'POST', headers:{Origin:origin, Authorization:auth}}), bindings)
const response = await login()
const Cookie = response.headers.get('Set-Cookie')!.split(';')[0]!
test('only verified sessions from Preview can read scene objects', async () => {
  assert.equal(response.status, 204)
  assert.match(response.headers.get('Set-Cookie')!, /Secure; HttpOnly; SameSite=Strict/)
  assert.equal((await login('https://wrong.test')).status,403)
  assert.equal((await login(undefined,'Bearer e2e-token')).status,401)
  assert.equal((await login(undefined,undefined,{...env,ENGINE: { fetch: async () => new Response(null, { status: 401 }) } } as unknown as Env)).status,401)
  for (const cookie of ['',Cookie.replace(/=./,'=0'),Cookie.replace(/\.[a-f0-9]/,'.x')]) {
    assert.equal((await worker.fetch(new Request('https://scene.test/',{headers:{Cookie:cookie}}),env)).status,401)
  }
  const cache = await get('sw.js', {}, 'HEAD')
  assert.deepEqual([cache.status, cache.headers.get('Content-Type')], [200, 'text/javascript; charset=utf-8'])
})
const get = (path: string, headers = {}, method = 'GET') => worker.fetch(new Request('https://scene.test/' + path, {headers:{Cookie,...headers}, method}), env)

test('the bridge and embedding policy agree on the Web origin', async () => {
  const response = await get('scene-hosts.json')
  const { origins } = await response.json() as { origins: string[] }
  assert.deepEqual(origins, ['https://web.test'])
  assert.equal(response.headers.get('Content-Security-Policy'), 'frame-ancestors ' + origins[0])
  assert.equal(response.headers.get('Cross-Origin-Embedder-Policy'), 'require-corp')
  assert.equal((await get('missing')).status, 404)
  assert.equal((await get('', {}, 'POST')).status, 405)
})
test('serve Brotli as encoded bytes and ranges against the plain object', async () => {
  assert.equal(await (await get('', {'Accept-Encoding':'br'})).text(), 'br')
  assert.equal(await (await get('', {'Accept-Encoding':'br;q=0'})).text(), 'html')
  assert.equal((await get('app.wasm', {}, 'HEAD')).headers.get('content-type'), 'application/wasm')
  for (const [range, body] of [['1-2', '12'], ['-2', '45'], ['3-', '345'], ['0-9', '012345']] as const) {
    const response = await get('app.wasm', {Range:'bytes=' + range})
    assert.equal(response.status, 206)
    assert.equal(await response.text(), body)
  }
  assert.equal((await get('app.wasm', {Range:'bytes=6-'})).status, 416)
})
test('a kept file is confirmed by the tag of its content and encoding, and only after the login check', async () => {
  const br = {'Accept-Encoding':'gzip, br'}
  const cases = [['', br, '"hash of index.html-br"', 'br'], ['', {}, '"hash of index.html"', 'html'], ['app.wasm', br, '"hash of app.wasm"', '012345']] as const
  for (const [path, accept, etag, body] of cases) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get(path, accept, method)
      assert.equal(response.headers.get('ETag'), etag)
      assert.equal(response.headers.get('Cache-Control'), 'private, no-cache')
      assert.equal(response.headers.get('Vary'), 'Accept-Encoding')
      assert.equal(await response.text(), method === 'GET' ? body : '')
      for (const tag of [etag, 'W/' + etag, '"other", ' + etag]) {
        const same = await get(path, {...accept, 'If-None-Match':tag}, method)
        assert.equal(same.status, 304)
        assert.equal(same.body, null)
        assert.equal(same.headers.get('ETag'), etag)
        assert.equal(same.headers.get('Cache-Control'), 'private, no-cache')
      }
    }
    const denied = await worker.fetch(new Request('https://scene.test/' + path, {headers:{...accept, 'If-None-Match':etag}}), env)
    assert.equal(denied.status, 401)
    assert.equal(denied.headers.get('Cache-Control'), 'private, no-store')
    for (const old of ['"000000000000"', '"000000000000-br"']) {
      const changed = await get(path, {...accept, 'If-None-Match':old})
      assert.equal(changed.status, 200)
      assert.equal(await changed.text(), body)
    }
  }
  // The tag of one encoding never confirms the other.
  assert.equal(await (await get('', {...br, 'If-None-Match':'"hash of index.html"'})).text(), 'br')
  assert.equal(await (await get('', {'If-None-Match':'"hash of index.html-br"'})).text(), 'html')
})
test('a range carries the tag of the plain file and continues only a copy of the same content', async () => {
  const Range = 'bytes=1-2'
  const part = await get('app.wasm', {Range, 'Accept-Encoding':'br'})
  assert.equal(part.headers.get('ETag'), '"hash of app.wasm"')
  assert.equal((await get('app.wasm', {Range, 'If-Range':'"hash of app.wasm"'})).status, 206)
  const whole = await get('app.wasm', {Range, 'If-Range':'"000000000000"'})
  assert.equal(whole.status, 200)
  assert.equal(await whole.text(), '012345')
  assert.equal((await get('app.wasm', {Range, 'If-None-Match':'"hash of app.wasm"'})).status, 304)
})
test('the session, the list of hosts and errors are never kept', async () => {
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  for (const reply of [await get('scene-hosts.json'), await get('missing'), await get('missing', {'If-None-Match':'"hash of app.wasm"'}), await get('app.wasm', {Range:'bytes=6-'})]) {
    assert.equal(reply.headers.get('Cache-Control'), 'private, no-store')
    assert.equal(reply.headers.get('ETag'), null)
  }
})
