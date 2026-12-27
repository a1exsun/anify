import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { cut } from './release.ts'

const source = readFileSync(join(import.meta.dirname, '../Build/Wasm/Template/sw.js'), 'utf8')
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** A browser with sw.js and an empty cache, and the host that it asks. */
function browser() {
  const store = new Map<string, Response>()
  const host = { files: {} as Record<string, Uint8Array>, status: 200, tag: '', asked: [] as string[] }
  const cache = {
    keys: async () => Array.from(store.keys(), (url) => ({ url })),
    match: async (key: string) => store.get(key)?.clone(),
    put: async (key: string, value: Response) => { store.set(key, new Response(await value.arrayBuffer())) },
    delete: async ({ url }: { url: string }) => store.delete(url),
  }
  const storage = { open: async () => cache }
  const fetch = async (input: string | { url: string; headers: Headers }, init: { headers?: Record<string, string> } = {}) => {
    const { pathname } = new URL(typeof input === 'string' ? input : input.url, 'https://scene.test')
    const range = init.headers?.Range ?? (typeof input === 'string' ? null : input.headers.get('Range'))
    if (pathname !== '/parts.json') host.asked.push(range ?? pathname)
    const body = host.files[pathname.slice(1)]
    if (host.status !== 200 && pathname !== '/parts.json') return new Response(null, { status: host.status })
    if (!body) return new Response(null, { status: 404 })
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(range ?? '') ?? []
    return from ? new Response(body.slice(Number(from), Number(to) + 1), { status: 206 }) : new Response(body.slice(), { headers: { ETag: `"${host.tag}-br"` } })
  }
  const listeners: Record<string, (event: object) => void> = {}
  const self = { addEventListener: (type: string, listener: (event: object) => void) => { listeners[type] = listener } }
  new Function('self', 'caches', 'fetch', 'location', source)(self, storage, fetch, { origin: 'https://scene.test' })
  const read = async (path: string, range?: string, mode = 'cors') => {
    let answer: Promise<Response> | undefined
    const waits: Promise<unknown>[] = []
    listeners.fetch!({
      request: { url: `https://scene.test/${path}`, method: 'GET', mode, headers: new Headers(range ? { Range: `bytes=${range}` } : {}) },
      respondWith: (value: Promise<Response>) => { answer = value }, waitUntil: (value: Promise<unknown>) => waits.push(value),
    })
    const response = await answer
    const body = response && Buffer.from(await response.arrayBuffer())
    await Promise.all(waits)
    return response && { status: response.status, body: body!, place: response.headers.get('Content-Range') }
  }
  const release = (pak: Uint8Array, wasm: Uint8Array) => {
    const list = { 'a.pak': { size: pak.length, parts: cut(pak) }, 'a.wasm': { size: wasm.length, sha256: sha256(wasm) } }
    Object.assign(host, { files: { 'a.pak': pak, 'a.wasm': wasm, 'parts.json': Buffer.from(JSON.stringify(list)) }, tag: sha256(wasm), asked: [] })
  }
  return { host, store, cache, storage, read, release, names: () => Array.from(store.keys(), (url) => url.split('/').pop()).sort() }
}

const pak = randomBytes(3 << 20)
const moved = Buffer.concat([pak.subarray(0, 1 << 20), randomBytes(100), pak.subarray(1 << 20)])
const wasm = randomBytes(1000)

test('the same bytes are cut the same way, and inserted bytes change only the parts around them', () => {
  const parts = cut(pak)
  assert.deepEqual(cut(pak), parts)
  assert.deepEqual(Buffer.concat(parts.map(([, start, size]) => pak.subarray(start, start + size))), pak)
  assert.ok(parts.every(([, , size], i) => size <= 1 << 20 && (size >= 1 << 16 || i === parts.length - 1)))
  const known = new Set(parts.map(([name]) => name))
  const changed = cut(moved).filter(([name]) => !known.has(name))
  assert.ok(changed.length > 0 && changed.length <= 3, `${changed.length} parts changed`)
  assert.equal(cut(moved).at(-1)![0], parts.at(-1)![0])
})

test('a read is put together from its parts, which are downloaded once, and a new package only brings what changed', async () => {
  const { host, read, release, names } = browser()
  release(pak, wasm)
  const [first, second] = await Promise.all([read('//a.pak', '1000-1999999'), read('a.pak', '1000-1999999')])
  assert.deepEqual([first!.status, first!.place], [206, `bytes 1000-1999999/${pak.length}`])
  assert.ok(first!.body.equals(pak.subarray(1000, 2000000)) && second!.body.equals(first!.body))
  assert.equal(host.asked.length, 1, 'neighbours share a request, and so do two reads at once')
  const end = await read('a.pak', `${pak.length - 10}-${pak.length + 99}`)
  assert.deepEqual([end!.body.equals(pak.subarray(-10)), end!.place], [true, `bytes ${pak.length - 10}-${pak.length - 1}/${pak.length}`])
  assert.ok((await read('a.pak'))!.body.equals(pak))
  assert.ok((await read('a.wasm'))!.body.equals(wasm))
  host.asked = []
  assert.ok((await read('a.pak', '0-'))!.body.equals(pak) && (await read('a.wasm'))!.body.equals(wasm))
  assert.deepEqual(host.asked, [])

  release(moved, randomBytes(1000))
  assert.equal(await read('', undefined, 'navigate'), undefined)
  assert.ok((await read('a.pak', '0-'))!.body.equals(moved))
  assert.equal(host.asked.length, 1)
  assert.deepEqual(names(), cut(moved).map(([name]) => name).sort(), 'the old parts and the old wasm are gone')
})

test('nothing is kept that the host refused or that differs from the list, and pages always come from the host', async () => {
  const { host, read, release, names } = browser()
  release(pak, wasm)
  assert.equal(await read('a.pak', undefined, 'navigate'), undefined)
  host.status = 401
  assert.deepEqual([(await read('a.pak', '0-9'))!.status, (await read('a.wasm'))!.status], [401, 401])
  host.status = 200
  host.files['a.pak'] = randomBytes(pak.length)
  host.tag = 'another package'
  assert.equal((await read('a.pak', '0-9'))!.status, 502)
  await read('a.wasm')
  assert.deepEqual(names(), [])
  host.files['a.pak'] = pak
  assert.ok((await read('a.pak', '0-9'))!.body.equals(pak.subarray(0, 10)), 'a failed part is asked for again')
})

test('a part that the browser dropped is downloaded again, once for two reads', async () => {
  const { host, store, read, release, names } = browser()
  release(pak, wasm)
  await read('a.pak')
  const all = names()
  const [, second] = cut(pak)
  store.delete(`https://scene.test/parts/${second![0]}`)
  host.asked = []
  const both = await Promise.all([read('a.pak'), read('a.pak')])
  assert.ok(both.every((answer) => answer!.body.equals(pak)))
  assert.deepEqual(host.asked, [`bytes=${second![1]}-${second![1] + second![2] - 1}`])
  assert.deepEqual(names(), all)
})

test('a browser without room or without storage still plays', async () => {
  for (const broken of ['room', 'storage']) {
    const { host, cache, storage, read, release } = browser()
    const refuse = async () => { throw new Error('QuotaExceededError') }
    if (broken === 'room') cache.put = refuse
    else storage.open = refuse
    release(pak, wasm)
    for (let visit = 0; visit < 2; visit++) {
      assert.ok((await read('a.pak', '5-9'))!.body.equals(pak.subarray(5, 10)))
      assert.ok((await read('a.wasm'))!.body.equals(wasm))
    }
    assert.equal(host.asked.length, 4)
  }
})
