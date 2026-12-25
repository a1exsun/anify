import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { manifest } from './release.ts'

test('the version names the content of the package and nothing else', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'anify-ue-test-'))
  t.after(() => rm(folder, { recursive: true }))
  await assert.rejects(manifest(folder), /no web package/)
  await mkdir(join(folder, 'Paks'))
  await writeFile(join(folder, 'index.html'), 'abc')
  await writeFile(join(folder, 'Paks/a.pak'), '')
  const first = await manifest(folder)
  assert.deepEqual(first.files['index.html'], { size: 3, sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' })
  assert.deepEqual(Object.keys(first.files), ['Paks/a.pak', 'index.html'])
  assert.deepEqual(await manifest(folder), first)
  await writeFile(join(folder, 'Paks/a.pak'), 'x')
  assert.notEqual((await manifest(folder)).version, first.version)
})
