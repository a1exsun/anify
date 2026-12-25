import { expect } from '@playwright/test'
import { answer, nameField, open, questionOf, signIn, test } from './studio.ts'

test('the skip link moves the focus to the main content', async ({ page }) => {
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

test('deleting a world, removing an editor and making an admin are confirmed first', async ({ page, backend }) => {
  backend.role = 'admin'
  const question = questionOf(page)

  await open(page, '/worlds')
  const remove = page.getByRole('button', { name: 'Delete world Second' })
  await remove.click()
  await expect(question).toContainText('Delete Second?')
  await answer(page, 'Cancel')
  expect(backend.writes).toEqual([])
  await remove.click()
  await answer(page, 'Delete')
  await expect.poll(() => backend.writes).toEqual(['DELETE /api/worlds/Second'])

  await page.goto('/collaborators')
  backend.writes = []
  const member = '/api/worlds/First/members/editor'
  const promote = page.getByRole('button', { name: 'Make admin' })
  await promote.click()
  await expect(question).toContainText('Make editor@example.test an admin?')
  await answer(page, 'Cancel')
  const removeEditor = page.getByRole('main').getByRole('button').last()
  await removeEditor.click()
  await expect(question).toContainText('Remove editor@example.test?')
  await answer(page, 'Cancel')
  expect(backend.writes).toEqual([])
  await promote.click()
  await answer(page, 'Make admin')
  await expect
    .poll(() => backend.writes)
    .toEqual([`POST ${member.replace('/api', '/api/admin')}/promote`])
  await removeEditor.click()
  await answer(page, 'Remove')
  await expect.poll(() => backend.writes).toContain(`DELETE ${member}`)
})

test('every page keeps the menu button and account menu on a phone', async ({ page, backend }) => {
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

test('the menu opens the group of the current section and marks it', async ({ page }) => {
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

test('a failed read is repeated at most once and can be tried again', async ({ page, backend }) => {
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

test('signing in returns to the page that asked for it', async ({ page }) => {
  await page.goto('/content?dimension=metadata:quests')
  await expect(page).toHaveURL(/\/sign-in/)
  await expect(page.getByText('Your session has expired.')).toHaveCount(0)
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Quests' })).toBeVisible()
  await expect(page).toHaveURL(/\/content\?dimension=metadata(:|%3A)quests$/)
})

test('empty lists of worlds and editors say what to do', async ({ page, backend }) => {
  backend.members = []
  await open(page, '/collaborators')
  await expect(page.getByText('No editors yet. Add someone')).toBeVisible()
  backend.worlds = []
  await page.goto('/worlds')
  await expect(page.getByText('No worlds yet. Create one')).toBeVisible()
})

test('an unknown address says so and shows the way back', async ({ page }) => {
  await open(page, '/content?dimension=nope')
  await expect(page.getByText('This section does not exist.')).toBeVisible()
  await page.goto('/settings/account')
  await expect(page.getByText('Page Not Found')).toBeVisible()
  await page.getByRole('button', { name: 'Back to Home' }).click()
  await expect(page).toHaveURL(/\/worlds$/)
})

test('the theme settings open with their description and without a warning', async ({ page }) => {
  const messages: string[] = []
  await open(page, '/content?dimension=metadata:world')
  page.on('console', (message) => messages.push(message.text()))
  await page.getByRole('button', { name: 'Open theme settings' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Theme Settings' })
  ).toHaveAccessibleDescription(/^Adjust the appearance/)
  expect(messages).toEqual([])
})

test('an expired session leads to the sign-in page and back', async ({ page, backend }) => {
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

test('the build publishes the licenses of everything in it', async ({ request }) => {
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

test('a new world is selected at once, wherever it is created', async ({ page }) => {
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
