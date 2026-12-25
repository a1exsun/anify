import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8')
const manifest = JSON.parse(read('package.json')) as {
  engines: { node: string }; packageManager: string; devDependencies: Record<string, string>
}

test('the running Node is the pinned one', () => {
  assert.equal(process.versions.node, read('.node-version').trim())
  assert.equal(manifest.engines.node, process.versions.node)
  assert.match(manifest.packageManager, /^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/)
})

test('dependencies are exact and resolve inside this repository, not a parent folder', () => {
  const web = JSON.parse(read('apps/web/package.json')) as Record<'dependencies' | 'devDependencies', Record<string, string>>
  for (const [folder, name, range] of [
    ...Object.entries(manifest.devDependencies).map((entry) => ['', ...entry] as const),
    ...Object.entries({ ...web.dependencies, ...web.devDependencies }).map((entry) => ['apps/web/', ...entry] as const),
  ]) {
    // The product builds with rolldown-vite under the name vite.
    const version = range.replace('npm:rolldown-vite@', '')
    assert.match(version, /^\d+\.\d+\.\d+$/, name)
    const path = realpathSync(`${root}/${folder}node_modules/${name}/package.json`)
    assert.ok(path.startsWith(`${root}/node_modules/.pnpm/`), name)
    assert.equal((JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version, version, name)
  }
})

test('the services and Studio pin exact versions too', () => {
  // The job that runs this test does not install them.
  for (const path of ['apps/engine/package.json', 'apps/codex-shell/package.json', 'apps/studio/package.json']) {
    const { dependencies, devDependencies } = JSON.parse(read(path)) as Record<'dependencies' | 'devDependencies', Record<string, string>>
    for (const [name, version] of Object.entries({ ...dependencies, ...devDependencies })) assert.match(version, /^\d+\.\d+\.\d+$/, `${path} ${name}`)
  }
})

test('the lock file holds only registry packages with integrity', () => {
  const lock = read('pnpm-lock.yaml')
  const resolutions = lock.match(/resolution: \{.*\}/g) ?? []
  assert.ok(resolutions.length > 0)
  for (const line of resolutions) assert.match(line, /^resolution: \{integrity: sha512-[\w+/=]+\}$/)
})

test('the license is the official MITNC-1.0 text with only the copyright line changed', () => {
  const official = read('LICENSE').replace('Copyright (c) 2026 Anify contributors\n', 'Copyright (c) 2026 The Shop\n')
  const blob = createHash('sha1').update(`blob ${Buffer.byteLength(official)}\0${official}`).digest('hex')
  assert.equal(blob, '52c7eee9b8e8f71d992f3824ba33809580a2261d')
  for (const path of ['package.json', 'apps/web/package.json', 'apps/web/games/riichi/package.json', 'apps/engine/package.json', 'apps/codex-shell/package.json', 'packages/core/package.json', 'samples/starter/package.json', 'tools/e2e-overlay/package.json']) assert.equal(JSON.parse(read(path)).license, 'SEE LICENSE IN LICENSE')
})

test('the rules package stays pure and knows no sample or app', () => {
  const folder = 'packages/core/src'
  for (const name of readdirSync(`${root}/${folder}`).filter((file) => !file.endsWith('.test.ts'))) {
    const code = read(`${folder}/${name}`)
    for (const [, from] of code.matchAll(/from '([^']+)'/g)) assert.match(from!, /^\.\/[a-z]+\.ts$/, name)
    assert.doesNotMatch(code, /\b(import\(|Math\.random|Date|process|globalThis|window|document|localStorage|fetch|setTimeout)\b/, name)
  }
  assert.ok(!('dependencies' in JSON.parse(read('packages/core/package.json'))))
})
