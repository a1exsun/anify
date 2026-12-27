import { existsSync, readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { publicationIssues } from '@anify/module-contract/publish-world'
import { sampleWorld } from '../../../packages/module-contract/tests/sample.ts'
import { draftTest, goOn, open, openNewer, type Draft } from './harness.ts'

const test = draftTest('world')

const COPY = `
Object.assign(world, ${JSON.stringify(sampleWorld())})
world.worldId = 'tide-town'
for (const [language, name] of [['zh', '潮镇'], ['en', 'Tide Town']]) {
  const { metadata } = world.locales[language]
  Object.assign(metadata.world, { id: 'tide-town', name })
  metadata.realms[0].id = 'tide-town'
  for (const place of [...metadata.areas, ...metadata.regions]) if (place.realmId) place.realmId = 'tide-town'
}
`
const get = async ({ link }: Draft, path: string) => fetch(`${link}/${path}`)
const cover = (path: string) => `for (const { metadata } of Object.values(world.locales)) metadata.world.coverImage = ${path}`

test('a world grows from nothing, shows what is missing and can be tried out when nothing is', async ({ page, draft }) => {
  await open(page, draft)
  const trial = page.getByRole('link', { name: 'Try it' })
  const empty = await draft.run('return [world.worldId, Object.keys(format.properties), gallery.length, typeof THREE.Mesh, example?.worldId ?? null]')
  const example = existsSync(new URL('../../../worlds/lantern-bay/world.json', import.meta.url)) ? 'lantern-bay' : null
  expect(empty.value).toEqual(['my-world', ['metadata', 'campaigns', 'documents'], 9, 'function', example])
  expect(empty.issues.join()).toContain('name: must not be empty')
  await expect(trial).toBeHidden()
  await expect(page.getByText('2 to fix before you can try it')).toBeVisible()
  expect((await get(draft, 'trial')).status).toBe(404)

  const copied = await draft.run(COPY)
  expect(copied).toMatchObject({ issues: [], logs: [] })
  expect(copied.error).toBeUndefined()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tide Town')
  await expect(page.getByRole('heading', { name: 'Map' })).toBeVisible()
  await expect(trial).toHaveAttribute('href', `http://localhost:5999/explore?world=${draft.id}`)
  // The pictures of the website come through the draft.
  await expect.poll(() => page.locator('#cover').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1456)

  const first = await (await get(draft, 'trial')).json()
  expect(first).toEqual({
    worldId: expect.stringMatching(/^draft-.{32}-2$/), name: { zh: '潮镇', en: 'Tide Town' },
    description: { zh: expect.any(String), en: expect.any(String) }, coverImage: '/background.webp',
  })
  expect(await (await get(draft, 'trial')).json()).toEqual(first)

  const wrong = await draft.run(`world.locales.zh.metadata.areas[0].connectedAreas = ['nowhere']; ${cover("'/worlds/invented.webp'")}`)
  expect(wrong.issues.join()).toMatch(/nowhere|both languages/)
  expect(wrong.issues.join()).toContain('/worlds/invented.webp, which is not in the gallery')
  await expect(trial).toBeHidden()
  expect((await get(draft, 'trial')).status).toBe(404)

  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run('return world.locales.zh.metadata.areas[0].connectedAreas')).value).toEqual(['nowhere'])
})

test('an older page takes over what a newer one changed, also before it adds a photo', async ({ page, context, draft }) => {
  await open(page, draft)
  await draft.run(COPY)
  const leave = await openNewer(context, draft)
  await draft.run(`world.locales.en.metadata.world.name = 'Newer Town'`)
  // Nothing told the older page about it.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tide Town')
  await page.getByRole('button', { name: 'Add photos' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'I have the right, choose' }).click()
  await (await chooser).setFiles({ name: 'photo.webp', mimeType: 'image/webp', buffer: readFileSync(new URL('../../web/public/background.webp', import.meta.url)) })
  await expect(page.getByRole('button', { name: 'Added 1, tell the AI where to use them' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Newer Town')

  // Now the newer one is behind, and then the older one again.
  expect((await draft.run(`world.locales.en.metadata.world.name += '!'; await look('pictures/photo-1.jpg')`)).error).toBeUndefined()
  await leave()
  await goOn(page)
  expect((await draft.run('return world.locales.en.metadata.world.name')).value).toBe('Newer Town!')
  expect(Object.keys((await (await get(draft, 'draft')).json()).pictures)).toEqual(['pictures/photo-1.jpg'])
})

test('pictures from a canvas, an SVG and three.js are seen, saved and published', async ({ page, draft }) => {
  await open(page, draft)
  const drawn = await draft.run(`${COPY}
    const canvas = document.createElement('canvas')
    canvas.width = 3000; canvas.height = 1500
    const context = canvas.getContext('2d')
    for (let at = 0; at < 40000; at += 1) {
      context.fillStyle = 'hsl(' + at * 7 % 360 + ' 80% 50%)'
      context.fillRect(at * 37 % 3000, at * 91 % 1500, 40, 40)
    }
    const renderer = new THREE.WebGLRenderer()
    renderer.setSize(300, 200)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#f00')
    renderer.render(scene, new THREE.PerspectiveCamera())
    const paths = await Promise.all([
      picture('noise', canvas),
      picture('sun', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="20" height="10" fill="#00f"/></svg>'),
      picture('cube', renderer.domElement),
    ])
    renderer.dispose()
    ${cover('paths[0]')}
    for (const { metadata } of Object.values(world.locales)) metadata.characters[0].portrait = paths[1]
    await look(...paths, '/background.webp')
    return paths`)
  expect(drawn.error).toBeUndefined()
  expect(drawn.value).toEqual(['pictures/noise.jpg', 'pictures/sun.jpg', 'pictures/cube.jpg'])
  expect(drawn.issues).toEqual(['pictures/cube.jpg: is not used in world.json; use it or remove it'])
  const colours = await page.evaluate((files) => Promise.all(files.map(async (data) => {
    const image = new Image()
    image.src = `data:image/jpeg;base64,${data}`
    await image.decode()
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
    context.drawImage(image, 0, 0, 1, 1)
    return [image.width / image.height, ...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  })), drawn.pictures.slice(1, 3).map((picture) => picture.toString('base64')))
  const near = (seen: number[], wanted: number[]) => seen.forEach((value, at) => expect(Math.abs(value - wanted[at])).toBeLessThan(12))
  near(colours[0], [2, 0, 0, 255])
  near(colours[1], [1.5, 255, 0, 0])
  expect(drawn.pictures).toHaveLength(4)

  expect((await draft.run(`await picture('cube', null)`)).issues).toEqual([])
  const { world, pictures } = await (await get(draft, 'draft')).json()
  expect(Object.keys(pictures).sort()).toEqual(['pictures/noise.jpg', 'pictures/sun.jpg'])
  const files = new Map(await Promise.all(Object.keys(pictures).map(async (path) => [path, new Uint8Array(await (await get(draft, path)).arrayBuffer())] as const)))
  expect(publicationIssues('tide-town', world, files)).toEqual([])
  expect((await (await get(draft, 'trial')).json()).coverImage).toMatch(/^\/r2\/trials\/worlds\/[0-9a-f]{64}\.jpg$/)

  // Without an author it can be tried out, but not submitted.
  expect((await draft.run(`world.author = ''`)).issues).toEqual(['world.json: author must not be empty. Submit needs it'])
  await expect(page.getByRole('link', { name: 'Try it' })).toBeVisible()
  expect((await get(draft, 'trial')).status).toBe(200)
  await draft.run(`world.author = 'Anify'`)

  // They come back, and a picture with an old name is the new one.
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  const again = await draft.run(`await look('pictures/sun.jpg'); await picture('sun', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>'); await look('pictures/sun.jpg')`)
  expect(again.issues).toEqual([])
  expect(again.pictures[0].equals(again.pictures[1])).toBe(false)
})

test('mistakes are told, also those that nobody waited for', async ({ page, draft }) => {
  await open(page, draft)
  const errorOf = async (code: string) => (await draft.run(code)).error
  expect(await errorOf(`await picture('Big Name', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"/>')`)).toContain('lowercase letters')
  expect(await errorOf(`await picture('sun', '<svg><path></svg>')`)).toContain('The text is no SVG')
  expect(await errorOf(`await look('/secret.webp')`)).toContain('There is no picture /secret.webp')
  expect(await errorOf(`await look('1', '2', '3', '4', '5')`)).toContain('at most 4 pictures')
  expect(await errorOf(`return fight('wolf')`)).toContain('There is no enemy wolf')
  const forgotten = await draft.run(`picture('sun', 'no picture'); return 1`)
  expect(forgotten).toMatchObject({ value: 1, issues: expect.arrayContaining([expect.stringContaining('The text is no SVG')]) })

  const broken = await draft.run('world.locales = 3')
  expect(broken.issues.length).toBeGreaterThan(0)
  const lost = await draft.run('world.self = world')
  expect(lost.issues[0]).toContain('This state was not saved')
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run('return Object.keys(world)')).value).toEqual(['schemaVersion', 'worldId', 'author', 'locales'])
})

test('a fight follows the rules of the game', async ({ page, draft }) => {
  await open(page, draft)
  const { value } = await draft.run(`${COPY}
    const { enemies } = world.locales.zh.metadata
    const change = (id, health, strength) => ({ ...enemies[0], id, health, attributes: { ...enemies[0].attributes, strength } })
    enemies.push(change('fly', 1, 1), change('titan', 100000, 5000))
    return [fight('fly', { level: 1 }), fight('titan', { level: 1 }), fight(enemies[0].id, { level: 9 })]`)
  const [fly, titan, wolf] = value as Record<string, number>[]
  expect(fly).toMatchObject({ wins: 200, losses: 0, healthLeft: 1 })
  expect(titan).toMatchObject({ wins: 0, losses: 200, healthLeft: null })
  expect(wolf.wins).toBe(200)
})

test('the page speaks Chinese, takes photos only after a question, and stays small', async ({ browser, draft }) => {
  const page = await browser.newPage({ locale: 'zh-CN' })
  await page.goto(draft.link)
  await expect(page.getByRole('status')).toHaveText('已连接，等 AI 动手')
  await draft.run(COPY)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('潮镇')
  await page.getByRole('button', { name: '加照片' }).click()
  await expect(page.getByRole('dialog')).toContainText('你有权公开的照片')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '我有权使用，选照片' }).click()
  await (await chooser).setFiles({ name: 'photo.webp', mimeType: 'image/webp', buffer: readFileSync(new URL('../../web/public/background.webp', import.meta.url)) })
  await expect(page.getByRole('button', { name: '已加 1 张，告诉 AI 用在哪' })).toBeVisible()
  expect((await draft.run(`await look('pictures/photo-1.jpg')`)).issues).toEqual(['pictures/photo-1.jpg: is not used in world.json; use it or remove it'])
  expect((await draft.run(cover("'pictures/photo-1.jpg'"))).issues).toEqual([])
  await expect(page.getByRole('link', { name: '试玩' })).toBeVisible()
  await page.close()
})
