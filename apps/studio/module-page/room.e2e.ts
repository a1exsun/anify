import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { checkRoom } from '@anify/module-contract/check'
import { placed } from '@anify/module-contract/room'
import { expect } from '@playwright/test'
import { draftTest, frameIn, goOn, open, openNewer, type Draft } from './harness.ts'

const test = draftTest('room')

const room = new URL('../../../rooms/pink-room/', import.meta.url)
const file = (name: string) => readFileSync(new URL(name, room))
/** What a draft holds of room.json, without the place that the player chose. */
const inDraft = () => {
  const { place: _, ...rest } = JSON.parse(file('room.json').toString())
  return rest
}

async function save({ link }: Draft, room: string, model: Uint8Array) {
  const form = new FormData()
  form.set('version', '0')
  form.set('room', room)
  form.set('model', new Blob([new Uint8Array(model)]))
  expect((await fetch(`${link}/draft`, { method: 'PUT', body: form })).status).toBe(200)
}
const download = async ({ link }: Draft, name: string) => {
  const response = await fetch(`${link}/${name}`)
  return response.ok ? Buffer.from(await response.arrayBuffer()) : undefined
}
/** The names of a model as a tree, and how much is in it. */
function outline(glb: Buffer) {
  const { nodes, scenes, meshes, accessors } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
  const tree = (at: number): unknown => [nodes[at].name, (nodes[at].children ?? []).map(tree)]
  return { tree: scenes[0].nodes.map(tree), meshes: meshes.length, accessors: accessors.length }
}

const BUILD = `
const add = (name, geometry, color, ...at) => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }))
  mesh.name = name
  mesh.position.set(...at)
  scene.add(mesh)
}
add('floor', new THREE.BoxGeometry(4, 0.1, 4), '#e8c9a8', 0, -0.05, 0)
add('wall back', new THREE.BoxGeometry(4, 2.8, 0.1), '#f7c6d4', 0, 1.4, -2)
add('bed', new RoundedBoxGeometry(1.5, 0.5, 2, 4, 0.1), '#c86b8e', 0, 0.25, -0.9)
Object.assign(room, { id: 'test-room', author: 'Somebody', name: { zh: '房间', en: 'Room' }, description: { zh: '测试', en: 'Test' } })
room.spawn.position = [1.5, 0, 1.5]
`

test('the code of the AI gets no connection that the policy of the page does not limit, also not from a frame', async ({ page, draft }) => {
  await open(page, draft)
  const { value } = await draft.run(`
    const say = "parent.postMessage({ inner: typeof RTCPeerConnection }, '*')"
    const heard = []
    addEventListener('message', ({ data }) => { if (data?.inner) heard.push(data.inner) })
    const ways = {
      srcdoc: (frame) => { frame.srcdoc = '<script>' + say + '<' + '/script>' },
      attribute: (frame) => frame.setAttribute('srcdoc', '<script>' + say + '<' + '/script>'),
      script: (frame) => { frame.src = 'javascript:' + say },
      blob: (frame) => { frame.src = URL.createObjectURL(new Blob(['<script>' + say + '<' + '/script>'], { type: 'text/html' })) },
      html: () => { document.body.insertAdjacentHTML('beforeend', '<iframe srcdoc="<script>' + say + '<' + '/script>"></iframe>') },
      event: () => { document.body.insertAdjacentHTML('beforeend', '<img src="x:" onerror="' + say + '">') },
    }
    for (const way of Object.values(ways)) {
      const frame = document.createElement('iframe')
      way(frame)
      document.body.append(frame)
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return { here: typeof RTCPeerConnection + typeof webkitRTCPeerConnection, heard }`)
  expect(value).toEqual({ here: 'undefinedundefined', heard: [] })
})

test('a room is built, changed and still there after a reload', async ({ page, draft }) => {
  await open(page, draft)
  const visit = page.getByRole('link', { name: 'Try it in the apartment' })
  await expect(visit).toBeHidden()

  const built = await draft.run(`${BUILD}
    look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6] })
    console.log('built', [1, 2], scene.children[0])
    return scene`)
  expect(built).toMatchObject({ value: 'Group ""', logs: ['built [1,2] "Mesh \\"floor\\""'], issues: [] })
  expect(built.error).toBeUndefined()
  expect(built.pictures).toHaveLength(1)
  await expect(page.getByRole('status')).toHaveText('Updated')
  await expect(visit).toHaveAttribute('href', `http://localhost:5999/explore?room=${draft.id}`)

  expect((await draft.run(`scene.getObjectByName('bed').position.x = -1; look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6] })`)).pictures[0].equals(built.pictures[0])).toBe(false)
  const names = `return [scene.children.map(({ name }) => name), scene.getObjectByName('bed').position.x, room.author]`
  const expected = [['floor', 'wall back', 'bed'], -1, 'Somebody']
  expect((await draft.run(names)).value).toEqual(expected)
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run(names)).value).toEqual(expected)
})

test('a mistake is answered with its line', async ({ page, draft }) => {
  await open(page, draft)
  const errors = async (code: string) => (await draft.run(code)).error
  expect(await errors('scene.clear()\nconst = 3')).toBe('line 2: SyntaxError: Unexpected token')
  await expect(page.getByRole('status')).toHaveText('The AI made a mistake and is fixing it')
  expect(await errors('}; {')).toContain('line 1: SyntaxError')
  expect(await errors('const a = 1\n\nscene.getObjectByName("sofa").position.x = a')).toMatch(/^line 3: TypeError: /)
  expect(await errors('await null\nscene.traverse((object) => {\n  object.sofa.color\n})')).toMatch(/^line 3: TypeError: /)
  // Thrown inside three.js, called in the third line.
  expect(await errors('const shape = null\n\nnew THREE.ExtrudeGeometry([shape])')).toMatch(/^line 3: TypeError: /)
  expect(await errors('throw "no"')).toBe('no')
  // The names of the scope may be used again, and what happened before a mistake stays.
  expect(await errors('const room = new THREE.Group()\nroom.name = "kept"\nscene.add(room)\nsofa')).toMatch(/^line 4: ReferenceError: /)
  expect((await draft.run('return scene.children[0].name')).value).toBe('kept')
})

test('shapes without an index or normals are completed, and what the file cannot hold is named', async ({ page, draft }) => {
  await open(page, draft)
  const { issues } = await draft.run(`${BUILD}
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(0, 1)])
    add('extruded', new THREE.ExtrudeGeometry(shape, { depth: 0.2 }), 'red', 1, 0, -1)
    const bare = new THREE.BufferGeometry()
    bare.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
    add('bare', bare, 'blue', 0, 1, 0)
    add('bare too', bare, 'blue', 0, 1, 1)
    const lamp = new THREE.PointLight('#ffd9b0', 6)
    lamp.name = 'lamp'
    lamp.position.y = 1
    scene.add(lamp)`)
  expect(issues).toEqual([])
  const before = outline((await download(draft, 'room.glb'))!)
  // The two that share a shape still do.
  expect(before).toMatchObject({ tree: ['floor', 'wall back', 'bed', 'extruded', 'bare', 'bare too', 'lamp'].map((name) => [name, []]), accessors: 5 * 4 - 1 })

  const told = await draft.run(`
    const sky = new THREE.AmbientLight('white', 9)
    sky.name = 'sky'
    scene.add(sky, new THREE.Sprite())
    look()
    scene.getObjectByName('bed').material = new THREE.MeshPhongMaterial({ side: THREE.BackSide })`)
  expect(told.issues).toEqual([
    'AmbientLight "sky" was taken out; a room holds only meshes and PointLights',
    'Sprite "" was taken out; a room holds only meshes and PointLights',
    expect.stringContaining('Mesh "bed" has a MeshPhongMaterial'),
    expect.stringContaining('Mesh "bed" has BackSide'),
  ])
  expect(outline((await download(draft, 'room.glb'))!)).toEqual(before)
})

test('a photo from outside looks into the room, and one mesh with all the walls is named', async ({ page, draft }) => {
  await open(page, draft)
  const { issues, pictures } = await draft.run(`${BUILD}
    add('front', new THREE.BoxGeometry(3.9, 2.8, 0.1), 'green', 0, 1.4, 1.9)
    const outside = { from: [0, 2, 5], to: [0, 1, 0] }
    const inside = { from: [0, 1.6, -1.5], to: [0, 1.4, 1.9] }
    look(outside)
    look(inside)
    scene.getObjectByName('front').removeFromParent()
    look(outside)
    look(inside)`)
  expect(issues).toEqual([])
  expect(pictures[0].equals(pictures[2])).toBe(true)
  expect(pictures[1].equals(pictures[3])).toBe(false)

  const walls = `add('walls', mergeGeometries([-1.9, 1.9].map((z) => new THREE.BoxGeometry(3.9, 2.8, 0.1).translate(0, 1.4, z))), 'green', 0, 0, 0)`
  expect((await draft.run(`${BUILD.replace("scene.add(mesh)", "if (name === 'walls') scene.add(mesh)")} ${walls}`)).issues).toEqual([expect.stringContaining('Mesh "walls" reaches around the spawn')])
  expect((await draft.run(`room.noCollision = ['walls']`)).issues).toEqual([])
})

test('the room of the repository comes back as it was', async ({ page, draft }) => {
  test.skip(!existsSync(room), 'This installation has other rooms.')
  await save(draft, JSON.stringify(inDraft()), file('room.glb'))
  await open(page, draft)
  for (let round = 0; round < 3; round += 1) {
    const { issues, value } = await draft.run('return room')
    expect(issues).toEqual([])
    expect(value).toEqual(inDraft())
    const saved = (await download(draft, 'room.glb'))!
    expect(checkRoom(placed(value as object), saved)).toEqual([])
    expect(outline(saved)).toEqual(outline(file('room.glb')))
    await page.reload()
    await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  }
})

test('a function of the AI is there in the next run when it is on globalThis, and eval does not work', async ({ page, draft }) => {
  await open(page, draft)
  expect((await draft.run(`globalThis.twice = (value) => value * 2`)).error).toBeUndefined()
  expect((await draft.run(`return twice(21)`)).value).toBe(42)
  expect((await draft.run(`return eval('1')`)).error).toContain('EvalError')
  expect((await draft.run(`return new Function('return 1')()`)).error).toContain('EvalError')
})

test('names, groups, materials and pictures survive every reload', async ({ page, draft }) => {
  await open(page, draft)
  const describe = `
    const list = []
    scene.traverse(({ name, material, geometry, children, position }) => list.push([name, children.length, position.y, [material ?? []].flat().map(({ color, map }) => [color.getHexString(), map?.image.width]), Array.isArray(material) && geometry.groups.length, geometry?.attributes.position.count]))
    return list`
  const built = await draft.run(`${BUILD}
    const group = new THREE.Group()
    group.name = 'shelf: left'
    group.position.y = 0.3
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 32 })
    canvas.getContext('2d').fillRect(0, 0, 32, 32)
    const map = new THREE.CanvasTexture(canvas)
    const sides = [0, 1, 2, 3, 4, 5].map((side) => new THREE.MeshStandardMaterial({ color: side < 3 ? 'red' : 'blue', map: side ? null : map }))
    for (const name of ['rug 1', 'rug 1']) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), sides)
      box.name = name
      group.add(box)
    }
    group.children[0].add(new THREE.Mesh(new THREE.SphereGeometry(0.1), sides[1]))
    scene.add(group)`)
  expect(built).toMatchObject({ issues: [] })
  expect(built.error).toBeUndefined()
  const { value } = await draft.run(describe)
  expect(value).toContainEqual(['rug 1', 1, 0, [['ff0000', 64], ...Array(2).fill(['ff0000', null]), ...Array(3).fill(['0000ff', null])], 6, 24])
  for (let round = 0; round < 3; round += 1) {
    await page.reload()
    await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
    expect((await draft.run(describe)).value).toEqual(value)
  }
})

test('long code, four photos and the cover', async ({ page, draft }) => {
  await open(page, draft)
  const running = draft.run(`${BUILD}
    const end = Date.now() + 2500
    while (Date.now() < end);
    await new Promise((resolve) => setTimeout(resolve, 500))
    for (const x of [-1, 0, 1]) look({ from: [x, 2, 3.5], to: [0, 0.7, 0], fov: 50 })
    look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6], cover: true })
    return 'done'`)
  await expect(page.getByRole('status')).toHaveText('The AI is making a change')
  const { value, pictures } = await running
  expect(value).toBe('done')
  expect(pictures).toHaveLength(4)
  expect(new Set(pictures.map((picture) => picture.toString('base64'))).size).toBe(4)
  expect((await download(draft, 'preview.jpg'))!.equals(pictures[3])).toBe(true)

  // A picture of noise is large, and only the cover has a limit.
  const noisy = await draft.run(`
    const data = new Uint8Array(1024 * 1024 * 4).map(() => (Math.random() < 0.5 ? 0 : 255))
    const map = new THREE.DataTexture(data, 1024, 1024)
    map.needsUpdate = true
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ color: 'black', emissive: 'white', emissiveMap: map }))
    scene.add(wall)
    look({ from: [0, 0, 5], to: [0, 0, 0] })
    look({ from: [0, 0, 5], to: [0, 0, 0], cover: true })
    wall.removeFromParent()`)
  expect(noisy.pictures[0].length).toBeGreaterThan(100_000)
  expect(noisy.pictures[1].length).toBeLessThanOrEqual(100_000)
  expect((await download(draft, 'preview.jpg'))!.equals(noisy.pictures[1])).toBe(true)

  const many = await draft.run('scene.name = "x"\nfor (let photo = 0; photo < 5; photo += 1) look()')
  expect(many.error).toMatch(/^line 2: Error: look takes at most 4 pictures/)
  expect(many.pictures).toHaveLength(4)
})

test('a room that cannot be saved is still answered', async ({ page, draft }) => {
  await open(page, draft)
  await draft.run(BUILD)
  const broken = await draft.run('room.id = "My Room"; return 1')
  expect(broken).toMatchObject({ value: 1, issues: [expect.stringContaining('room.json: id: must be'), expect.stringContaining('This state was not saved')] })
  const large = await draft.run(`
    room.id = 'test-room'
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 400, 400), new THREE.MeshStandardMaterial())
    ball.name = 'ball'
    scene.add(ball)`)
  expect(large.issues).toEqual([expect.stringContaining('the maximum is 3145728'), expect.stringContaining('This state was not saved')])
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run('return [room.id, scene.children.length]')).value).toEqual(['test-room', 3])
})

test('a page that lost its connection, or comes back to the screen, connects again', async ({ page, context, draft }) => {
  // Lets the test cut the connection, which a browser on the same machine never loses.
  await page.addInitScript(() => {
    const { WebSocket } = window
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL) {
        super(url)
        Object.assign(window, { cut: () => this.close(), opened: ((window as { opened?: number }).opened ?? 0) + 1 })
      }
    }
  })
  await open(page, draft)
  await draft.run(BUILD)
  const cut = () => page.evaluate(() => (window as unknown as { cut: () => void }).cut())
  await cut()
  await expect(page.getByRole('status')).toHaveText('Disconnected, connecting again')
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run('return scene.children.length')).value).toBe(3)

  // The answer waits for the new connection.
  const running = draft.run('await new Promise((resolve) => setTimeout(resolve, 1500)); return "late"')
  await expect(page.getByRole('status')).toHaveText('The AI is making a change')
  await cut()
  expect((await running).value).toBe('late')

  // Another page changed the draft meanwhile, and this one stands still until the user wants it back.
  const other = await context.newPage()
  await open(other, draft)
  await draft.run('scene.clear()')
  await other.close()
  await goOn(page)
  expect((await draft.run('return scene.children.length')).value).toBe(0)
  const before = await page.evaluate(() => (window as unknown as { opened: number }).opened)
  await page.evaluate(() => dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => page.evaluate(() => (window as unknown as { opened: number }).opened)).toBe(before + 1)
  await expect(page.getByRole('status')).toHaveText('Connected, waiting for the AI')
  expect((await draft.run('return scene.children.length')).value).toBe(0)
})

test('a page whose draft disappears says so and stops asking', async ({ page, draft }) => {
  await open(page, draft)
  let asked = 0
  await page.route(`${draft.link}**`, (route) => {
    asked += 1
    return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.routeWebSocket(`${draft.link.replace('http', 'ws')}/socket`, (socket) => void socket.close())
  await page.evaluate(() => dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByRole('status')).toHaveText('This draft is gone')
  const before = asked
  await page.waitForTimeout(2500)
  expect(asked).toBe(before)
})

test('an older page takes over what a newer one changed', async ({ page, context, draft }) => {
  await open(page, draft)
  await draft.run(BUILD)
  const leave = await openNewer(context, draft)
  await draft.run(`scene.getObjectByName('bed').name = 'sofa'`)
  await leave()
  await goOn(page)
  expect((await draft.run('return scene.children.map(({ name }) => name)')).value).toEqual(['floor', 'wall back', 'sofa'])
  expect(outline((await download(draft, 'room.glb'))!).tree).toContainEqual(['sofa', []])
})

test('the page is small, speaks Chinese and reaches nothing but its draft', async ({ browser, draft, studio }) => {
  const page = await browser.newPage({ locale: 'zh-CN' })
  await page.goto(draft.link)
  await expect(page.getByRole('status')).toHaveText('已连接，等 AI 动手')
  expect(gzipSync(await (await fetch(draft.link)).text()).length).toBeLessThan(350 * 1024)
  const { value } = await draft.run(`
    const reaches = (address, options) => fetch(address, options).then(() => true, () => false)
    return [origin, await reaches('${studio}/health', { mode: 'no-cors' }), await reaches(location.href + '/room.json')]`)
  expect(value).toEqual(['null', false, true])
  await page.close()
})

test('Web shows the draft in a frame and runs the code there', async ({ page, context, draft }) => {
  const sockets: string[] = []
  page.on('websocket', (socket) => sockets.push(socket.url()))
  const web = await frameIn(page, draft)
  // Sent before the page is ready, it waits for its turn.
  const built = await web.run(`${BUILD} room.author = ''; look(); return origin`)
  expect(built).toMatchObject({ type: 'anify.draft.result', origin: 'null', value: 'null', issues: [expect.stringContaining('preview.jpg is missing')], trial: true })
  expect(built.pictures).toEqual([expect.stringMatching(/^\/9j\//)])
  expect((await web.heard())[0]).toMatchObject({ type: 'anify.draft.ready', version: 0, issues: expect.arrayContaining([expect.stringContaining('room.json: name')]), trial: false })
  expect((await web.run('look({ cover: true })')).issues).toEqual([])
  expect((await web.run('sofa')).error).toMatch(/^line 1: ReferenceError/)

  // Nothing but the room, in all of the frame.
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('footer')).toBeHidden()
  await expect(frame.locator('canvas')).toHaveCSS('height', '400px')
  await page.evaluate(() => (document.querySelector('iframe')!.style.height = '180px'))
  await expect(frame.locator('canvas')).toHaveCSS('height', '180px')
  expect(sockets).toEqual([])

  // Another page is faster.
  const other = await context.newPage()
  await open(other, draft)
  await draft.run(`scene.getObjectByName('bed').name = 'sofa'`)
  await other.close()
  const late = await web.run(`scene.clear(); look({ cover: true })`)
  expect(late).toMatchObject({ error: expect.stringContaining('send the code again'), issues: [], pictures: [] })
  expect((await web.heard()).at(-2)).toMatchObject({ type: 'anify.draft.ready', issues: [] })
  expect((await web.run('return scene.children.map(({ name }) => name)')).value).toEqual(['floor', 'wall back', 'sofa'])

  await page.reload()
  await expect.poll(web.heard).toEqual([expect.objectContaining({ type: 'anify.draft.ready', issues: [] })])
})

test('no other site can frame the draft, and the page takes no message of another origin', async ({ page, draft }) => {
  await open(page, draft)
  await draft.run(BUILD)
  const said: string[] = []
  page.on('console', (message) => said.push(message.text()))
  const refused = await frameIn(page, draft, 'http://localhost:5998')
  await expect.poll(() => said.join()).toContain('frame-ancestors')
  expect(await refused.heard()).toEqual([])

  // Even without this policy it takes no code.
  await page.route(draft.link, async (route) => {
    const response = await route.fetch()
    const headers = Object.fromEntries(Object.entries(response.headers()).filter(([name]) => name !== 'content-security-policy'))
    await route.fulfill({ response, headers: { ...headers, 'content-security-policy': 'sandbox allow-scripts' } })
  })
  await page.reload()
  await expect(page.frameLocator('iframe').locator('canvas')).toBeVisible()
  await page.evaluate(() => document.querySelector('iframe')!.contentWindow!.postMessage({ type: 'anify.draft.run', id: 'x', code: 'scene.clear()' }, '*'))
  await page.waitForTimeout(1000)
  expect(await refused.heard()).toEqual([])
  expect(outline((await download(draft, 'room.glb'))!).tree).toHaveLength(3)
})

test('a place under the open sky, built as its guide says, has no issue', async ({ page, draft }) => {
  await open(page, draft)
  const { error, issues, pictures } = await draft.run(`${BUILD}
    scene.clear()
    add('ground', new THREE.BoxGeometry(50, 0.1, 50), '#7f8f6a', 0, -0.05, 0)
    const shine = (name, geometry, color, ...at) => {
      add(name, geometry, color, ...at)
      scene.getObjectByName(name).material.emissive.set(color)
    }
    for (const side of [-1, 1]) {
      shine('sky x ' + side, new THREE.BoxGeometry(0.1, 20, 50), '#9cc7e8', side * 25, 10, 0)
      shine('sky z ' + side, new THREE.BoxGeometry(50, 20, 0.1), '#9cc7e8', 0, 10, side * 25)
      add('house ' + side, new THREE.BoxGeometry(5, 5, 6), '#c98f6b', side * 6, 2.5, -4)
    }
    shine('sky above', new THREE.BoxGeometry(50, 0.1, 50), '#7fb4e0', 0, 20, 0)
    shine('hill', new THREE.BoxGeometry(30, 4, 0.1), '#6f9a86', 0, 2, -24)
    look({ from: [0, 1.6, 6], to: [0, 2, -6], cover: true })`)
  expect([error, issues, pictures.length]).toEqual([undefined, [], 1])
})
