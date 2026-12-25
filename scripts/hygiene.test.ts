import assert from 'node:assert/strict'
import test from 'node:test'
import { inspect } from './hygiene.ts'

// Samples are joined here so that this file passes its own scan.
test('leaks are found without printing the value', () => {
  const samples = {
    'private key': ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'access key': 'AI' + 'za' + 'x'.repeat(35),
    'signed token': ['eyJ' + 'a'.repeat(12), 'eyJ' + 'b'.repeat(12), 'c'].join('.'),
    'email address': ['someone', 'mail.com'].join('@'),
    'local path': ['', 'Users', 'someone', 'file'].join('/'),
  }
  for (const [label, sample] of Object.entries(samples)) {
    assert.deepEqual(inspect('file', Buffer.from(`x ${sample} y`)), [`file: ${label}`])
    assert.deepEqual(inspect('image.png', Buffer.from(`\0 ${sample} \0`)), [`image.png: ${label}`])
  }
  const home = ['', 'home', 'someone'].join('/')
  for (const text of [home, `file://${home}`]) assert.deepEqual(inspect('file', Buffer.from(text)), ['file: local path'], text)
})

test('placeholders, versions and routes are not leaks', () => {
  for (const text of ['you@example.com', 'player@example.test', 'e2e@anify.local', '@types/node@24.19.5', 'apps/home/src', '/api/v1/home/scenes', "'/home/scenes'"]) {
    assert.deepEqual(inspect('file', Buffer.from(text)), [], text)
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
  assert.deepEqual(inspect('apps/web/file', Buffer.from(home)), ['apps/web/file: local path'])
})

test('private file names are refused', () => {
  for (const name of ['.env', 'apps/web/.env.preview', '.dev.vars', '.npmrc', 'server.pem']) assert.deepEqual(inspect(name, Buffer.from('')), [`${name}: private file name`])
})
