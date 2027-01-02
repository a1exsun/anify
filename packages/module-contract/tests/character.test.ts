import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyCharacter, type PublishedCharacter } from '../src/character.ts'
import { CHARACTER_MODEL } from '../src/character-limits.ts'
import { entryKey, folderIssues, moduleIssues, modulePublication } from '../src/modules.ts'
import { webpOf } from '../src/picture.ts'
import { chatIssues, cleanPortrait, draftIssues, portraitIssues, publication, publicationIssues } from '../src/publish-character.ts'
import { figureParts, jpeg, pack, sampleCharacter, testCharacter, webp } from './sample.ts'

const issuesOf = (change: Record<string, unknown>, id = 'test-friend') => publicationIssues(id, { ...testCharacter(), ...change }, webp(600, 900))

test('a character is an adult with every text, inside the limits', () => {
  assert.deepEqual(issuesOf({}), [])
  const area = 'must be { x, y, width, height } from 0 to 1 inside the portrait'
  for (const [change, ...expected] of [
    [{ age: 17 }, 'age: must be at least 18'],
    [{ age: 18.5 }, 'age: must be a whole number from 18'],
    [{ age: null }, 'age: must be a whole number from 18'],
    [{ name: { zh: '守'.repeat(81), en: ' ' } }, 'name.zh: must have at most 80 characters', 'name.en: must not be empty'],
    [{ persona: 'a'.repeat(6001) }, 'persona: must have at most 6000 characters'],
    [{ face: null }, `face: ${area}`],
    [{ figure: { x: 0.5, y: 0, width: 0.6, height: 1 } }, `figure: ${area}`],
    [{ figure: { x: 0, y: 0, width: 0, height: 1 } }, `figure: ${area}`],
    [{ author: '' }, 'author: must not be empty'],
    [{ adult: 'yes' }, 'adult: Invalid input: expected boolean, received string'],
    [{ health: 100 }, 'health is not part of the character format'],
    [{ greeting: undefined }, 'greeting is required'],
  ] as const) assert.deepEqual(issuesOf(change), expected, JSON.stringify(change))
  assert.deepEqual(issuesOf({ id: 'draft-friend' }, 'draft-friend'), ['id: must not start with draft-'])
  assert.deepEqual(issuesOf({ id: 'Friend' }, 'Friend'), ['id: must be 2-40 lowercase letters, digits or hyphens, and not start with a hyphen'])
  assert.deepEqual(issuesOf({}, 'other'), ['id: must be the name of its folder, other'])
  assert.notDeepEqual(publicationIssues('x', null, webp(1, 1)), [])
})

test('a draft may be empty but not wrong, and a chat needs neither a portrait nor an author', () => {
  assert.deepEqual(draftIssues(emptyCharacter()), [])
  assert.deepEqual(draftIssues({ ...emptyCharacter(), age: 17 }), ['age: must be at least 18'])
  assert.deepEqual(draftIssues({ ...emptyCharacter(), title: { zh: 'a'.repeat(81), en: '' }, extra: 1 }), ['title.zh: must have at most 80 characters', 'extra is not part of the character format'])
  assert.deepEqual(draftIssues({ ...emptyCharacter(), id: 'draft-x' }), ['id: must not start with draft-'])
  assert.notDeepEqual(draftIssues(undefined), [])
  assert.deepEqual(chatIssues({ ...testCharacter(), author: '', face: null, figure: null }), [])
  assert.deepEqual(chatIssues({ ...testCharacter(), age: null, persona: '' }), ['age: must be a whole number from 18', 'persona: must not be empty'])
})

test('a portrait is one whole transparent WebP of a small size and nothing else', () => {
  assert.deepEqual(portraitIssues(webp(1536, 1536)), [])
  /** Lossless, where the image itself says whether it is transparent. */
  const lossless = (alpha: number) => webpOf([{ name: 'VP8L', data: Buffer.from([0x2f, 0x40, 0x81, 0x1e, alpha, 0, 0, 0, 0, 0, 0]) }])
  assert.deepEqual(portraitIssues(lossless(0x10)), [])
  const part = (name: string, text = 'GPS 1.23') => ({ name, data: Buffer.from(text) })
  const wide = webpOf([{ name: 'VP8X', data: Buffer.from([0x10, 0, 0, 0, 255, 255, 255, 131, 3, 0]) }, part('ALPH'), { name: 'VP8 ', data: Buffer.from([0x30, 1, 0, 0x9d, 1, 0x2a, 88, 2, 132, 3]) }])
  for (const [bytes, issue] of [
    [lossless(0), 'has no transparent background'],
    [webp(600, 900, false), 'has no transparent background'],
    [webp(600, 1537), 'is 1537 pixels high; the maximum is 1536'],
    [webp(1537, 900), 'is 1537 pixels wide; the maximum is 1536'],
    [wide, 'is damaged'],
    [webp(600, 900).subarray(0, 30), 'is damaged'],
    [webp(600, 900).subarray(0, -2), 'is damaged'],
    [Buffer.concat([webp(600, 900), Buffer.from('more')]), 'is damaged'],
    [webp(600, 900, true, part('ANMF')), 'is an animation; it must be one picture'],
    [webp(600, 900, true, part('EXIF'), part('XMP ')), 'holds more than the picture: "EXIF", "XMP "'],
    [jpeg(600, 900), 'is a JPEG picture; it must be a WebP'],
    [Buffer.from('text'), 'is no picture; it must be a WebP'],
    [webp(600, 900, true, { name: 'ALPH', data: Buffer.alloc(1_000_000) }), 'is 1000068 bytes; the maximum is 1000000'],
  ] as const) assert.deepEqual(portraitIssues(bytes), [`portrait.webp: ${issue}`])

  // What a camera or a service wrote beside the picture goes before a draft keeps it, also from the bits that announce it.
  const taken = new Uint8Array(webp(600, 900, true, part('EXIF', 'odd'), part('XMP '), part('ICCP'), part('????')))
  taken[20]! |= 0x2c
  assert.deepEqual(Buffer.from(cleanPortrait(taken)), webp(600, 900))
  assert.match(portraitIssues(cleanPortrait(new Uint8Array(webp(600, 900, true, part('ANMF')))))[0]!, /animation/)
  assert.equal(cleanPortrait(taken.subarray(1)).length, taken.length - 1)
})

test('a folder is published as one entry with the text for the model', async () => {
  const files = new Map(Object.entries(sampleCharacter()).map(([name, bytes]) => [name, new Uint8Array(bytes)]))
  assert.deepEqual(moduleIssues('character', 'test-friend', files), [])
  const { files: stored, entry } = await modulePublication('character', files, 1)
  const portrait = stored[0]!
  assert.match(portrait.key, /^modules\/characters\/[0-9a-f]{64}\.webp$/)
  assert.equal(portrait.type, 'image/webp')
  assert.equal(entry.key, entryKey('character', 'test-friend'))
  const value = JSON.parse(entry.value) as PublishedCharacter
  assert.deepEqual(value, { ...testCharacter(), portrait: `/r2/${portrait.key}`, model: null })
  assert.equal(JSON.parse((await publication({ ...testCharacter(), face: null })).entry.value).portrait, null)
  assert.equal(JSON.parse((await publication({ ...testCharacter(), adult: true })).entry.value).adult, true)

  files.set('character.json', new TextEncoder().encode(JSON.stringify({ ...testCharacter(), persona: `Write to ${['somebody', 'players.dev'].join('@')}` })))
  assert.deepEqual(moduleIssues('character', 'test-friend', files), ['character.json: holds an email address; remove it, because everybody could read it'])
  files.delete('portrait.webp')
  assert.deepEqual(moduleIssues('character', 'test-friend', files), [FOLDER])
})

const FOLDER = 'must hold exactly character.json, portrait.webp and, if there is a 3D model, model.glb'

test('a folder may also hold a 3D model, which has a size of its own and is published with the rest', async () => {
  const files = new Map(Object.entries({ ...sampleCharacter(), 'model.glb': pack(figureParts()) }).map(([name, bytes]) => [name, new Uint8Array(bytes)]))
  assert.deepEqual(moduleIssues('character', 'test-friend', files), [])
  const { files: stored, entry } = await modulePublication('character', files, 1)
  const model = stored[1]!
  assert.match(model.key, /^modules\/characters\/[0-9a-f]{64}\.glb$/)
  assert.deepEqual([model.name, model.type, JSON.parse(entry.value).model], ['model.glb', 'model/gltf-binary', `/r2/${model.key}`])

  const sizes = (model: number) => folderIssues('character', new Map([['character.json', 9], ['portrait.webp', 1_000_000], ['model.glb', model]]))
  assert.deepEqual(sizes(CHARACTER_MODEL.bytes), [])
  assert.deepEqual(sizes(CHARACTER_MODEL.bytes + 1), [`model.glb: is ${CHARACTER_MODEL.bytes + 1} bytes; the maximum is ${CHARACTER_MODEL.bytes}`])
  assert.deepEqual(folderIssues('character', new Map([['character.json', 9], ['portrait.webp', 9], ['room.glb', 9]])), [FOLDER])

  files.set('model.glb', new Uint8Array(pack({ ...figureParts(), gltf: { ...figureParts().gltf, asset: { version: '2.0', copyright: ['somebody', 'players.dev'].join('@') } } })))
  assert.deepEqual(moduleIssues('character', 'test-friend', files), ['model.glb: holds an email address; remove it, because everybody could read it'])
  files.set('model.glb', new Uint8Array(9))
  assert.match(moduleIssues('character', 'test-friend', files).join(), /^model\.glb: is not a glTF/)
})
