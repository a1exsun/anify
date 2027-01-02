import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { changedModules, sharedApartments } from './check-modules.ts'

test('finds every room, world and character that a pull request adds or changes, whatever its files are called', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anify-check-modules-'))
  t.after(() => rmSync(root, { recursive: true }))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const write = (...paths: string[]) => {
    for (const path of paths) {
      mkdirSync(join(root, dirname(path)), { recursive: true })
      writeFileSync(join(root, path), String(Math.random()))
    }
  }
  const room = (id: string) => ['room.json', 'room.glb', 'preview.jpg'].map((name) => `rooms/${id}/${name}`)
  const commit = () => {
    git('add', '-A')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Change')
  }
  git('init', '-q', '-b', 'dev')
  write('README.md', 'rooms/LICENSE', ...room('old'), ...room('kept'), ...room('gone'))
  commit()
  const base = git('rev-parse', 'HEAD')
  /** What the merge of a branch with this change brings to dev. */
  const found = (change: () => void) => {
    git('checkout', '-q', '-B', 'change', base)
    change()
    commit()
    git('checkout', '-q', '-B', 'dev', base)
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'merge', '-q', '--no-ff', '-m', 'Merge', 'change')
    return Object.fromEntries(changedModules(root))
  }

  assert.deepEqual(found(() => write(...room('new'))), { 'rooms/new': true })
  assert.deepEqual(found(() => write('rooms/old/room.json')), { 'rooms/old': true })
  assert.deepEqual(found(() => rmSync(join(root, 'rooms/gone'), { recursive: true })), {})
  assert.deepEqual(found(() => write('rooms/old/room.glb', ...room('new'), 'README.md')), { 'rooms/new': true, 'rooms/old': true })
  assert.deepEqual(found(() => write('README.md', 'rooms/LICENSE', 'worlds/LICENSE', 'rooms/note.md')), {})
  assert.deepEqual(found(() => write('worlds/new/world.json', 'worlds/new/pictures/a.jpg', 'rooms/old/room.json', 'characters/new/character.json', 'characters/LICENSE')), { 'characters/new': true, 'rooms/old': true, 'worlds/new': true })
  assert.deepEqual(found(() => rmSync(join(root, 'rooms/old/preview.jpg'))), { 'rooms/old': true })
  assert.deepEqual(found(() => write(...room('my room'), 'rooms/old/two words\nrooms/kept/房间.md', 'rooms/line\nbreak/"a"', 'rooms/--write/x')), {
    'rooms/my room': true, 'rooms/old': true, 'rooms/line\nbreak': true, 'rooms/--write': true,
  })
  assert.deepEqual(found(() => {
    rmSync(join(root, 'rooms/old/room.json'))
    symlinkSync('../../README.md', join(root, 'rooms/old/room.json'))
  }), { 'rooms/old': false })
  assert.deepEqual(found(() => {
    write('worlds/new/world.json')
    chmodSync(join(root, 'worlds/new/world.json'), 0o755)
  }), { 'worlds/new': false })
})

test('names the rooms that have the same apartment, and no room of this repository does', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anify-check-modules-'))
  t.after(() => rmSync(root, { recursive: true }))
  const write = (id: string, text: string) => {
    mkdirSync(join(root, 'rooms', id), { recursive: true })
    writeFileSync(join(root, 'rooms', id, 'room.json'), text)
  }
  const at = (unit: number) => JSON.stringify({ place: { type: 'apartment', building: 'first', unit } })
  write('a', at(1101))
  write('b', at(1301))
  for (const [id, text] of Object.entries({ c: '{"place":{"type":"town"}}', d: '{"place":{"type":"town"}}', e: 'null', f: '{', g: '{}' })) write(id, text)
  writeFileSync(join(root, 'rooms/LICENSE'), '')
  assert.deepEqual(sharedApartments(root), [])
  write('b\n', at(1101))
  assert.deepEqual(sharedApartments(root), ['The apartment "first 1101" belongs to more than one room: "a", "b\\n"'])
  assert.deepEqual(sharedApartments(join(import.meta.dirname, '..')), [])
})
