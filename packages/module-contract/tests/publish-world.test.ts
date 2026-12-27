import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import test from 'node:test'
import { folderIssues, moduleIssues, modulePublication, written, type Files } from '../src/modules.ts'
import { pictureIssues, publicationIssues } from '../src/publish-world.ts'
import { isDraftWorld } from '../src/trial.ts'

const folder = join(import.meta.dirname, '../../../worlds')
const lanternBay = () => JSON.parse(readFileSync(join(folder, 'lantern-bay/world.json'), 'utf8')) as Record<string, any>
/** The example world with these pictures, the first as its cover and the others on its areas. */
function withPictures(...paths: string[]) {
  const world = lanternBay()
  for (const { metadata } of Object.values<any>(world.locales)) {
    metadata.world.coverImage = paths[0]
    paths.slice(1).forEach((path, at) => { metadata.areas[at].backgroundUrl = path })
  }
  return world
}

const jpeg = (width: number, height: number, length = 0) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0, 0, 0, ...new Uint8Array(length)])
/** The first bytes of the files that cwebp makes of a picture of 321 by 123 pixels: lossy, lossless and with a transparent part. */
const webp = [
  '52494646420900005745425056503820360900 00b037009d012a41017b00',
  '524946466c0300005745425056503 84c600300002f40811e0090',
  '52494646720900005745425056503858 0a0000001000000040010 07a0000414c',
].map((hex) => new Uint8Array(Buffer.from(hex.replaceAll(' ', ''), 'hex')))

test('takes pictures by what they are and not by their names', () => {
  for (const bytes of webp) assert.deepEqual(pictureIssues('pictures/a.webp', bytes), [])
  assert.deepEqual(pictureIssues('pictures/a.jpg', jpeg(1536, 1)), [])
  for (const [path, bytes, says] of [
    ['pictures/a.jpg', webp[0], /^pictures\/a\.jpg: is a WebP picture; its name says JPEG$/],
    ['pictures/a.webp', new Uint8Array(Buffer.from('<svg/>')), /is no JPEG or WebP picture/],
    ['pictures/a.jpg', webp[0]!.subarray(0, 0), /is no JPEG or WebP picture/],
    ['pictures/a.webp', webp[2]!.subarray(0, 28), /is no JPEG or WebP picture/],
    ['pictures/a.jpg', jpeg(100, 1537), /is 100×1537 pixels; each side must be 1 to 1536$/],
    ['pictures/a.jpg', jpeg(100, 0), /is 100×0 pixels/],
    ['pictures/a.jpg', jpeg(8, 8, 200_000), /is 200021 bytes; the maximum is 200000$/],
    ['pictures/A.jpg', jpeg(8, 8), /must be pictures\/<name>\.jpg/],
    ['pictures/../a.jpg', jpeg(8, 8), /must be pictures\/<name>\.jpg/],
  ] as const) assert.match(pictureIssues(path, bytes!).join('\n'), says)
})

test('names the place in the world for a picture that is missing, and the picture that nothing uses', () => {
  const world = withPictures('pictures/cover.jpg', 'pictures/town.webp')
  assert.deepEqual(publicationIssues('lantern-bay', world, new Map([['pictures/cover.jpg', jpeg(8, 8)], ['pictures/town.webp', webp[0]!]])), [])
  assert.deepEqual(publicationIssues('lantern-bay', world, new Map([['pictures/cover.jpg', jpeg(8, 8)], ['pictures/spare.jpg', jpeg(8, 8)]])), [
    `world.json: locales.zh.metadata.areas["${world.locales.zh.metadata.areas[0].id}"].backgroundUrl names pictures/town.webp, which does not exist`,
    'pictures/spare.jpg: is not used in world.json; use it or remove it',
  ])
  assert.match(publicationIssues('lantern-bay', withPictures('pictures/Cover.png'), new Map()).join(), /coverImage: .*pictures\/<name>\.jpg/)
})

test('refuses a world whose ID is no name for its folder or belongs to a trial', () => {
  const named = (id: string, place = id) => {
    const world = lanternBay()
    world.worldId = id
    for (const { metadata } of Object.values<any>(world.locales)) metadata.world.id = id
    return publicationIssues(place, world, new Map())
  }
  assert.deepEqual(named('new-bay'), [])
  assert.deepEqual(named('new-bay', 'other'), ['world.json: worldId must be the name of its folder, other'])
  assert.match(named('New_Bay').join(), /worldId: must be 2-40 lowercase/)
  assert.match(named('draft-x').join(), /worldId: must not start with draft-/)
  assert.deepEqual(['draft-x', 'my-draft-x', 'draft'].map(isDraftWorld), [true, false, false])
})

test('refuses folders by their names and sizes before anything is read', () => {
  const world = (...others: [string, number][]) => folderIssues('world', new Map([['world.json', 10], ...others]))
  assert.deepEqual(world(['pictures/a.jpg', 200_000]), [])
  assert.match(world(['pictures/a.jpg', 200_001]).join(), /pictures\/a\.jpg: is 200001 bytes/)
  assert.match(world(['pictures/a.svg', 1], ['run.js', 1]).join(), /not "pictures\/a\.svg", "run\.js"$/)
  assert.match(world(...Array.from({ length: 61 }, (_, at): [string, number] => [`pictures/${at}.jpg`, 1])).join(), /holds 61 pictures; the maximum is 60/)
  assert.deepEqual(folderIssues('world', new Map([['room.json', 1]])), ['must hold world.json'])
  assert.deepEqual(folderIssues('room', new Map([['world.json', 1]])), ['must hold exactly room.json, room.glb, preview.jpg'])
  for (const text of ['{', '['.repeat(65) + ']'.repeat(65)]) {
    assert.deepEqual(moduleIssues('world', 'lantern-bay', new Map([['world.json', new TextEncoder().encode(text)]])), ['world.json: is not JSON or nests more than 64 levels'])
  }
})

test('refuses an email address in a text, which would be public', () => {
  const world = withPictures()
  world.locales.zh.metadata.world.description = `写信到 somebody${'@'}mail.org，或 me@example.com`
  assert.deepEqual(moduleIssues('world', 'lantern-bay', new Map([['world.json', written(world)]])), ['world.json: holds an email address; remove it, because everybody could read it'])
})

test('publishes the pictures of a world under the names of their content', async () => {
  const files: Files = new Map([['world.json', written(withPictures('pictures/cover.jpg'))], ['pictures/cover.jpg', jpeg(8, 8)]])
  assert.deepEqual(moduleIssues('world', 'lantern-bay', files), [])
  const { files: [cover, ...others], entry } = await modulePublication('world', files, 7)
  assert.deepEqual(others, [])
  assert.match(cover!.key, /^modules\/worlds\/[0-9a-f]{64}\.jpg$/)
  assert.equal(cover!.type, 'image/jpeg')
  assert.equal(entry.key, 'worlds:lantern-bay:published')
  assert.deepEqual(JSON.parse(entry.value), { ...withPictures(`/r2/${cover!.key}`), revision: 7 })
})

for (const kind of ['room', 'world'] as const) {
  const all = join(import.meta.dirname, '../../..', `${kind}s`)
  for (const { name } of readdirSync(all, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
    test(`the ${kind} ${name} of this repository can be published`, () => {
      const root = join(all, name)
      const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      assert.deepEqual(moduleIssues(kind, basename(root), new Map(files.map((file) => {
        const path = join(file.parentPath, file.name)
        return [path.slice(root.length + 1), new Uint8Array(readFileSync(path))]
      }))), [])
    })
  }
}
