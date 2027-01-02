// One draft of a kind in the real Worker, for the tests of both pages.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test as base, type BrowserContext, type Frame, type Page } from '@playwright/test'
import { createTestHarness } from 'wrangler'
import { GALLERY } from '../shared/gallery.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { startGitHub } from '../tests/fixtures/github.ts'
import { listenAsTwoOrigins, WEB_ORIGIN } from '../tests/fixtures/two-origins.ts'
import { buildPage, galleryFile } from './build.ts'

process.env.WRANGLER_SEND_METRICS = 'false'
process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
process.env.VITE_WEB_ORIGIN = WEB_ORIGIN

interface Result {
  value?: unknown
  error?: string
  logs: string[]
  issues: string[]
  pictures: Buffer[]
}

/** One draft in the real Worker. `run` is what an AI calls, and `ask` sends any request to the MCP and gives its result. */
export interface Draft {
  id: string
  link: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ask: (method: string, params?: object) => Promise<any>
  run: (code: string) => Promise<Result>
}

export const draftTest = (kind: 'room' | 'world', ...pages: 'chat'[]) => base.extend<{ draft: Draft }, { studio: string }>({
  studio: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const assets = mkdtempSync(path.join(tmpdir(), 'anify-module-page-'))
      for (const page of [kind, ...pages]) writeFileSync(path.join(assets, `${page}.html`), (await buildPage(page, 'test')).html)
      const github = await startGitHub({ repo: 'somebody/anify', secret: 'webhook-test' })
      for (const { path: picture } of kind === 'world' ? GALLERY : []) {
        const file = path.join(assets, 'gallery', picture)
        mkdirSync(path.dirname(file), { recursive: true })
        writeFileSync(file, galleryFile(picture))
      }
      const server = createTestHarness()
      const { studio } = await listenAsTwoOrigins(server, {
        root: path.dirname(import.meta.dirname),
        workers: [{
          config: {
            name: 'module-page-test',
            main: 'tests/fixtures/isolated-worker.ts',
            compatibility_date: '2026-07-16',
            compatibility_flags: ['nodejs_compat'],
            assets: { directory: assets, binding: 'ASSETS', run_worker_first: ['/mcp', '/room*', '/world', '/world.html', '/world/*'] },
            vars: { ENVIRONMENT: 'test', CORS_ORIGIN: 'http://localhost', FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet, GITHUB_API: github.origin, MODULES_REPO: 'somebody/anify', GITHUB_APP_ID: github.app.id, GITHUB_APP_KEY: github.app.key, GITHUB_WEBHOOK_SECRET: 'webhook-test' },
            d1_databases: [{ binding: 'CONTENT_DB', database_name: 'modules', database_id: 'modules', migrations_dir: 'migrations' }],
            kv_namespaces: [{ binding: 'WORLD_DATA', id: 'modules' }],
            r2_buckets: [{ binding: 'PUBLIC_FILES', bucket_name: 'modules' }],
            ratelimits: [{ name: 'SAVE_LIMIT', namespace_id: '1', simple: { limit: 60, period: 60 as const } }],
            durable_objects: { bindings: [{ name: 'MODULE_DRAFT', class_name: 'ModuleDraft' }] },
            migrations: [{ tag: 'v1', new_sqlite_classes: ['ModuleDraft'] }],
          },
        }],
      })
      await server.getWorker().applyD1Migrations('CONTENT_DB')
      await provide(studio)
      await server.close()
      github.close()
      rmSync(assets, { recursive: true })
    },
    { scope: 'worker', timeout: 60_000 },
  ],
  draft: async ({ studio }, provide, { testId }) => {
    const token = await firebaseToken(testId)
    const ask = async (method: string, params: object = {}) => {
      const response = await fetch(`${studio}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ((await response.json()) as { result: any }).result
    }
    const call = async (name: string, args: object) => (await ask('tools/call', { name, arguments: args })).content as { text: string; data: string }[]
    const [{ text }] = await call('open', { kind, ...(kind === 'room' && { place: { type: 'wild' } }) })
    const { draft, link } = JSON.parse(text)
    await provide({
      id: draft,
      link,
      ask,
      async run(code) {
        const [{ text }, ...pictures] = await call('run', { draft, code })
        expect(text).toMatch(/^\{/)
        return { ...JSON.parse(text), pictures: pictures.map(({ data }) => Buffer.from(data, 'base64')) }
      },
    })
  },
})

export async function open(page: Page, { link }: Draft) {
  await page.goto(link)
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
}


/** Lets a page go on that another one has replaced. */
export async function goOn(page: Page | Frame) {
  await page.getByRole('button', { name: 'Continue here' }).click()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
}

/** Another page with the same draft, which gets the runs until it leaves. */
export async function openNewer(context: BrowserContext, draft: Draft) {
  const page = await context.newPage()
  await page.addInitScript(() => {
    const { WebSocket } = window
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL) {
        super(url)
        Object.assign(window, { socket: this })
      }
    }
  })
  await open(page, draft)
  return async function leave() {
    // Studio has answered the goodbye then.
    await page.evaluate(() => new Promise((resolve) => {
      const { socket } = window as unknown as { socket: WebSocket }
      socket.onclose = resolve
      socket.close()
    }))
    await page.close()
  }
}

type FromFrame = { type: string; id?: string; version?: number; value?: unknown; error?: string; issues: string[]; pictures?: string[]; trial?: boolean; paths?: string[] }

/** A page of another site, by default that of Web, with the draft in a frame as Web shows it. */
export async function frameIn(page: Page, draft: Draft, site = WEB_ORIGIN) {
  // Chromium takes the answer of a test for one from the internet, which may not lead to this machine.
  if (page.context().browser()!.browserType().name() === 'chromium') await page.context().grantPermissions(['local-network-access'])
  await page.route(`${site}/**`, (route) => route.fulfill({
    contentType: 'text/html',
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
    body: `<!doctype html><style>body { margin: 0 }</style><script>
      const heard = []
      addEventListener('message', ({ source, origin, data }) => { if (source === document.querySelector('iframe').contentWindow) heard.push({ origin, ...data }) })
    </script><iframe src="${draft.link}" sandbox="allow-scripts" style="width: 390px; height: 400px; border: 0"></iframe>`,
  }))
  await page.goto(`${site}/create`)
  const heard = () => page.evaluate('heard') as Promise<FromFrame[]>
  let count = 0
  const answer = async (id: string) => {
    let result: FromFrame | undefined
    await expect.poll(async () => (result = (await heard()).find((message) => message.id === id)), { timeout: 30_000 }).toBeTruthy()
    return result!
  }
  return {
    heard,
    async run(code: string): Promise<FromFrame> {
      const id = `run-${(count += 1)}`
      await page.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage(message, '*'), { type: 'anify.draft.run', id, code })
      return answer(id)
    },
    /** Sends what `files`, an expression in the page of Web, makes. */
    async photos(files: string): Promise<FromFrame> {
      const id = `photos-${(count += 1)}`
      await page.evaluate(`(async () => { const files = ${files}; document.querySelector('iframe').contentWindow.postMessage({ type: 'anify.draft.photos', id: '${id}', files }, '*') })()`)
      return answer(id)
    },
  }
}
