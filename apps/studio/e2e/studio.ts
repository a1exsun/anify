import { expect, test as base, type Page, type Request } from '@playwright/test'
import { createEmptyWorldSource } from '@anify/module-contract/check'

const email = 'owner@example.test'
const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

/** Answers Firebase and the Studio API. Nothing else leaves the browser. */
class Backend {
  revision = 1
  role: 'admin' | 'member' = 'member'
  repository = true
  worlds = ['First', 'Second']
  worldRole: 'editor' | 'owner' = 'owner'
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
  submitted: unknown[] = []
  acceptSaves = false
  /** Answers every save with this problem instead. */
  saveIssue = ''
  /** The status of every answer to reading the worlds, and how often they were read. */
  worldsStatus = 200
  worldsReads = 0
  saved: unknown
  /** The last change to the name and avatar of the account. */
  profile?: { displayName?: string; photoUrl?: string }

  private world(name: string) {
    return {
      id: name,
      name,
      ownerUid: 'owner',
      role: this.worldRole,
      currentRevision: this.revision,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      isDefault: false,
    }
  }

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
        if (url.pathname.endsWith(':update')) {
          this.profile = request.postDataJSON()
          return reply(this.profile)
        }
        if (url.port !== '9') return route.abort()
        return this.api(request, url.pathname, reply)
      }
    )
  }

  private api(
    request: Request,
    path: string,
    reply: (json: unknown, status?: number) => Promise<void>
  ) {
    const method = request.method()
    const name = path.split('/')[3]
    if (method === 'GET') {
      if (path === '/api/session')
        return reply({
          uid: 'owner',
          role: this.role,
          repository: this.repository,
        })
      if (path === '/api/worlds') {
        this.worldsReads++
        if (this.worldsStatus !== 200)
          return reply({ error: 'Not now' }, this.worldsStatus)
        return reply({
          worlds: this.worlds.map((world) => this.world(world)),
        })
      }
      if (path.endsWith('/members')) return reply({ members: this.members })
      if (path.endsWith('/revisions'))
        return reply({
          revisions: Array.from({ length: this.revision }, (_, index) => ({
            revision: this.revision - index,
            createdAt: '2026-01-01 00:00:00',
          })),
        })
      if (path.includes('/revisions/')) {
        const source = createEmptyWorldSource(name, `As in ${path.split('/')[5]}`)
        return reply({ source })
      }
      if (path.endsWith('/published')) {
        const source = createEmptyWorldSource(name, 'As players see it')
        return reply({ source })
      }
      if (path.endsWith('/source')) {
        const source = createEmptyWorldSource(
          name,
          `${name} r${this.revision}`
        )
        // Saving needs a description in both languages.
        for (const { metadata } of Object.values(source.locales))
          Object.assign(metadata.world as object, { description: 'A world' })
        return reply({
          baseRevision: this.revision,
          source: this.saved ?? source,
        })
      }
      return reply({ error: 'Not found' }, 404)
    }
    this.writes.push(`${method} ${path}`)
    if (path === '/api/worlds') {
      const { name } = request.postDataJSON()
      this.worlds.push(name)
      return reply({ world: this.world(name) }, 201)
    }
    if (path.endsWith('/submit')) {
      this.submitted.push(request.postDataJSON())
      return reply({ pullRequest: 'https://github.test/anify/pull/7' })
    }
    if (method === 'PUT') {
      if (this.saveIssue)
        return reply({ error: 'Not saved', issues: [this.saveIssue] }, 400)
      const { baseRevision, source } = request.postDataJSON()
      const accepted = this.acceptSaves && baseRevision === this.revision
      this.revision++
      if (accepted) {
        this.saved = source
        return reply({ revision: this.revision })
      }
      // Someone else saved first.
      return reply({ error: 'World changed since it was loaded' }, 409)
    }
    return reply({})
  }
}

export const test = base.extend<{ backend: Backend }>({
  backend: [
    async ({ page, baseURL }, provide) => {
      const backend = new Backend()
      await backend.install(page, baseURL!)
      await provide(backend)
    },
    { auto: true },
  ],
})

export async function signIn(page: Page) {
  await page.getByLabel('Email').fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

export async function open(page: Page, path: string) {
  await page.goto('/sign-in')
  await signIn(page)
  await expect(page).toHaveURL(/\/worlds$/)
  await page.goto(path)
}

/** A text that is written in both languages. */
export const textField = (page: Page, label: string, language = '中文') =>
  page
    .getByRole('tabpanel', { name: `${label} ${language}` })
    .getByRole('textbox')
export const nameField = (page: Page) => textField(page, 'Name')
export const questionOf = (page: Page) => page.getByRole('alertdialog')
export const answer = (page: Page, name: string) =>
  questionOf(page).getByRole('button', { name, exact: true }).click()
