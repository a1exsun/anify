import { expect, test as base, type Page } from '@playwright/test'
import { createEmptyWorldSource } from '../worker/content-contract.ts'

const email = 'owner@example.test'
const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

/** Answers Firebase and the Studio API. Nothing else leaves the browser. */
class Backend {
  revision = 1
  role: 'admin' | 'member' = 'member'
  worlds = ['First', 'Second']
  members = [
    {
      userId: 'editor',
      email: 'editor@example.test',
      role: 'editor',
      accountRole: 'member',
      addedAt: '2026-01-01',
    },
  ]
  writes: string[] = []

  async install(page: Page, origin: string) {
    await page.route(
      (url) => url.origin !== origin,
      async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        const reply = (json: unknown, status = 200) =>
          route.fulfill({
            status,
            json,
            headers: {
              'access-control-allow-origin': '*',
              'access-control-allow-headers': '*',
              'access-control-allow-methods': '*',
            },
          })
        if (request.method() === 'OPTIONS') return reply({})
        if (url.pathname.endsWith(':signInWithPassword')) {
          const now = Math.floor(Date.now() / 1000)
          const claims = { sub: 'owner', email, iat: now, exp: now + 3600 }
          return reply({
            localId: 'owner',
            email,
            idToken: `${encode({ alg: 'none' })}.${encode(claims)}.x`,
            refreshToken: 'refresh',
            expiresIn: '3600',
          })
        }
        if (url.pathname.endsWith(':lookup')) {
          const user = { localId: 'owner', email, emailVerified: true }
          return reply({ users: [user] })
        }
        if (url.port !== '9') return route.abort()
        return this.api(request.method(), url.pathname, reply)
      }
    )
  }

  private api(
    method: string,
    path: string,
    reply: (json: unknown, status?: number) => Promise<void>
  ) {
    const name = path.split('/')[3]
    if (method === 'GET') {
      if (path === '/api/session')
        return reply({ uid: 'owner', role: this.role })
      if (path === '/api/worlds')
        return reply({
          worlds: this.worlds.map((world) => ({
            id: world,
            name: world,
            ownerUid: 'owner',
            role: 'owner',
            currentRevision: this.revision,
            publishedRevision: null,
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
            publishedAt: null,
            isDefault: false,
          })),
        })
      if (path.endsWith('/members')) return reply({ members: this.members })
      if (path.endsWith('/source'))
        return reply({
          baseRevision: this.revision,
          publishedRevision: null,
          source: createEmptyWorldSource(name, `${name} r${this.revision}`),
        })
      return reply({ error: 'Not found' }, 404)
    }
    this.writes.push(`${method} ${path}`)
    // Every save arrives after someone else's.
    if (method === 'PUT') {
      this.revision++
      return reply({ error: 'World changed since it was loaded' }, 409)
    }
    return reply({})
  }
}

const test = base.extend<{ backend: Backend }>({
  backend: async ({ page, baseURL }, provide) => {
    const backend = new Backend()
    await backend.install(page, baseURL!)
    await provide(backend)
  },
})

async function open(page: Page, path: string) {
  await page.goto('/sign-in')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/worlds$/)
  await page.goto(path)
}

const nameField = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Name 中文' }).getByRole('textbox')

test('unsaved content edits are only left or refreshed after a question', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Unsaved')

  let asked = 0
  page.once('dialog', (dialog) => {
    asked++
    void dialog.dismiss()
  })
  await page.reload({ timeout: 2_000 }).catch(() => undefined)
  expect(asked).toBe(1)

  const question = page.getByRole('alertdialog')
  for (const link of ['Starter Kit', 'Games']) {
    await page.getByRole('link', { name: link }).click()
    await expect(question).toContainText('Discard unsaved changes?')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(nameField(page)).toHaveValue('Unsaved')
  }
  await page.getByRole('link', { name: 'Games' }).click()
  await question.getByRole('button', { name: 'Discard and leave' }).click()
  await expect(page).toHaveURL(/\/games$/)
})
