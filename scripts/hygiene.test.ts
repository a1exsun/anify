import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectBuild, inspectFile, inspectSource, inspectText, sourceEntries } from './hygiene.ts'

const entries = sourceEntries('| `README.md` | new |\n| `samples/verification-page/` | new |\n| `samples/verification-page/logo.svg` | drawn |\n')

const text = Buffer.from('export {}\n')
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const pak = Buffer.concat([Buffer.alloc(400), Buffer.from('e1126f5a', 'hex'), Buffer.alloc(200)])
const problems = (path: string, bytes = text, listed = entries) => inspectSource(path, bytes, listed).map((problem) => problem.slice(path.length + 2))
const unlisted = 'needs its own line in docs/provenance.md'
const unreal = 'packaged or engine content of Unreal Engine'

test('a folder entry covers source text and nothing else', () => {
  for (const path of ['README.md', 'samples/verification-page/src/main.ts', 'samples/verification-page/logo.svg']) assert.deepEqual(problems(path), [], path)
  for (const name of ['hero.png', 'HERO.PNG', 'sky.hdr', 'art.psd', 'a.data', 'a.js.gz', 'Game.uproject', 'DefaultEngine.ini', 'a.unknown', 'noSuffix', 'main.TS']) {
    assert.deepEqual(problems(`samples/verification-page/${name}`), [unlisted], name)
    assert.deepEqual(problems(`samples/verification-page/${name}`, text, [`samples/verification-page/${name}`]), [], name)
  }
  for (const path of ['tools/new.ts', 'Apps/Web/main.ts']) assert.deepEqual(problems(path), [unlisted], path)
  const image = Buffer.from(`a { background: url(data:image/svg+xml;charset=utf-8;${'base64'},iVBORw0KGgo=) }`)
  assert.deepEqual(problems('samples/verification-page/a.css', image), [unlisted])
})

test('a binary with the name of source text is refused even when listed', () => {
  for (const bytes of [png, pak.subarray(0, 100), Buffer.from('ÿ', 'latin1')]) {
    assert.ok(problems('samples/verification-page/a.ts', bytes).includes('named as source text but binary'))
    assert.deepEqual(problems('a.json', bytes, ['a.json']), ['named as source text but binary'])
  }
})

test('packaged and engine content is refused even when listed or renamed', () => {
  const paths = ['Game.pak', 'GAME.PAK', 'a.ucas', 'a.utoc', 'a.uexp', 'a.ubulk', 'ue/Engine/Content/Cube.uasset', 'ue/engine/plugins/a.ini', 'game/Saved/Cooked/a.uasset', 'game/intermediate/a.bin']
  for (const path of paths) assert.deepEqual(problems(path, text, [path]), [unreal], path)
  for (const bytes of [pak, Buffer.from('-==--==--==--==-\0')]) assert.deepEqual(problems('level.bin', bytes, ['level.bin']), [unreal])
  assert.deepEqual(problems('game/Content/Level.umap', png, ['game/Content/Level.umap']), [], 'own content can be listed')
  assert.deepEqual(inspectFile('dist/level.bin', pak), [`dist/level.bin: ${unreal}`])
})

test('private file names are refused even when listed', () => {
  for (const name of ['.env', '.env.preview', '.npmrc', 'server.pem']) assert.deepEqual(problems(name, text, [name]), ['private file name'])
})

// Samples are joined here so that this file passes its own scan.
test('leaks are found without printing the value', () => {
  const samples = {
    'private key': ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'access key': 'AI' + 'za' + 'x'.repeat(35),
    'signed token': ['eyJ' + 'a'.repeat(12), 'eyJ' + 'b'.repeat(12), 'c'].join('.'),
    'email address': ['someone', 'mail.example'].join('@'),
    'local path': ['', 'Users', 'someone', 'file'].join('/'),
    'private address': ['192', '168', '1', '2'].join('.'),
  }
  for (const [label, sample] of Object.entries(samples)) assert.deepEqual(inspectText('file', `x ${sample} y`), [`file: ${label}`])
  assert.deepEqual(inspectText('file', '@types/node@24.19.5 on 127.0.0.1'), [])
})

test('the build may not name external addresses or ship source maps', () => {
  assert.equal(inspectBuild('app.js', 'fetch("/version.json")').length, 0)
  assert.equal(inspectBuild('app.js', 'fetch("https://outside.invalid")').length, 1)
  assert.equal(inspectBuild('app.js', '//# sourceMappingURL=app.js.map').length, 1)
  // Known texts of libraries pass in the app that has libraries, and any other address is still found beside them.
  const known = '"http://www.w3.org/2000/svg" "https://react.dev/errors/"'
  assert.equal(inspectBuild('apps/home/dist/app.js', known).length, 0)
  assert.equal(inspectBuild('samples/verification-page/dist/app.js', known).length, 1)
  for (const other of ['https://outside.invalid', 'https://react.dev/errors/1', 'http://localhost:3000', 'wss://react.dev']) assert.equal(inspectBuild('apps/home/dist/app.js', `${known} "${other}"`).length, 1, other)
})

test('the folder apps/home is not a home folder', () => {
  const home = ['', 'home', 'someone'].join('/')
  assert.deepEqual(inspectText('a.md', `apps${home}`), [])
  for (const text of [home, `file://${home}`, `/mnt${home}`]) assert.deepEqual(inspectText('a.md', text), ['a.md: local path'], text)
})
