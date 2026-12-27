import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { createEmptyWorldSource, type WorldSource } from '@anify/module-contract/check'
import { playableWorldSource, TIDE_HARBOR } from '../tests/fixtures/playable-worlds.ts'
import { answer, nameField, open, questionOf, test, textField } from './studio.ts'

const updated = 'This world has been updated.'
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
const focusWindow = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))

test('unsaved content edits are only left or refreshed after a question', async ({ page }) => {
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Unsaved')

  let asked = 0
  page.once('dialog', (dialog) => {
    asked++
    void dialog.dismiss()
  })
  await page.evaluate(() => window.location.reload())
  await expect.poll(() => asked).toBe(1)

  const question = questionOf(page)
  for (const link of ['Starter Kit', 'Collaborators']) {
    await page.getByRole('link', { name: link }).click()
    await expect(question).toContainText('Discard unsaved changes?')
    await answer(page, 'Cancel')
    await expect(nameField(page)).toHaveValue('Unsaved')
  }
  await page.getByRole('link', { name: 'Collaborators' }).click()
  await answer(page, 'Discard and leave')
  await expect(page).toHaveURL(/\/collaborators$/)
})

test('a newer revision waits for the writer and replaces the page only without unsaved edits', async ({ page, backend }) => {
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
    await page.getByRole('button', { name: /Revision \d/ }).click()
    await page.getByRole('menuitem', { name: 'Second' }).click()
  }
  await chooseSecond()
  await answer(page, 'Cancel')
  await expect(nameField(page)).toHaveValue('Still mine')
  await chooseSecond()
  await answer(page, 'Discard and switch')
  await expect(nameField(page)).toHaveValue('Second r4')
})

test('the owner submits a finished world to the repository and reads the address of the pull request', async ({ page, backend }) => {
  const submit = page.getByRole('button', { name: 'Submit to repository' })
  await open(page, '/content?dimension=metadata:world')
  await expect(page.getByText('Not ready to submit:')).toBeVisible()
  await expect(submit).toBeDisabled()

  backend.saved = playableWorldSource('First', TIDE_HARBOR)
  await page.reload()
  await submit.click()
  await expect(questionOf(page)).toContainText('under the license CC BY 4.0')
  await answer(page, 'Agree and submit')
  await expect(
    page.getByRole('link', { name: 'https://github.test/anify/pull/7' })
  ).toBeVisible()
  expect(backend.submitted).toEqual([
    { expectedRevision: 1, licence: 'CC-BY-4.0' },
  ])
})

test('without a repository the button names the command and gives the file for it', async ({ page, backend }) => {
  backend.repository = false
  backend.saved = playableWorldSource('First', TIDE_HARBOR)
  await open(page, '/content?dimension=metadata:world')
  await page.getByRole('button', { name: 'Publish with a command' }).click()
  await expect(questionOf(page)).toContainText('publish-module')
  const download = page.waitForEvent('download')
  await answer(page, 'Download world.json')
  const file = await (await download).path()
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(backend.saved)
})

test('the published version comes back as the newest draft', async ({ page, backend }) => {
  backend.acceptSaves = true
  await open(page, '/content?dimension=metadata:world')
  await expect(nameField(page)).toHaveValue('First r1')
  await page.getByRole('button', { name: 'Restore published' }).click()
  await answer(page, '恢复 Restore')
  await expect(nameField(page)).toHaveValue('As players see it')
  await expect(page.getByText('Draft revision 2')).toBeVisible()
})

test('any older revision comes back as the newest draft, once the edits are saved', async ({ page, backend }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  backend.acceptSaves = true
  backend.revision = 3
  await open(page, '/content?dimension=metadata:world')
  await page.getByRole('button', { name: 'Revision history' }).click()
  const revisions = page.getByLabel('Revision to restore')
  await expect(revisions.getByRole('option')).toHaveText([/Select/, /第 2 版 Revision 2/, /第 1 版 Revision 1/])
  await revisions.selectOption('1')
  const restore = page.getByRole('button', { name: 'Restore revision' })
  await nameField(page).fill('Unsaved')
  await expect(restore).toBeDisabled()
  await nameField(page).fill('Saved')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft revision 4')).toBeVisible()
  await restore.click()
  await expect(questionOf(page)).toContainText('Restore revision 1?')
  await answer(page, '恢复 Restore')
  await expect(nameField(page)).toHaveValue('As in 1')
  await expect(page.getByText('Draft revision 5')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('a new quest lists the required fields apart from the suggestions', async ({ page }) => {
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

test('saving keeps the open entry, and the next save builds on it', async ({ page, backend }) => {
  backend.acceptSaves = true
  await open(page, '/content?dimension=metadata:realms')
  await page.getByRole('button', { name: 'Add Realm' }).click()
  for (const field of ['Name', 'Description']) {
    await textField(page, field).fill('zh')
    await page
      .getByRole('tablist', { name: `${field} language` })
      .getByRole('tab', { name: 'EN' })
      .click()
    await textField(page, field, 'English').fill('en')
  }
  const color = page.getByLabel('Color', { exact: true })
  const savedRealm = () =>
    (backend.saved as WorldSource).locales.en.metadata.realms
  await color.fill('#7fb8a4')
  const name = textField(page, 'Name', 'English')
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
    if (revision === 2) {
      expect(savedRealm()).toMatchObject([{ color: '#7fb8a4' }])
      await page.getByRole('button', { name: 'Remove color' }).click()
      await expect(page.getByText('Not set', { exact: true }).last()).toBeVisible()
    } else expect(savedRealm()).not.toMatchObject([{ color: expect.anything() }])
  }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Second' })).toBeVisible()
})

test('the ID, name and description of every kind of entry are saved in their own language', async ({ page, backend }) => {
  test.slow()
  backend.acceptSaves = true
  await open(page, '/worlds')
  for (const [section, name] of [
    ['areas', 'Location'],
    ['realms', 'Realm'],
    ['regions', 'Region'],
    ['characters', 'Character'],
    ['enemies', 'Enemy'],
    ['grimoire', 'Ability'],
    ['items', 'Item'],
    ['equipment', 'Equipment'],
    ['outfits', 'Outfit'],
  ]) {
    await page.goto(`/content?dimension=metadata:${section}`)
    await page.getByRole('button', { name: `Add ${name}` }).click()
    const id = page.getByText('ID', { exact: true }).first().locator('xpath=following::input[1]')
    await id.fill('chosen')
    await id.press('Enter')
    // Locations have no description.
    const fields = section === 'areas' ? ['Name'] : ['Name', 'Description']
    for (const field of fields) {
      await textField(page, field).fill(` ${field} 中 `)
      await page.getByRole('tablist', { name: `${field} language` }).getByRole('tab', { name: 'EN' }).click()
      await textField(page, field, 'English').fill(` ${field} en `)
    }
    const revision = backend.revision
    await page.getByRole('button', { name: 'Save draft' }).click()
    await expect.poll(() => backend.revision, { message: section }).toBe(revision + 1)
    const { locales } = backend.saved as WorldSource
    for (const [locale, text] of [['zh', '中'], ['en', 'en']] as const) {
      const [entry] = (locales[locale].metadata as unknown as Record<string, Record<string, unknown>[]>)[section]
      // Only the description of a region may be left out, and it is tidied.
      const written = (field: string) => (section === 'regions' && field === 'Description' ? `${field} ${text}` : ` ${field} ${text} `)
      expect(entry, `${section} ${locale}`).toMatchObject(
        Object.fromEntries([['id', 'chosen'], ...fields.map((field) => [field.toLowerCase(), written(field)])])
      )
    }
  }
})

test('an expired session leaves unsaved edits until the writer lets them go', async ({ page, backend }) => {
  await page.clock.install()
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Mine')
  backend.worldsStatus = 401
  await page.clock.fastForward(11_000)
  await focusWindow(page)
  const question = questionOf(page)
  await expect(question).toContainText('Discard unsaved changes?')
  await answer(page, 'Cancel')
  await expect(nameField(page)).toHaveValue('Mine')
})

test('a refused save gives its reasons once and keeps the edits', async ({ page, backend }) => {
  backend.saveIssue = 'locales.zh.metadata.world.version must be a string'
  await open(page, '/content?dimension=metadata:world')
  await nameField(page).fill('Mine')
  await page.getByRole('button', { name: 'Save draft' }).click()
  const reason = page.getByText('World Definition › Version (Chinese)')
  await expect(reason).toBeVisible()
  await expect(reason).toHaveCount(1)
  await expect(nameField(page)).toHaveValue('Mine')
})

test('the text of an empty list fits on a phone', async ({ page }) => {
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

test('text typed right after an ID is changed goes into the chosen field', async ({ page }) => {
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
    const text = textField(page, label)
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

test('a list keeps its spaces and separators while it is typed, and is tidied when it is left', async ({ page }) => {
  await open(page, '/worlds')
  const lines = ['one \n\ntwo words\none\n', 'one\ntwo words']
  const prose = ['one, two \n\n三\n', 'one, two\n三']
  const commas = ['one , , two words, ', 'one, two words']
  for (const [section, add, ...lists] of [
    ['metadata:areas', ['Add Location'], ['Shop item IDs (towns only)', lines], ['Connected area IDs', lines], ['Encounter enemy IDs', lines]],
    ['metadata:realms', ['Add Realm'], ['Connected realm IDs', lines], ['Requirements', prose]],
    ['metadata:regions', ['Add Region'], ['Requirements', prose]],
    ['metadata:characters', ['Add Character'], ['Quest IDs', lines], ['Aliases', prose]],
    ['metadata:enemies', ['Add Enemy'], ['Ability IDs', lines]],
    ['metadata:quests', ['Add Quest'], ['Prerequisite quest IDs', lines]],
    ['campaigns', ['Add Campaign', 'Add task'], ['Prerequisite campaign IDs', commas], ['Prerequisite task IDs', commas]],
    ['metadata:world', [], ['Initial adventure party', commas]],
  ] as [string, string[], ...[string, string[]][]][]) {
    await page.goto(`/content?dimension=${section}`)
    for (const name of add) await page.getByRole('button', { name }).click()
    for (const [label, [typed, tidied]] of lists) {
      const list =
        label === 'Requirements'
          ? textField(page, label)
          : page
              .getByText(label, { exact: true })
              .first()
              .locator('xpath=following::*[self::input or self::textarea][1]')
      await list.pressSequentially(typed)
      await expect.soft(list, `${section} ${label}`).toHaveValue(typed)
      await list.blur()
      await expect.soft(list, `${section} ${label}`).toHaveValue(tidied)
    }
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }
})

test('a number can be cleared and typed again, and is corrected when it is left', async ({ page }) => {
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

test('deleting entries is confirmed first, with the places that use them', async ({ page, backend }) => {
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
  const question = questionOf(page)
  await open(page, '/worlds')
  for (const [section, title, usedIn] of [
    ['metadata:items', 'Old Letter', 'Quests › "find" › Rewards › "letter" › ID'],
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
    await answer(page, 'Cancel')
    await page.getByRole('button', { name: /^Back to/ }).click()
    await fromList()
    await check()
    await answer(page, 'Cancel')
    await expect(row).toBeVisible()

    const select = page.getByRole('checkbox', { name: /^Select (?!all)/ })
    const deleteSelected = async () => {
      await select.click()
      await page.getByRole('button', { name: 'Delete 1' }).click()
      await expect(question).toContainText('Delete 1 entry?')
    }
    await deleteSelected()
    await expect(question.getByRole('listitem')).toHaveCount(usedIn ? 1 : 0)
    await answer(page, 'Cancel')
    await expect(row).toBeVisible()

    if (usedIn) await fromList()
    else await fromForm()
    await answer(page, 'Delete')
    await expect(row).toHaveCount(0)
    // The page still answers after the question closed.
    await page.getByRole('button', { name: /^Add/ }).click()
    await page.getByRole('button', { name: /^Back to/ }).click()
    await deleteSelected()
    await answer(page, 'Delete')
    await expect(page.getByText(/^No .* yet\./)).toBeVisible()
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }
})

test('an entry deleted in its form is no longer selected, also when its ID is used again', async ({ page }) => {
  await open(page, '/worlds')
  for (const [section, name] of [
    ['metadata:quests', 'quest'],
    ['campaigns', 'campaign'],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    const select = (id: string) =>
      page.getByRole('checkbox', { name: `Select ${name} ${id}`, exact: true })
    const add = async () => {
      await page.getByRole('button', { name: /^Add/ }).click()
      await page.getByRole('button', { name: /^Back to/ }).click()
    }
    await add()
    await add()
    await select(`new-${name}`).click()
    await select(`new-${name}-2`).click()
    await expect(page.getByRole('button', { name: 'Delete 2' })).toBeVisible()

    await page.getByRole('button', { name: `new-${name}`, exact: true }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await answer(page, 'Delete')
    await expect(page.getByRole('button', { name: 'Delete 1' })).toBeVisible()
    await add()
    await expect(select(`new-${name}`)).not.toBeChecked()
    await expect(page.getByRole('button', { name: 'Delete 1' })).toBeVisible()
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }
})

test('the prologue is written step by step, and switching it off asks first', async ({ page, backend }) => {
  backend.acceptSaves = true
  await open(page, '/content?dimension=metadata:world')
  const prologue = page.getByRole('switch', { name: /prologue/ })
  const question = questionOf(page)
  const fill = async (label: string, zh: string, en = zh) => {
    await textField(page, label).fill(zh)
    await page.getByRole('tablist', { name: `${label} language` }).getByRole('tab', { name: 'EN' }).click()
    await textField(page, label, 'English').fill(en)
  }

  // Nothing is written yet, so nothing can be lost.
  await prologue.click()
  await prologue.click()
  await expect(textField(page, 'Opening narrative')).toHaveCount(0)

  await prologue.click()
  await page.getByLabel('Prologue origin town').fill('pier')
  await page.getByLabel('Prologue adventure area').fill('fog')
  await fill('Description', '灯湾', 'A bay')
  await fill('Opening narrative', '雾', 'Fog')
  for (const index of [1, 2, 3]) await fill(`Opening choice ${index}`, `选项${index}`, `Choice ${index}`)
  await fill('Guide for the game master', '不要说破', 'Keep the secret')
  await page.getByRole('button', { name: 'Add picture' }).click()
  await page.getByLabel('Picture 1', { exact: true }).fill('/worlds/gate.webp')
  await fill('Picture 1 text', '门', 'The gate')
  await page.getByRole('button', { name: 'Add step' }).click()
  await fill('Step 1 story', '一封信', 'A letter')
  await fill('Step 1 hint', '打开背包', 'Open the bag')
  await fill('Step 2 story', '回家', 'Home')

  // Unfinished JSON stays as it was typed, and cannot be saved.
  const effects = '{"gold": 5, "flags": ["read"]}'
  await fill('Step 1 effects', effects, '{"gold": ')
  await expect(page.getByText('EN: This is not a JSON object yet.')).toBeVisible()
  await expect(textField(page, 'Step 1 effects', 'English')).toHaveValue('{"gold": ')
  await expect(page.getByText(/^Cannot save yet: World Definition › Prologue › Steps › #1 › Effects/)).toBeVisible()
  await textField(page, 'Step 1 effects', 'English').fill(effects)
  await expect(page.getByText('not a JSON object')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect.poll(() => (backend.saved as WorldSource | undefined)?.locales.en.metadata.world).toMatchObject({ prologue: {
    originAreaId: 'pier',
    areaId: 'fog',
    opening: { narrative: 'Fog', choices: ['Choice 1', 'Choice 2', 'Choice 3'] },
    guide: 'Keep the secret',
    pictures: [{ image: '/worlds/gate.webp', text: 'The gate' }],
    steps: [
      { story: 'A letter', hint: 'Open the bag', effects: { gold: 5, flags: ['read'] } },
      { story: 'Home', effects: { end: true } },
    ],
  } })

  await prologue.click()
  await expect(question).toContainText('Delete the prologue?')
  await answer(page, 'Cancel')
  await expect(textField(page, 'Opening narrative', 'English')).toHaveValue('Fog')
  await prologue.click()
  await answer(page, 'Delete and switch off')
  await expect(prologue).not.toBeChecked()
  await expect(textField(page, 'Opening narrative', 'English')).toHaveCount(0)
})

test('a picture is shown from the website, and a short path gets a hint while it is typed', async ({ page }) => {
  // The website hands on the header of Engine for a file under /r2/. Nothing else may be asked for.
  const files: Record<string, { contentType: string; body: Buffer | string }> = {
    '/r2/worlds/letter.png': { contentType: 'image/png', body: PIXEL },
    '/worlds/cover.png': { contentType: 'image/png', body: PIXEL },
    '/r2/lyra/body.png': { contentType: 'image/png', body: PIXEL },
    '/r2/lyra/rig.json': {
      contentType: 'application/json',
      body: '{"schema":2,"canvasWidth":10,"canvasHeight":20,"parts":[{"src":"body.png"}]}',
    },
  }
  await page.route('https://web.test/**', (route) => {
    const { pathname } = new URL(route.request().url())
    const file = files[pathname]
    return file
      ? route.fulfill({ ...file, headers: pathname.startsWith('/r2/') ? { 'access-control-allow-origin': '*' } : {} })
      : route.fulfill({ status: 404 })
  })
  await open(page, '/worlds')
  for (const [section, add, label, alt] of [
    ['metadata:areas', 'Location', 'Background', 'Area background preview'],
    ['metadata:characters', 'Character', 'Portrait', 'Character portrait preview'],
    ['metadata:characters', 'Character', 'Battle front', 'Battle front preview'],
    ['metadata:characters', 'Character', 'Battle back', 'Battle back preview'],
    ['metadata:enemies', 'Enemy', 'Portrait', 'Enemy portrait preview'],
    ['metadata:items', 'Item', 'Icon', 'Item icon preview'],
    ['metadata:equipment', 'Equipment', 'Icon', 'Equipment icon preview'],
    ['metadata:grimoire', 'Ability', 'Icon', 'Ability icon preview'],
    ['metadata:realms', 'Realm', 'Icon', 'Realm icon preview'],
    ['metadata:outfits', 'Outfit', 'Thumbnail', 'Thumbnail preview'],
    ['metadata:outfits', 'Outfit', 'Portrait', 'Portrait preview'],
    ['metadata:world', '', 'Cover image', 'World cover preview'],
  ]) {
    await page.goto(`/content?dimension=${section}`)
    if (add) await page.getByRole('button', { name: `Add ${add}` }).click()
    const input = page.getByLabel(label, { exact: true })
    const picture = page.getByRole('img', { name: alt })
    const hint = page.getByText('请填写以单个 / 开头的路径')
    await input.pressSequentially('worlds/letter.png')
    await expect(hint, section).toBeVisible()
    await expect(hint).toContainText('Enter a path that starts with a single /')
    await expect(input).toBeFocused()
    await expect(picture).toHaveCount(0)
    for (const path of ['/r2/worlds/letter.png', '/worlds/cover.png']) {
      await input.fill(path)
      await expect(hint).toHaveCount(0)
      await expect(picture).toHaveAttribute('src', `https://web.test${path}`)
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth), { message: section })
        .toBe(1)
    }
    await input.fill('/gone.png')
    await expect(page.getByText('这个地址没有图片。This address gives no picture.'), section).toBeVisible()
    await expect(picture).toHaveCount(0)
    // Nothing was saved, so the browser asks before the next section opens.
    page.once('dialog', (dialog) => void dialog.accept())
  }

  await page.goto('/content?dimension=metadata:outfits')
  await page.getByRole('button', { name: 'Add Outfit' }).click()
  const rig = page.getByLabel('Live2D rig (.json)')
  await rig.fill('lyra/rig.json')
  await expect(page.getByText('请填写以单个 / 开头的路径')).toBeVisible()
  await rig.fill('/r2/lyra/rig.json')
  await page.getByRole('button', { name: 'Check rig' }).click()
  await expect(page.getByText('Schema 2 · 10 × 20 · 1 parts')).toBeVisible()
})

test('a disabled save button says why next to it', async ({ page }) => {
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
  await textField(page, 'Name', 'English').fill('Fog Harbor')
  await expect(reason).toHaveCount(0)
  await expect(save).toBeEnabled()
  await page.getByRole('tab', { name: '中文' }).click()
  expect(await top()).toBe(before)
})
