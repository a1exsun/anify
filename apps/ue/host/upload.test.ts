import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

// The script runs in a copy of its folders, where a stand-in for Wrangler keeps the bucket in a folder. Nothing reaches R2.
const wranglerFor = (bucket: string) => `#!${process.execPath}
const { cpSync, mkdirSync, rmSync, writeFileSync } = require('node:fs'), { dirname, join } = require('node:path')
const [, , , , step, key, , file] = process.argv, kept = join(${JSON.stringify(bucket)}, key)
if (step === 'put') mkdirSync(dirname(kept), { recursive: true })
const busy = join(${JSON.stringify(bucket)}, 'busy'), slow = step === 'get' && key.endsWith('index.html')
if (slow) { writeFileSync(busy, ''); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300) }
cpSync(...(step === 'put' ? [file, kept] : [kept, file]))
if (slow) rmSync(busy)
`

test('a package names its committed sources, and an upload is read back and refused when a file is missing, cut or changed', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anify-ue-upload-'))
  t.after(() => rmSync(root, { recursive: true }))
  const stage = join(root, 'Saved/WebExport/Wasm')
  const scratch = join(root, 'tmp')
  for (const folder of ['host', 'node_modules/.bin', 'Saved/WebExport/Wasm/Paks', 'tmp']) mkdirSync(join(root, folder), { recursive: true })
  for (const file of ['release.ts', 'notices.ts']) cpSync(join(import.meta.dirname, file), join(root, 'host', file))
  const wrangler = join(root, 'node_modules/.bin/wrangler')
  writeFileSync(wrangler, wranglerFor(join(root, 'bucket')))
  chmodSync(wrangler, 0o755)
  writeFileSync(join(stage, 'index.html'), 'page')
  writeFileSync(join(stage, 'Paks/a.pak'), 'world')
  const step = (name: string) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'host/release.ts'), name], { encoding: 'utf8', env: { ...process.env, TMPDIR: scratch } })
    return `${status} ${stdout}${stderr}`
  }

  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@test.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root })
  const commit = () => { git('add', ...sources); git('commit', '-qm', 'x') }
  const sources = ['AnifyUE.uproject', 'Build', 'Config', 'Content', 'Source']
  for (const path of sources.slice(1)) mkdirSync(join(root, path))
  for (const path of ['AnifyUE.uproject', 'Build/page.js', 'Config/a.ini', 'Content/a.uasset', 'Source/a.cpp']) writeFileSync(join(root, path), 'a')
  git('init', '-q')
  commit()

  writeFileSync(join(root, 'Source/a.cpp'), 'b')
  assert.match(step('manifest'), /^1 [\s\S]*not committed:\nM Source\/a\.cpp/)
  commit()
  writeFileSync(join(root, 'Content/new.uasset'), 'a')
  assert.match(step('manifest'), /^1 [\s\S]*\?\? Content\/new\.uasset/)
  commit()
  assert.match(step('manifest'), /^0 /)
  assert.match(step('check'), /^0 /)
  writeFileSync(join(root, 'Config/a.ini'), 'b')
  commit()
  assert.match(step('check'), /^1 [\s\S]*is older than apps\/ue\/Config\. Run/)
  git('reset', '-q', '--hard', 'HEAD^')
  assert.match(step('upload'), /^0 [0-9a-f]{12}: 2 files in R2 match\./)
  const bucket = join(root, 'bucket/anify-ue-preview')
  const kept = join(bucket, readdirSync(bucket)[0]!, 'Paks/a.pak')
  for (const broken of ['worl', 'w0rld']) {
    writeFileSync(kept, broken)
    assert.match(step('verify'), /^1 [\s\S]*Paks\/a\.pak in R2 differs from release\.json/)
    assert.equal(existsSync(join(root, 'bucket/busy')), false, 'the slow download of the other file has ended')
  }
  rmSync(kept)
  assert.match(step('verify'), /^1 /)
  assert.deepEqual(readdirSync(scratch).filter((name) => name.startsWith('anify-ue-')), [])

  writeFileSync(join(stage, 'index.html'), 'other page')
  assert.match(step('upload'), /^1 [\s\S]*release\.json does not describe the package/)
  assert.equal(existsSync(kept), false)
  assert.match(step('unknown'), /^1 [\s\S]*Usage/)
})
