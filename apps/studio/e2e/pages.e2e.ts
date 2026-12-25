import { expect, test as base, type Page, type Request } from '@playwright/test'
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
  acceptSaves = false
  /** Answers every save with this problem instead. */
  saveIssue = ''
  /** The status of every answer to reading the worlds, and how often they were read. */
  worldsStatus = 200
  worldsReads = 0
  saved: unknown

  private world(name: string) {
    return {
      id: name,
      name,
      ownerUid: 'owner',
      role: 'owner',
      currentRevision: this.revision,
      publishedRevision: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      publishedAt: null,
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
        return reply({ uid: 'owner', role: this.role })
      if (path === '/api/worlds') {
        this.worldsReads++
        if (this.worldsStatus !== 200)
          return reply({ error: 'Not now' }, this.worldsStatus)
        return reply({
          worlds: this.worlds.map((world) => this.world(world)),
        })
      }
      if (path.endsWith('/members')) return reply({ members: this.members })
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
          publishedRevision: null,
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

const test = base.extend<{ backend: Backend }>({
  backend: async ({ page, baseURL }, provide) => {
    const backend = new Backend()
    await backend.install(page, baseURL!)
    await provide(backend)
  },
})

async function signIn(page: Page) {
  await page.getByLabel('Email').fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

async function open(page: Page, path: string) {
  await page.goto('/sign-in')
  await signIn(page)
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

test('the skip link moves the focus to the main content', async ({
  page,
  backend: _,
}) => {
  await open(page, '/worlds')
  const link = page.getByRole('link', { name: 'Skip to Main' })
  await expect(link).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()

  // Not a way to leave the page, so unsaved edits raise no question.
  await page.goto('/content?dimension=metadata:world')
  await nameField(page).fill('Unsaved')
  await link.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

const updated = 'This world has been updated.'
const focusWindow = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))

test('a newer revision waits for the writer and replaces the page only without unsaved edits', async ({
  page,
  backend,
}) => {
  await page.clock.install()
  await open(page, '/content?dimension=metadata:world')
  await expect(nameField(page)).toHaveValue('First r1')

  backend.revision = 2
  await page.clock.fastForward(11_000)
  await focusWindow(page)
  await expect(nameField(page)).toHaveValue('First r2')

  await nameField(page).fill('Mine')
  backend.revision = 3
  await page.clock.fastForward(11_000)
  await focusWindow(page)
  await expect(page.getByText(updated)).toBeVisible()
  await expect(nameField(page)).toHaveValue('Mine')
  await page.getByRole('button', { name: 'Load latest version' }).click()
  await expect(nameField(page)).toHaveValue('First r3')
  await expect(page.getByText(updated)).toHaveCount(0)

  // Someone else saves first, and the save is refused.
  await nameField(page).fill('Mine again')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText(updated)).toBeVisible()
  await expect(page.getByText('since it was loaded')).toHaveCount(0)
  await expect(nameField(page)).toHaveValue('Mine again')
  await page.getByRole('button', { name: 'Load latest version' }).click()
  await expect(nameField(page)).toHaveValue('First r4')

  // Another world is another page to leave for.
  await nameField(page).fill('Still mine')
  const chooseSecond = async () => {
    await page.getByRole('button', { name: /Revision/ }).click()
    await page.getByRole('menuitem', { name: 'Second' }).click()
  }
  const question = page.getByRole('alertdialog')
  await chooseSecond()
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(nameField(page)).toHaveValue('Still mine')
  await chooseSecond()
  await question.getByRole('button', { name: 'Discard and switch' }).click()
  await expect(nameField(page)).toHaveValue('Second r4')
})

test('deleting a world, removing an editor and making an admin are confirmed first', async ({
  page,
  backend,
}) => {
  backend.role = 'admin'
  const question = page.getByRole('alertdialog')
  const answer = (name: string) =>
    question.getByRole('button', { name, exact: true }).click()

  await open(page, '/worlds')
  const remove = page.getByRole('button', { name: 'Delete world Second' })
  await remove.click()
  await expect(question).toContainText('Delete Second?')
  await answer('Cancel')
  expect(backend.writes).toEqual([])
  await remove.click()
  await answer('Delete')
  await expect.poll(() => backend.writes).toEqual(['DELETE /api/worlds/Second'])

  await page.goto('/collaborators')
  backend.writes = []
  const member = '/api/worlds/First/members/editor'
  const promote = page.getByRole('button', { name: 'Make admin' })
  await promote.click()
  await expect(question).toContainText('Make editor@example.test an admin?')
  await answer('Cancel')
  const removeEditor = page.getByRole('main').getByRole('button').last()
  await removeEditor.click()
  await expect(question).toContainText('Remove editor@example.test?')
  await answer('Cancel')
  expect(backend.writes).toEqual([])
  await promote.click()
  await answer('Make admin')
  await expect
    .poll(() => backend.writes)
    .toEqual([`POST ${member.replace('/api', '/api/admin')}/promote`])
  await removeEditor.click()
  await answer('Remove')
  await expect.poll(() => backend.writes).toContain(`DELETE ${member}`)
})

test('every page keeps the menu button and account menu on a phone', async ({
  page,
  backend,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  backend.role = 'admin'
  backend.worlds = []
  await open(page, '/prompts')
  for (const [path, title] of [
    ['/prompts', 'Prompts'],
    ['/player-saves', 'Test player saves'],
    ['/content?dimension=metadata:world', 'World Content'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    const header = page.getByRole('banner')
    await expect(
      header.getByRole('button', { name: 'Toggle theme' })
    ).toBeVisible()
    await header.getByRole('button', { name: 'Toggle Sidebar' }).click()
    await expect(page.getByRole('link', { name: 'Worlds' })).toBeVisible()
  }
})

test('the menu opens the group of the current section and marks it', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:items')
  await expect(page.getByRole('link', { name: 'Items' })).toHaveAttribute(
    'data-active',
    'true'
  )
  await expect(page.getByRole('link', { name: 'Equipment' })).toHaveAttribute(
    'data-active',
    'false'
  )
})

test('a new quest lists the required fields apart from the suggestions', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:quests')
  await page.getByRole('button', { name: 'Add Quest' }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'before saving' })
  ).toContainText('Enter the English name.')
  const suggestions = page
    .getByRole('status')
    .filter({ hasText: 'not needed to save' })
  await expect(suggestions).toContainText('This quest has no objectives yet.')
  await expect(suggestions).not.toContainText('Enter the')
})

test('saving keeps the open entry, and the next save builds on it', async ({
  page,
  backend,
}) => {
  backend.acceptSaves = true
  await open(page, '/content?dimension=metadata:realms')
  await page.getByRole('button', { name: 'Add Realm' }).click()
  for (const field of ['Name', 'Description']) {
    await page
      .getByRole('tabpanel', { name: `${field} 中文` })
      .getByRole('textbox')
      .fill('zh')
    await page
      .getByRole('tablist', { name: `${field} language` })
      .getByRole('tab', { name: 'EN' })
      .click()
    await page
      .getByRole('tabpanel', { name: `${field} English` })
      .getByRole('textbox')
      .fill('en')
  }
  const name = page
    .getByRole('tabpanel', { name: 'Name English' })
    .getByRole('textbox')
  const save = page.getByRole('button', { name: 'Save draft' })
  for (const [text, revision] of [
    ['First', 2],
    ['Second', 3],
  ] as const) {
    await name.fill(text)
    await save.click()
    await expect.poll(() => backend.revision).toBe(revision)
    await expect(page.getByText('Draft saved', { exact: true })).not.toHaveCount(
      0
    )
    await expect(save).toBeDisabled()
    await expect(name).toHaveValue(text)
    await expect(name).toBeEnabled()
  }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Second' })).toBeVisible()
})

test('a failed read is repeated at most once and can be tried again', async ({
  page,
  backend,
}) => {
  await open(page, '/games')
  for (const [status, reads] of [
    [500, 2],
    [403, 1],
  ]) {
    backend.worldsStatus = status
    await page.goto('/worlds', { waitUntil: 'commit' })
    // Every page reads the worlds, so the previous one may still have asked until now.
    backend.worldsReads = 0
    await expect(page.getByRole('alert')).toContainText('Not now')
    expect(backend.worldsReads).toBe(reads)
  }
  backend.worldsStatus = 200
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('First').last()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('signing in returns to the page that asked for it', async ({
  page,
  backend: _,
}) => {
  await page.goto('/content?dimension=metadata:quests')
  await expect(page).toHaveURL(/\/sign-in/)
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Quests' })).toBeVisible()
  await expect(page).toHaveURL(/\/content\?dimension=metadata(:|%3A)quests$/)
})

test('empty lists of worlds and editors say what to do', async ({
  page,
  backend,
}) => {
  backend.members = []
  await open(page, '/collaborators')
  await expect(page.getByText('No editors yet. Add someone')).toBeVisible()
  backend.worlds = []
  await page.goto('/worlds')
  await expect(page.getByText('No worlds yet. Create one')).toBeVisible()
})

test('an unknown address below settings shows the way back', async ({
  page,
  backend: _,
}) => {
  await open(page, '/settings/account')
  await expect(page.getByText('Page Not Found')).toBeVisible()
  await page.getByRole('button', { name: 'Back to Home' }).click()
  await expect(page).toHaveURL(/\/worlds$/)
})

test('deleting the selected entries is confirmed first', async ({
  page,
  backend: _,
}) => {
  const question = page.getByRole('alertdialog')
  await open(page, '/worlds')
  for (const [section, add, back, row] of [
    ['metadata:items', 'Add Item', 'Back to items', 'new-item'],
    ['metadata:quests', 'Add Quest', 'Back to quests', 'quest new-quest'],
    ['campaigns', 'Add Campaign', 'Back to campaigns', 'campaign new-campaign'],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    await page.getByRole('button', { name: add }).click()
    await page.getByRole('button', { name: back }).click()
    const select = page.getByRole('checkbox', { name: `Select ${row}` })
    await select.click()
    const remove = page.getByRole('button', { name: 'Delete 1' })
    await remove.click()
    await expect(question).toContainText('Delete 1 entry?')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(select).toBeVisible()
    await remove.click()
    await question.getByRole('button', { name: 'Delete' }).click()
    await expect(select).toHaveCount(0)
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }
})

test('an unknown content section says so', async ({ page, backend: _ }) => {
  await open(page, '/content?dimension=nope')
  await expect(page.getByText('This section does not exist.')).toBeVisible()
})

test('the theme settings open with their description and without a warning', async ({
  page,
  backend: _,
}) => {
  const messages: string[] = []
  await open(page, '/content?dimension=metadata:world')
  page.on('console', (message) => messages.push(message.text()))
  await page.getByRole('button', { name: 'Open theme settings' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Theme Settings' })
  ).toHaveAccessibleDescription(/^Adjust the appearance/)
  expect(messages).toEqual([])
})

test('an expired session leads to the sign-in page and back', async ({
  page,
  backend,
}) => {
  const address = /\/content\?dimension=metadata(:|%3A)world$/
  await open(page, '/worlds')
  backend.worldsStatus = 401
  await page.goto('/content?dimension=metadata:world')
  await expect(page).toHaveURL(/\/sign-in\?redirect=/)
  await expect(page.getByText('Your session has expired.')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  backend.worldsStatus = 200
  await signIn(page)
  await expect(page).toHaveURL(address)
  await expect(nameField(page)).toHaveValue('First r1')
})

test('an expired session leaves unsaved edits until the writer lets them go', async ({
  page,
  backend,
}) => {
  await page.clock.install()
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Mine')
  backend.worldsStatus = 401
  await page.clock.fastForward(11_000)
  await focusWindow(page)
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('Discard unsaved changes?')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(nameField(page)).toHaveValue('Mine')
})

test('a first visit without an account mentions no expired session', async ({
  page,
  backend: _,
}) => {
  await page.goto('/worlds')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByText('Your session has expired.')).toHaveCount(0)
})

test('a refused save gives its reasons once and keeps the edits', async ({
  page,
  backend,
}) => {
  backend.saveIssue = 'locales.zh.metadata.world.version must be a string'
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Mine')
  await page.getByRole('button', { name: 'Save draft' }).click()
  const reason = page.getByText('World Definition › Version (Chinese)')
  await expect(reason).toBeVisible()
  await expect(reason).toHaveCount(1)
  await expect(nameField(page)).toHaveValue('Mine')
})

test('the text of an empty list fits on a phone', async ({
  page,
  backend: _,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/worlds')
  for (const [section, text] of [
    ['metadata:equipment', 'No equipment yet.'],
    ['metadata:quests', 'No quests yet.'],
    ['campaigns', 'No campaigns yet.'],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    await expect(page.getByText(text)).toBeInViewport({ ratio: 1 })
  }
})

test('the build publishes the licenses of everything in it', async ({
  request,
}) => {
  const text = await (await request.get('/licenses.txt')).text()
  for (const notice of [
    '## react - ',
    '## @firebase/app - ',
    'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
    'Copyright (c) 2023 shadcn',
    'Copyright (c) Tailwind Labs',
  ]) {
    expect(text).toContain(notice)
  }
})

test('text typed right after an ID is changed goes into the chosen field', async ({
  page,
  backend: _,
}) => {
  const input = (label: string) =>
    page
      .getByText(label, { exact: true })
      .first()
      .locator('xpath=following::input[1]')
  /** Uses the mouse and the keyboard, because only they lose what is typed without focus. */
  const rename = async (label: string) => {
    await input(label).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('renamed')
  }
  await open(page, '/worlds')
  for (const [section, name, label] of [
    ['metadata:areas', 'Location', 'Name'],
    ['metadata:realms', 'Realm', 'Name'],
    ['metadata:regions', 'Region', 'Name'],
    ['metadata:characters', 'Character', 'Name'],
    ['metadata:enemies', 'Enemy', 'Name'],
    ['metadata:grimoire', 'Ability', 'Name'],
    ['metadata:items', 'Item', 'Name'],
    ['metadata:equipment', 'Equipment', 'Name'],
    ['metadata:outfits', 'Outfit', 'Name'],
    ['metadata:quests', 'Quest', 'Name'],
    ['campaigns', 'Campaign', 'Title'],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    await page.getByRole('button', { name: `Add ${name}` }).click()
    const text = page
      .getByRole('tabpanel', { name: `${label} 中文` })
      .getByRole('textbox')
    await rename('ID')
    await text.click()
    await page.keyboard.type('typed')
    await expect(text, section).toHaveValue('typed')
    await expect(input('ID'), section).toHaveValue('renamed')

    // A refused ID gives its reason and comes back.
    await input('ID').fill('')
    await input('ID').press('Enter')
    await expect(input('ID'), section).toHaveValue('renamed')
    // Escape gives the typed ID up.
    await input('ID').fill('other')
    await input('ID').press('Escape')
    await expect(input('ID'), section).toHaveValue('renamed')
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }

  // The parts of an entry have IDs too.
  await page.getByRole('button', { name: 'Add task' }).click()
  await rename('Task ID')
  await input('Completion flag key').click()
  await page.keyboard.type('typed')
  await expect(input('Completion flag key')).toHaveValue('typed')
  await page.getByRole('button', { name: 'Add character' }).click()
  await rename('Character ID')
  await expect(input('Character ID')).toHaveValue('renamed')

  await page.goto('/content?dimension=metadata:quests')
  await page.getByRole('button', { name: 'Add Quest' }).click()
  for (let added = 0; added < 2; added++)
    await page.getByRole('button', { name: 'Add objective' }).click()
  await rename('Objective ID')
  await input('Target ID').click()
  await page.keyboard.type('typed')
  await expect(input('Target ID')).toHaveValue('typed')
  // The next objective moves up with its own ID.
  await page.getByRole('button', { name: 'Delete objective renamed' }).click()
  await expect(input('Objective ID')).not.toHaveValue('renamed')
})

test('a number can be cleared and typed again, and is corrected when it is left', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:enemies')
  await page.getByRole('button', { name: 'Add Enemy' }).click()
  const health = page
    .getByText('Health', { exact: true })
    .locator('xpath=following::input[1]')
  await expect(health).toHaveValue('100')
  await health.click()
  await page.keyboard.press('End')
  for (let digit = 0; digit < 3; digit++)
    await page.keyboard.press('Backspace')
  await expect(health).toHaveValue('')
  await page.keyboard.type('30')
  await expect(health).toHaveValue('30')
  await health.blur()
  await expect(health).toHaveValue('30')

  for (const text of ['', '-5']) {
    await health.fill(text)
    await expect(health).toHaveValue(text)
    await health.blur()
    await expect(health).toHaveValue('1')
  }
})

test('deleting one entry is confirmed by name with the places that use it', async ({
  page,
  backend,
}) => {
  const source = createEmptyWorldSource('First', 'First')
  for (const locale of Object.values(source.locales)) {
    locale.metadata.items = [{ id: 'letter', name: 'Old Letter' }]
    locale.metadata.quests = [
      {
        id: 'find',
        name: 'Find It',
        description: 'x',
        objectives: [],
        rewards: [{ type: 'item', id: 'letter', amount: 1 }],
        prerequisites: [],
      },
    ]
    locale.campaigns = [
      {
        id: 'story',
        title: 'Story',
        summary: 'x',
        worldview: 'x',
        presetStory: 'x',
        presetCharacters: [],
        tasks: [],
      },
    ]
  }
  backend.saved = source
  const question = page.getByRole('alertdialog')
  const answer = (name: string) =>
    question.getByRole('button', { name, exact: true }).click()
  await open(page, '/worlds')
  for (const [section, title, usedIn] of [
    ['metadata:items', 'Old Letter', 'Quests › "find" › Rewards › #1 › ID'],
    ['metadata:quests', 'Find It', ''],
    ['campaigns', 'Story', ''],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    const row = page.getByRole('button', { name: title, exact: true })
    const fromForm = async () => {
      await row.click()
      await page.getByRole('button', { name: 'Delete', exact: true }).click()
    }
    const fromList = async () => {
      await page.getByRole('button', { name: /^(Quest a|A)ctions for/ }).click()
      await page.getByRole('menuitem', { name: /^Delete/ }).click()
    }
    const check = async () => {
      await expect(question).toContainText(`Delete "${title}"?`)
      await expect(question.getByRole('listitem')).toHaveText(
        usedIn ? [usedIn] : []
      )
    }
    await fromForm()
    await check()
    await answer('Cancel')
    await page.getByRole('button', { name: /^Back to/ }).click()
    await fromList()
    await check()
    await answer('Cancel')
    await expect(row).toBeVisible()

    await page.getByRole('checkbox', { name: /^Select (?!all)/ }).click()
    await page.getByRole('button', { name: 'Delete 1' }).click()
    await expect(question.getByRole('listitem')).toHaveCount(usedIn ? 1 : 0)
    await answer('Cancel')

    if (usedIn) await fromList()
    else await fromForm()
    await answer('Delete')
    await expect(row).toHaveCount(0)
    // The page still answers after the question closed.
    await page.getByRole('button', { name: /^Add/ }).click()
    await expect(page.getByRole('button', { name: /^Back to/ })).toBeVisible()
    page.once('dialog', (dialog) => void dialog.accept())
  }
})

test('a new world is selected at once, wherever it is created', async ({
  page,
  backend: _,
}) => {
  await open(page, '/worlds')
  const current = page.getByRole('button', { name: /Revision/ })
  await expect(current).toContainText('First')
  for (const [name, create] of [
    [
      'Third',
      () => page.getByRole('button', { name: 'Create world' }).click(),
    ],
    [
      'Fourth',
      async () => {
        await current.click()
        await page.getByRole('menuitem', { name: 'Create new world' }).click()
      },
    ],
  ] as const) {
    await create()
    await page.getByRole('textbox', { name: 'Name' }).fill(name)
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(current).toContainText(name)
  }
  await page.reload()
  await expect(current).toContainText('Fourth')
})

test('switching Campaign 0 off asks before its written opening is lost', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:world')
  const campaignZero = page.getByRole('switch', { name: /Campaign 0/ })
  const opening = page
    .getByRole('tabpanel', { name: 'Opening narrative 中文' })
    .getByRole('textbox')
  const question = page.getByRole('alertdialog')

  // Nothing is written yet, so nothing can be lost.
  await campaignZero.click()
  await campaignZero.click()
  await expect(opening).toHaveCount(0)

  await campaignZero.click()
  await opening.fill('雾')
  await campaignZero.click()
  await expect(question).toContainText('Delete the opening of Campaign 0?')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(opening).toHaveValue('雾')
  await campaignZero.click()
  await question.getByRole('button', { name: 'Delete and switch off' }).click()
  await expect(campaignZero).not.toBeChecked()
  await expect(opening).toHaveCount(0)
})

test('a disabled save button says why next to it', async ({
  page,
  backend: _,
}) => {
  await open(page, '/content?dimension=metadata:areas')
  const save = page.getByRole('button', { name: 'Save draft' })
  await expect(save).toBeDisabled()
  await expect(page.getByText('No unsaved changes.')).toBeVisible()

  await page.getByRole('button', { name: 'Add Location' }).click()
  const reason = page.getByText('Cannot save yet: Locations › "new-area" › Name')
  await expect(reason).toBeVisible()
  await expect(save).toBeDisabled()
  const top = async () => (await nameField(page).boundingBox())!.y
  const before = await top()
  await nameField(page).fill('雾港 with a long name for the title')
  await expect(reason).toBeVisible()
  expect(await top()).toBe(before)
  await page.getByRole('tab', { name: 'EN' }).click()
  await page
    .getByRole('tabpanel', { name: 'Name English' })
    .getByRole('textbox')
    .fill('Fog Harbor')
  await expect(reason).toHaveCount(0)
  await expect(save).toBeEnabled()
  await page.getByRole('tab', { name: '中文' }).click()
  expect(await top()).toBe(before)
})
