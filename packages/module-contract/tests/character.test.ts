import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyCharacter, type PublishedCharacter } from '../src/character.ts'
import { entryKey, moduleIssues, modulePublication } from '../src/modules.ts'
import { chatIssues, draftIssues, portraitIssues, publication, publicationIssues } from '../src/publish-character.ts'
import { jpeg, sampleCharacter, testCharacter, webp } from './sample.ts'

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

test('a portrait is a transparent WebP of a small size', () => {
  assert.deepEqual(portraitIssues(webp(600, 1536)), [])
  // The first bytes of what cwebp makes of a picture that is lossless with and without a transparent part, and of a lossy one.
  const [clear, opaque, lossy] = ['524946461a000000574542505650384c0d0000002f40811e10', '524946461a000000574542505650384c0d0000002f40811e00', '52494646260000005745425056503820180000003001009d012a41017b00'].map((hex) => Buffer.from(hex, 'hex')) as [Buffer, Buffer, Buffer]
  assert.deepEqual(portraitIssues(clear), [])
  for (const [bytes, issue] of [
    [opaque, 'has no transparent background'],
    [lossy, 'has no transparent background'],
    [webp(600, 900, false), 'has no transparent background'],
    [webp(600, 1537), 'is 1537 pixels high; the maximum is 1536'],
    [jpeg(600, 900), 'is a JPEG picture; it must be a WebP'],
    [Buffer.from('text'), 'is no picture; it must be a WebP'],
    [Buffer.concat([webp(600, 900), Buffer.alloc(1_000_000)]), 'is 1000030 bytes; the maximum is 1000000'],
  ] as const) assert.deepEqual(portraitIssues(bytes), [`portrait.webp: ${issue}`])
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
  assert.deepEqual(value, { ...testCharacter(), portrait: `/r2/${portrait.key}` })
  assert.equal(JSON.parse((await publication({ ...testCharacter(), face: null })).entry.value).portrait, null)

  files.set('character.json', new TextEncoder().encode(JSON.stringify({ ...testCharacter(), persona: `Write to ${['somebody', 'players.dev'].join('@')}` })))
  assert.deepEqual(moduleIssues('character', 'test-friend', files), ['character.json: holds an email address; remove it, because everybody could read it'])
  files.delete('portrait.webp')
  assert.deepEqual(moduleIssues('character', 'test-friend', files), ['must hold exactly character.json, portrait.webp'])
})
