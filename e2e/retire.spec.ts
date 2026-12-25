// The former preview at this address left a service worker that answers every page but /login and /register from its cache,
// and its home page sends signed-out visitors to /login. This plays such a site, written for this test, and then the new one.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'allow' })

const dist = 'samples/verification-page/dist'
const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const oldPage = `<title>old</title><script>
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  navigator.serviceWorker.register('/sw.js')
  const signIn = localStorage.getItem('sign in at')
  if (signIn && location.pathname === '/') location.assign(signIn)
</script>`
const oldWorker = `
  const name = 'workbox-precache-v2-' + registration.scope
  addEventListener('install', (event) => { skipWaiting(); event.waitUntil(caches.open(name).then((cache) => cache.add('/'))) })
  addEventListener('activate', (event) => event.waitUntil(clients.claim()))
  addEventListener('fetch', (event) => { if (event.request.mode === 'navigate' && !/^\\/(login|register)([/?]|$)/.test(new URL(event.request.url).pathname)) event.respondWith(caches.match('/', { cacheName: name }).then((page) => page ?? fetch(event.request))) })`

let server: Server
let origin: string
let site: 'old' | 'without the script' | 'new'
let asked: string[]
let beforeScript: string

test.beforeEach(async () => {
  site = 'old'
  asked = []
  beforeScript = ''
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://127.0.0.1')
    asked.push(pathname)
    const send = (status: number, type: string, body: string | Buffer) => response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body)
    if (pathname === '/other.js') return send(200, 'text/javascript', '')
    if (site === 'old') return pathname === '/sw.js' ? send(200, 'text/javascript', oldWorker) : send(200, 'text/html', oldPage)
    const file = join(dist, pathname.endsWith('/') ? `${pathname}index.html` : pathname)
    if ((site !== 'new' && pathname === '/sw.js') || !existsSync(file) || !statSync(file).isFile()) return send(404, 'text/html', readFileSync(join(dist, '404.html')))
    return send(200, types[extname(file)] ?? 'text/html', pathname === '/sw.js' ? beforeScript + readFileSync(file, 'utf8') : readFileSync(file))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterEach(() => {
  server.closeAllConnections()
  server.close()
})

const left = (page: Page) => page.evaluate(async () => ({ workers: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).sort() }))

/** Opens the old site until its worker answers. */
async function visitOld(page: Page) {
  await page.goto(origin)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.reload()
  await expect(page).toHaveTitle('old')
}

test('the former preview retires itself in every open tab, once, and leaves everything else alone', async ({ page, context }) => {
  await visitOld(page)
  await page.evaluate(async () => {
    localStorage.setItem('save', 'kept')
    for (const name of ['unrelated', 'workbox-precache-v2-other']) await caches.open(name)
  })
  const adventure = await context.newPage()
  await adventure.goto(`${origin}/adventure/`)
  const gone = await context.newPage()
  await gone.goto(`${origin}/play/room#part`)

  site = 'without the script'
  await page.goto(origin)
  await expect(page, 'the fault this file is for').toHaveTitle('old')

  site = 'new'
  await page.goto(origin)
  const loads: string[] = []
  for (const tab of [page, adventure, gone]) tab.on('framenavigated', (frame) => loads.push(new URL(frame.url()).pathname))
  await expect(page).toHaveTitle('Anify Open 验证页', { timeout: 15_000 })
  await expect(adventure).toHaveTitle('本地冒险样例 · Anify Open')
  await expect(gone, 'an address that no longer exists').toHaveTitle('Anify Open 验证页')
  await page.waitForTimeout(1500)
  expect(loads.sort()).toEqual(['/', '/', '/adventure/'])
  expect(await left(page)).toEqual({ workers: 0, caches: ['unrelated', 'workbox-precache-v2-other'] })
  expect(await page.evaluate(() => localStorage.getItem('save'))).toBe('kept')

  // Rolled back to a release without the script, then to the former preview, and forward again.
  site = 'without the script'
  await page.goto(origin)
  await expect(page).toHaveTitle('Anify Open 验证页')
  site = 'old'
  await visitOld(page)
  site = 'new'
  await page.goto(origin)
  await expect(page).toHaveTitle('Anify Open 验证页', { timeout: 15_000 })
  expect((await left(page)).workers).toBe(0)
})

// Which of the two comes first is up to the browser. Here the script can never move a tab, so only the old page's own reload is left.
test('a tab that reloads itself before the script can move it also gets to the new site, once', async ({ page, context }) => {
  beforeScript = `WindowClient.prototype.navigate = async () => { throw new TypeError('too late') };\n`
  await visitOld(page)
  const adventure = await context.newPage()
  await adventure.goto(`${origin}/adventure/`)
  const gone = await context.newPage()
  await gone.goto(`${origin}/play/room#part`)

  site = 'new'
  const loads: string[] = []
  for (const tab of [adventure, gone]) tab.on('framenavigated', (frame) => loads.push(new URL(frame.url()).pathname))
  await page.goto(origin)
  await expect(page).toHaveTitle('Anify Open 验证页', { timeout: 15_000 })
  await expect(adventure).toHaveTitle('本地冒险样例 · Anify Open')
  await expect(gone).toHaveTitle('Anify Open 验证页')
  await page.waitForTimeout(1500)
  expect(loads.sort()).toEqual(['/', '/adventure/'])
  expect((await left(page)).workers).toBe(0)
})

test('a new visitor gets no worker and never asks for the script', async ({ page }) => {
  site = 'new'
  for (const path of ['/', '/adventure/']) await page.goto(origin + path, { waitUntil: 'networkidle' })
  expect(await left(page)).toEqual({ workers: 0, caches: [] })
  expect(asked).not.toContain('/sw.js')
})

// Without the script the page for missing addresses is alone, with it both retire the worker at the same time.
for (const state of ['without the script', 'new'] as const) {
  for (const address of ['/login', '/register?next=https://example.com/#part']) {
    test(`a signed-out visitor gets from ${address} to the new home page, ${state === 'new' ? 'together with' : 'also without'} sw.js`, async ({ page, context }) => {
      await visitOld(page)
      await page.evaluate(async (path) => {
        localStorage.setItem('sign in at', path)
        for (const name of ['unrelated', 'workbox-precache-v2-other']) await caches.open(name)
      }, address)
      const other = await context.newPage()
      await other.goto(`${origin}/play/room`)
      site = state
      asked = []
      await page.goto(origin, { waitUntil: 'commit' })
      await expect(page).toHaveTitle('Anify Open 验证页')
      await page.waitForTimeout(1500)
      expect(page.url()).toBe(`${origin}/`)
      expect(asked.filter((path) => path === address.split('?')[0]), 'no circles').toHaveLength(1)
      expect(await left(page)).toEqual({ workers: 0, caches: ['unrelated', 'workbox-precache-v2-other'] })
      expect(await page.evaluate(() => localStorage.getItem('sign in at'))).toBe(address)
      await other.goto(`${origin}/`)
      await expect(other).toHaveTitle('Anify Open 验证页')
    })
  }
}

test('the page for missing addresses stays put anywhere else, for anyone else, and when the worker cannot be removed', async ({ page, context }) => {
  const stays = async (tab: Page, path: string) => {
    asked = []
    expect((await tab.goto(origin + path))!.status()).toBe(404)
    await tab.waitForTimeout(500)
    expect(tab.url()).toBe(origin + path)
    expect(asked.filter((found) => found === new URL(path, origin).pathname)).toHaveLength(1)
    await expect(tab.getByRole('link', { name: '回到首页' })).toHaveAttribute('href', '/')
  }
  site = 'new'
  for (const path of ['/login', '/register', '/missing']) await stays(page, path)
  expect(await left(page)).toEqual({ workers: 0, caches: [] })
  expect(asked).not.toContain('/sw.js')

  // Another worker at the root is none of its business.
  await page.goto(origin)
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/other.js')
    await navigator.serviceWorker.ready
    await caches.open(`workbox-precache-v2-${location.origin}/`)
  })
  await stays(page, '/login')
  expect(await left(page)).toEqual({ workers: 1, caches: [`workbox-precache-v2-${origin}/`] })
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration('/'))!.unregister())

  site = 'old'
  await visitOld(page)
  site = 'without the script'
  for (const path of ['/login/', '/login/x', '/register/']) await stays(page, path)
  expect((await left(page)).workers).toBe(1)
  const stuck = await context.newPage()
  await stuck.addInitScript(() => { ServiceWorkerRegistration.prototype.unregister = async () => false })
  await stays(stuck, '/login')
  expect((await left(stuck)).workers).toBe(1)
})
