// One draft of a kind in the real Worker, for the tests of both pages.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import { createTestHarness } from 'wrangler'
import { GALLERY } from '../shared/gallery.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { listenAsTwoOrigins } from '../tests/fixtures/two-origins.ts'
import { buildPage, galleryFile } from './build.ts'

process.env.WRANGLER_SEND_METRICS = 'false'
process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false'
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
process.env.VITE_WEB_ORIGIN = 'https://web.test'

interface Result {
  value?: unknown
  error?: string
  logs: string[]
  issues: string[]
  pictures: Buffer[]
}

/** One draft in the real Worker. `run` is what an AI calls. */
export interface Draft {
  id: string
  link: string
  run: (code: string) => Promise<Result>
}

export const draftTest = (kind: 'room' | 'world') => base.extend<{ draft: Draft }, { studio: string }>({
  studio: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const assets = mkdtempSync(path.join(tmpdir(), 'anify-module-page-'))
      writeFileSync(path.join(assets, `${kind}.html`), (await buildPage(kind, 'test')).html)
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
            vars: { ENVIRONMENT: 'test', CORS_ORIGIN: 'http://localhost', FIREBASE_PROJECT_ID: PROJECT, HOME_WORLD_ID: 'default-world', TEST_KEYS: keySet },
            d1_databases: [{ binding: 'CONTENT_DB', database_name: 'modules', database_id: 'modules', migrations_dir: 'migrations' }],
            kv_namespaces: [{ binding: 'WORLD_DATA', id: 'modules' }],
            r2_buckets: [{ binding: 'PUBLIC_FILES', bucket_name: 'modules' }],
            durable_objects: { bindings: [{ name: 'MODULE_DRAFT', class_name: 'ModuleDraft' }] },
            migrations: [{ tag: 'v1', new_sqlite_classes: ['ModuleDraft'] }],
          },
        }],
      })
      await server.getWorker().applyD1Migrations('CONTENT_DB')
      await provide(studio)
      await server.close()
      rmSync(assets, { recursive: true })
    },
    { scope: 'worker', timeout: 60_000 },
  ],
  draft: async ({ studio }, provide, { testId }) => {
    const token = await firebaseToken(testId)
    const call = async (name: string, args: object) => {
      const response = await fetch(`${studio}/mcp`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      })
      const { result } = (await response.json()) as { result: { content: { text: string; data: string }[] } }
      return result.content
    }
    const [{ text }] = await call('open', { kind })
    const { draft, link } = JSON.parse(text)
    await provide({
      id: draft,
      link,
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
    // Studio has answered the goodbye then, and sends the next run to the older page.
    await page.evaluate(() => new Promise((resolve) => {
      const { socket } = window as unknown as { socket: WebSocket }
      socket.onclose = resolve
      socket.close()
    }))
    await page.close()
  }
}
