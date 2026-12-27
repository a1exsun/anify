// The page inside a chat, in an app that follows the specification 2026-01-26 of MCP Apps to the letter: two frames, and only what the page declares.
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, type Frame, type Page } from '@playwright/test'
import { sampleWorld } from '../../../packages/module-contract/tests/sample.ts'
import { draftTest, goOn, open, type Draft } from './harness.ts'

/** Puts the page into a frame of its own and passes on every message. */
const SANDBOX = `<!doctype html><style>body { margin: 0 } iframe { display: block; border: 0; width: 100%; height: 100vh }</style><script>
let view
addEventListener('message', ({ source, data }) => {
  if (view && source === view.contentWindow) return parent.postMessage(data, '*')
  if (source !== parent) return
  if (data.method !== 'ui/notifications/sandbox-resource-ready') return view.contentWindow.postMessage(data, '*')
  const { html, csp: { connectDomains, resourceDomains } } = data.params
  const own = resourceDomains.join(' ')
  const policy = "default-src 'none'; script-src 'self' 'unsafe-inline' " + own + "; style-src 'self' 'unsafe-inline' " + own + "; connect-src 'self' " + connectDomains.join(' ')
    + "; img-src 'self' data: " + own + "; font-src 'self' " + own + "; media-src 'self' data: " + own + "; frame-src 'none'; object-src 'none'; base-uri 'self'"
  view = document.createElement('iframe')
  view.name = 'view'
  view.sandbox = 'allow-scripts'
  view.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + html
  document.body.append(view)
})
parent.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/sandbox-proxy-ready', params: {} }, '*')
</script>`

/** The chat of an AI on a phone. `show` puts a page into it, as after a call of a tool. */
const CHAT = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body { margin: 0; padding: 16px 12px; background: #faf9f5; color: #222; font: 16px/1.5 system-ui }
p { margin: 0 0 14px } .user { margin-left: 25%; padding: 10px 14px; border-radius: 16px; background: #e9e6dc }
iframe { display: block; box-sizing: border-box; width: 100%; height: 60px; margin-bottom: 14px; border: 1px solid #ccc; border-radius: 14px }
iframe.full { position: fixed; inset: 0; z-index: 1; height: 100% !important; margin: 0; border: 0; border-radius: 0 }
</style><script>
function say(text, className = "") { document.body.append(Object.assign(document.createElement("p"), { textContent: text, className })) }
function show({ sandbox, contents: [{ text, _meta }], args, result, context, capabilities }) {
  window.sent = []
  const frame = Object.assign(document.createElement('iframe'), { src: sandbox })
  frame.sandbox = 'allow-scripts allow-same-origin'
  const post = (message) => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*')
  addEventListener('message', ({ source, data: { id, method, params } }) => {
    if (source !== frame.contentWindow) return
    sent.push({ method, params })
    if (method === 'ui/notifications/sandbox-proxy-ready') post({ method: 'ui/notifications/sandbox-resource-ready', params: { html: text, csp: _meta.ui.csp } })
    if (method === 'ui/initialize') post({ id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: capabilities, hostContext: context } })
    if (method === 'ui/notifications/initialized') {
      post({ method: 'ui/notifications/tool-input', params: { arguments: args } })
      post({ method: 'ui/notifications/tool-result', params: result })
      post({ method: 'ui/notifications/tool-cancelled', params: { reason: 'late' } })
      post({ id: 'alive', method: 'ping' })
    }
    if (method === 'ui/notifications/size-changed') frame.style.height = params.height + 'px'
    if (method === 'ui/open-link') post(capabilities.refuses ? { id, error: { code: -32000, message: 'Denied' } } : { id, result: {} })
    if (method === 'ui/request-display-mode') {
      frame.className = params.mode === 'fullscreen' ? 'full' : ''
      post({ id, result: { mode: params.mode } })
    }
  })
  document.body.append(frame)
}
</script>`

type App = { context?: object; capabilities?: object; result?: object; served?: (html: string) => string }
type Sent = { method: string; params: Record<string, unknown> }

const PHONE = { displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'], containerDimensions: { width: 366, maxHeight: 5000 } }
const sent = (page: Page) => page.evaluate(() => (window as unknown as { sent: Sent[] }).sent)
const say = (page: Page, text: string, from = '') => page.evaluate(([text, from]) => (window as unknown as { say: (...args: string[]) => void }).say(text, from), [text, from])

const ROOM = `
const add = (name, size, color, at) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ color }))
  mesh.name = name
  mesh.position.set(...at)
  scene.add(mesh)
  return mesh
}
add('floor', [4, 0.1, 4], '#e8c9a8', [0, -0.05, 0])
add('ceiling', [4, 0.1, 4], '#fff', [0, 2.85, 0])
add('wall back', [4, 2.8, 0.1], '#f7c6d4', [0, 1.4, -2])
add('wall left', [0.1, 2.8, 4], '#f4b6c8', [-2, 1.4, 0])
add('wall right', [0.1, 2.8, 4], '#f4b6c8', [2, 1.4, 0])
add('wall front', [4, 2.8, 0.1], '#f7c6d4', [0, 1.4, 2])
add('bed', [1.5, 0.5, 2], '#c86b8e', [0, 0.25, -0.9])
const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 })
const context = canvas.getContext('2d')
context.fillStyle = '#0a4'
context.fillRect(0, 0, 64, 64)
add('poster', [1, 0.7, 0.02], '#fff', [0, 1.7, -1.93]).material.map = new THREE.CanvasTexture(canvas)
Object.assign(room, { id: 'chat-room', author: 'Somebody', name: { zh: '粉色房间', en: 'Pink room' }, description: { zh: '测试', en: 'Test' } })
room.spawn.position = [1.5, 0, 1.4]
look({ from: [1.6, 1.6, 1.6], to: [0, 0.8, -1], cover: true })`
const WORLD = `
Object.assign(world, ${JSON.stringify(sampleWorld())})
world.worldId = 'chat-world'
const drawn = await picture('sun', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="20" height="10" fill="#e84"/></svg>')
for (const { metadata } of Object.values(world.locales)) {
  Object.assign(metadata.world, { id: 'chat-world', coverImage: drawn })
  metadata.realms[0].id = 'chat-world'
  for (const place of [...metadata.areas, ...metadata.regions]) if (place.realmId) place.realmId = 'chat-world'
}
await look(drawn, gallery[0].path)`

for (const kind of ['room', 'world'] as const) {
  const test = draftTest(kind, 'chat').extend<{ chat: (draft: Draft, app?: App) => Promise<Frame> }, { app: { chat: string; sandbox: string } }>({
    app: [
      // eslint-disable-next-line no-empty-pattern
      async ({}, provide) => {
        const servers = await Promise.all([CHAT, SANDBOX].map(async (html) => {
          const server = createServer((_, response) => response.setHeader('Content-Type', 'text/html; charset=utf-8').end(html))
          await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
          return server
        }))
        const [chat, sandbox] = servers.map((server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
        await provide({ chat, sandbox })
        for (const server of servers) server.close()
      },
      { scope: 'worker' },
    ],
    /** Calls open for the draft in a new chat and gives the frame of the page. */
    chat: async ({ page, app }, provide) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await provide(async ({ id, ask }, { context = PHONE, capabilities = { openLinks: {} }, result, served = (html: string) => html } = {}) => {
        const { tools } = await ask('tools/list')
        const uri = tools.find(({ name }: { name: string }) => name === 'open')._meta.ui.resourceUri
        const { contents } = await ask('resources/read', { uri })
        expect(contents[0]).toMatchObject({ uri, mimeType: 'text/html;profile=mcp-app' })
        contents[0].text = served(contents[0].text)
        const args = { draft: id }
        result ??= await ask('tools/call', { name: 'open', arguments: args })
        await page.goto(app.chat)
        await say(page, kind === 'room' ? 'Build a pink room for me in Anify.' : 'Build a world by the sea for me in Anify.', 'user')
        await page.evaluate((options) => (window as unknown as { show: (options: object) => void }).show(options), { sandbox: app.sandbox, contents, args, result, context, capabilities })
        await expect.poll(async () => (await sent(page)).some(({ method }) => method === 'ui/notifications/initialized')).toBe(true)
        return page.frame({ name: 'view' })!
      })
    },
  })

  test(`a ${kind} appears in the chat, changes there and is submitted`, async ({ page, draft, chat }, { project }) => {
    const refused: string[] = []
    page.on('console', (message) => /Content.Security.Policy/i.test(message.text()) && refused.push(message.text()))
    const view = await chat(draft)
    await expect(view.getByRole('status')).toHaveText('Connected, waiting for the AI')
    await expect.poll(() => view.evaluate(() => innerHeight)).toBeGreaterThan(500)
    await expect(view.locator('#note')).toContainText('Anyone with the link in the chat')

    const built = await draft.run(kind === 'room' ? ROOM : WORLD)
    expect(built).toMatchObject({ issues: [] })
    expect(built.error).toBeUndefined()
    expect(built.pictures).toHaveLength(kind === 'room' ? 1 : 2)
    await expect(view.getByRole('status')).toHaveText('Updated')
    if (kind === 'world') {
      const broken = () => view.locator('main img').evaluateAll((images) => images.filter((image) => !(image as HTMLImageElement).naturalWidth).length)
      await expect.poll(broken).toBe(0)
      expect(await view.locator('main img').count()).toBeGreaterThan(2)
    }
    await say(page, 'Here it is. What should I change?')
    mkdirSync('node_modules/.cache/chat-shots', { recursive: true })
    const shot = (name: string) => page.screenshot({ path: `node_modules/.cache/chat-shots/${kind}-${name}-${project.name}.png` })
    await shot('inline')

    // The button leads out through the app, with the ID that changes nothing.
    await view.getByRole('link', { name: kind === 'room' ? 'Try it in the apartment' : 'Try it' }).click()
    const url = `http://localhost:5999/explore?${kind}=${draft.id}`
    await expect.poll(async () => (await sent(page)).find(({ method }) => method === 'ui/open-link')?.params).toEqual({ url })

    await view.getByRole('button', { name: 'Full screen' }).click()
    await expect.poll(() => view.evaluate(() => innerHeight)).toBe(844)
    await shot('full')
    await view.getByRole('button', { name: 'Exit full screen' }).click()
    await expect.poll(() => view.evaluate(() => innerHeight)).toBeLessThan(600)

    // The chat goes on, and the page is far above.
    for (let line = 0; line < 40; line += 1) await say(page, `Line ${line}`)
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    expect((await draft.run(kind === 'room' ? 'look(); return scene.children.length' : 'return world.worldId')).value).toBe(kind === 'room' ? 8 : 'chat-world')

    // Another chat brings the saved draft back, with its pictures.
    const again = await chat(draft)
    await expect(again.getByRole('status')).toHaveText('Connected, waiting for the AI')
    if (kind === 'room') expect((await draft.run(`return scene.getObjectByName('poster').material.map.image.width`)).value).toBe(64)
    expect(refused).toEqual([])
    // Nothing that the page tells the app holds the key.
    expect(JSON.stringify(await sent(page))).not.toContain(draft.link.split('/').pop())

    const { isError, content } = await draft.ask('tools/call', { name: 'submit', arguments: { draft: draft.id, licence: 'CC-BY-4.0' } })
    expect([isError, content[0].text]).toEqual([false, expect.stringContaining('pullRequest')])
  })

  if (kind === 'world') continue

  test('an app that offers nothing keeps the page inside, and one with a fixed height decides alone', async ({ page, draft, chat }) => {
    const view = await chat(draft, { context: {}, capabilities: {} })
    await expect(view.getByRole('status')).toHaveText('Connected, waiting for the AI')
    await expect(view.getByRole('button', { name: 'Full screen' })).toBeHidden()
    expect(await sent(page)).toContainEqual({ method: 'ui/notifications/size-changed', params: { height: 520 } })
    expect((await draft.run('return 1')).value).toBe(1)

    const fixed = await chat(draft, { context: { containerDimensions: { width: 366, height: 300 } } })
    await expect(fixed.getByRole('status')).toHaveText('Connected, waiting for the AI')
    expect((await sent(page)).map(({ method }) => method)).not.toContain('ui/notifications/size-changed')
  })

  test('only the page that was opened last goes on, also after the phone was away, until the user wants the other one', async ({ context, draft, chat }) => {
    const view = await chat(draft)
    await expect(view.getByRole('status')).toHaveText('Connected, waiting for the AI')
    const newer = await context.newPage()
    // Both reach the server while a run is on its way, and its answer still arrives.
    const running = draft.run('await new Promise((resolve) => setTimeout(resolve, 1500)); return "older"')
    await expect(view.getByRole('status')).toHaveText('The AI is making a change')
    await open(newer, draft)
    expect((await running).value).toBe('older')
    const elsewhere = 'Open on another page now, so this one stands still'
    await expect(view.getByRole('status')).toHaveText(elsewhere)

    // The phone wakes all pages at once, here the older one last.
    for (const page of [newer, view]) await page.evaluate(() => void dispatchEvent(new Event('visibilitychange')))
    const ranHere = (page: Page | Frame) => page.evaluate(() => (window as unknown as { ran?: string }).ran)
    await expect(newer.getByRole('status')).toHaveText('Connected, waiting for the AI')
    await draft.run('window.ran = "first"')
    expect([await ranHere(view), await ranHere(newer)]).toEqual([undefined, 'first'])

    await goOn(view)
    await expect(newer.getByRole('status')).toHaveText(elsewhere)
    await draft.run('window.ran = "second"')
    expect([await ranHere(view), await ranHere(newer)]).toEqual(['second', 'first'])
  })

  test('the address of the trial can be copied where the app opens no links', async ({ draft, chat }) => {
    for (const capabilities of [{}, { openLinks: {}, refuses: true }]) {
      const view = await chat(draft, { capabilities })
      await expect(view.getByRole('status')).toHaveText('Connected, waiting for the AI')
      await draft.run(ROOM)
      await view.getByRole('link', { name: 'Try it in the apartment' }).click()
      await expect(view.locator('#note')).toHaveText(`Copy this into your browser: http://localhost:5999/explore?room=${draft.id}`)
    }
  })

  test('only a draft of this Studio is shown, and one that is gone is named', async ({ draft, chat }) => {
    const { origin } = new URL(draft.link)
    const answer = (link: string) => ({ result: { content: [{ type: 'text', text: JSON.stringify({ draft: draft.id, kind: 'room', link }) }] } })
    for (const [app, text] of [
      [{ result: { isError: true, content: [{ type: 'text', text: 'There is no such draft in this account.' }] } }, 'No draft was opened'],
      [answer(`https://evil.test/room/${'a'.repeat(43)}`), 'No draft was opened'],
      [answer(`${origin}.evil.test/room/${'a'.repeat(43)}`), 'No draft was opened'],
      [answer(`${origin}/room/${'a'.repeat(43)}`), 'This draft is gone'],
      // The bare file, which anybody can put into a frame, runs no code for them.
      [{ served: (html: string) => html.replace(/ data-studio="[^"]*"/, '') }, 'No draft was opened'],
    ] as const) await expect((await chat(draft, app)).getByRole('status')).toHaveText(text)
  })

  test('the room comes back after the phone took the memory of its page', async ({ draft, chat }) => {
    const view = await chat(draft)
    await expect(view.getByRole('status')).toHaveText('Connected, waiting for the AI')
    await draft.run(ROOM)
    const before = (await draft.run('look()')).pictures[0]
    await view.evaluate(async () => {
      const lost = document.querySelector('canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
      lost.loseContext()
      await new Promise((resolve) => setTimeout(resolve, 300))
      lost.restoreContext()
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    expect((await draft.run('look()')).pictures[0].equals(before)).toBe(true)
  })
}
