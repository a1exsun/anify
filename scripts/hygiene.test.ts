import assert from 'node:assert/strict'
import test from 'node:test'
import { inspect, officialWorld } from './hygiene.ts'

// Samples are joined here so that this file passes its own scan.
test('leaks are found without printing the value', () => {
  const samples = {
    'private key': ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'access key': 'AI' + 'za' + 'x'.repeat(35),
    'signed token': ['eyJ' + 'a'.repeat(12), 'eyJ' + 'b'.repeat(12), 'c'].join('.'),
    'secret value': 'API_TOKEN=' + 'aB3-dE6_'.repeat(5),
    'resource id': `"database_id": "${['3f2b8c1e', '5d4a', '4f6b', '9a7c', '1e2d3c4b5a69'].join('-')}"`,
    'private address': ['192', '168', '1', '20'].join('.'),
    'email address': ['someone', 'mail.com'].join('@'),
    'local path': ['', 'Users', 'someone', 'file'].join('/'),
  }
  for (const [label, sample] of Object.entries(samples)) {
    assert.deepEqual(inspect('file.md', Buffer.from(`x ${sample} y`)), [`file.md: ${label}`])
    assert.deepEqual(inspect('image.png', Buffer.from(`\0 ${sample} \0`)), [`image.png: ${label}`])
  }
  assert.deepEqual(inspect('file.md', Buffer.from('MEDIA_SIGNING_KEY=' + '9f8e7d6c'.repeat(4))), ['file.md: secret value'])
  assert.deepEqual(inspect('file.md', Buffer.from(`"id": "${'9f8e7d6c'.repeat(4)}"`)), ['file.md: resource id'])
  const home = ['', 'home', 'someone'].join('/')
  for (const text of [home, `file://${home}`]) assert.deepEqual(inspect('file.md', Buffer.from(text)), ['file.md: local path'], text)
})

test('host.adult may only be its placeholder', () => {
  const document = (content: string) => JSON.stringify([{ id: 'host.adult', title: 'host.adult', content }], null, 2)
  const placeholder = 'Placeholder. The real text is only in the KV of an installation.'
  for (const wrap of [String, JSON.stringify]) {
    assert.deepEqual(inspect('a.json', Buffer.from(wrap(document(placeholder)))), [])
    for (const text of ['Another text.', `${placeholder} More.`]) assert.deepEqual(inspect('a.json', Buffer.from(wrap(document(text)))), ['a.json: text of host.adult'])
  }
})

test('placeholders, versions and routes are not leaks', () => {
  for (const text of ['10.0.0 and 1.10.2.3.4', 'token = "internal-test-token-0123456789abcdef"', 'const token = readTokenFromTheRequest', 'token = readFirebaseIdTokenV2FromHeader(request)', '"database_id": "00000000-0000-0000-0000-000000000000"', 'git@github.com:owner/repo.git', './logo@2x.png', 'you@example.com', 'player@example.test', 'e2e@anify.local', '@types/node@24.19.5', 'apps/home/src']) {
    assert.deepEqual(inspect('file.md', Buffer.from(text)), [], text)
  }
  assert.deepEqual(inspect('image.png', Buffer.from(`\0 ${['q', 'Zx.cn'].join('@')} \0`)), [], 'chance bytes of a compressed image')
})

test('only the address check is waived for the lock file', () => {
  const lock = `${['author', 'mail.com'].join('@')} ${'AI' + 'za' + 'x'.repeat(35)}`
  assert.deepEqual(inspect('pnpm-lock.yaml', Buffer.from(lock)), ['pnpm-lock.yaml: access key'])
})

test('an allowed text is allowed only in its own file, and nothing else is there', () => {
  const home = ['', 'home', 'codex'].join('/')
  const path = 'apps/codex-shell/Dockerfile'
  assert.deepEqual(inspect(path, Buffer.from(`ENV HOME=${home}`)), [])
  assert.deepEqual(inspect(path, Buffer.from(`${home} ${['', 'home', 'someone'].join('/')}`)), [`${path}: local path`])
  assert.deepEqual(inspect('apps/web/file.ts', Buffer.from(home)), ['apps/web/file.ts: local path'])
})

test('private file names are refused', () => {
  for (const name of ['.env', 'apps/web/.env.preview', '.dev.vars', '.npmrc', 'server.pem']) assert.deepEqual(inspect(name, Buffer.from('')), [`${name}: private file name`])
})

test('large files and types that have no place here are refused, but a file in LFS counts as its pointer', () => {
  for (const name of ['.DS_Store', 'backup.sqlite', 'export.zip', 'debug.log', 'notes']) assert.deepEqual(inspect(name, Buffer.from('')), [`${name}: file type is not in the list fileType of scripts/hygiene.ts`])
  assert.deepEqual(inspect('a.png', Buffer.alloc(2_000_001)), ['a.png: large file'])
  assert.deepEqual(inspect('a.uasset', Buffer.alloc(2_000_001), 130), [])
  // The model of a room has the limit of the room format.
  assert.deepEqual(inspect('rooms/attic/room.glb', Buffer.alloc(0), 3 * 1024 * 1024), [])
  assert.deepEqual(inspect('characters/keeper/model.glb', Buffer.alloc(0), 8 * 1024 * 1024), [])
  for (const [path, size] of [['rooms/attic/room.glb', 3 * 1024 * 1024 + 1], ['characters/keeper/model.glb', 8 * 1024 * 1024 + 1], ['characters/keeper/portrait.webp', 2_000_001], ['rooms/attic/preview.jpg', 2_000_001], ['rooms/attic/more/room.glb', 2_000_001], ['apps/rooms/attic/room.glb', 2_000_001]] as const) assert.deepEqual(inspect(path, Buffer.alloc(0), size), [`${path}: large file`])
})

test('a file without spaces is scanned once and not once per character', () => {
  const start = performance.now()
  assert.deepEqual(inspect('a.json', Buffer.alloc(200_000, 'x')), [])
  assert.ok(performance.now() - start < 1_000)
})

test('code that runs names nothing of the official world, in its text or in its path', () => {
  const found = (path: string, text = '') => officialWorld(path, Buffer.from(text)).map((line) => line.split(': ').at(-1))
  assert.deepEqual(found('apps/web/src/a.ts', "'Anthromyth', campaignZero, Campaign 0, '六重界域', Lyra, 'anify-lynn'"), ['anthromyth', 'campaignzero', 'campaign 0', '六重界域', 'lyra', 'lynn'])
  assert.deepEqual(found('apps/web/public/worlds/anthromyth/cover.png', '\0'), ['anthromyth'])
  for (const path of ['apps/web/tests/a.test.ts', 'apps/web/e2e/fixtures/a.ts', 'apps/engine/README.md', 'worlds/a/world.json', 'scripts/a.ts']) assert.deepEqual(found(path, 'anthromyth'), [], path)
  assert.deepEqual(found('apps/engine/src/a.ts', 'campaign, prologue, mythology, pyrotechnics, flynn'), [])
})

test('the pictures of the three characters may name them, and nothing else of their world', () => {
  const found = (path: string, text: string) => officialWorld(path, Buffer.from(text)).length
  assert.equal(found('apps/studio/shared/gallery.ts', '"lynn", "Lyra Oravia"'), 0)
  assert.equal(found('apps/studio/shared/gallery.ts', 'anthromyth'), 1)
  assert.equal(found('apps/codex-shell/src/core/shellCore.ts', '"lynn"'), 1)
  assert.equal(found('apps/engine/prompts/documents.json', '"content": "---\\nname: anify-gm-adventure\\nLyra of the Yingji Sect"'), 2)
})
