import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, globSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8')
const manifest = JSON.parse(read('package.json')) as {
  engines: { node: string }; packageManager: string; devDependencies: Record<string, string>
}
const catalog = Object.fromEntries([...read('pnpm-workspace.yaml').match(/^catalog:\n((?: {2}.+\n)+)/m)![1]!.matchAll(/^ {2}'?([^':]+)'?: (.+)$/gm)].map(([, name, version]) => [name, version!]))
const pinned = (name: string, range: string) => range === 'catalog:' ? catalog[name]! : range
/** The packages that an app takes from the registry, and not from this repository. */
const external = (...groups: (Record<string, string> | undefined)[]) => groups.flatMap((group) => Object.entries(group ?? {})).filter(([, range]) => range !== 'workspace:*')

test('the running Node is the pinned one', () => {
  assert.equal(process.versions.node, read('.node-version').trim())
  assert.equal(manifest.engines.node, process.versions.node)
  assert.match(manifest.packageManager, /^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/)
})

test('dependencies are exact and resolve inside this repository, not a parent folder', () => {
  const web = JSON.parse(read('apps/web/package.json')) as Record<'dependencies' | 'devDependencies', Record<string, string>>
  for (const [folder, name, range] of [
    ...Object.entries(manifest.devDependencies).map((entry) => ['', ...entry] as const),
    ...external(web.dependencies, web.devDependencies).map((entry) => ['apps/web/', ...entry] as const),
  ]) {
    const version = pinned(name, range)
    assert.match(version, /^\d+\.\d+\.\d+$/, name)
    const path = realpathSync(`${root}/${folder}node_modules/${name}/package.json`)
    assert.ok(path.startsWith(`${root}/node_modules/.pnpm/`), name)
    assert.equal((JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version, version, name)
  }
})

test('the services and Studio pin exact versions too', () => {
  // The job that runs this test does not install them.
  for (const path of ['apps/engine/package.json', 'apps/codex-shell/package.json', 'apps/studio/package.json', 'apps/ue/package.json', 'apps/billing/package.json', 'tools/local/package.json', 'packages/module-contract/package.json', 'packages/firebase-auth/package.json']) {
    const { dependencies, devDependencies } = JSON.parse(read(path)) as Partial<Record<'dependencies' | 'devDependencies', Record<string, string>>>
    for (const [name, version] of external(dependencies, devDependencies)) assert.match(pinned(name, version), /^\d+\.\d+\.\d+$/, `${path} ${name}`)
  }
})

test('an app that uses a package of this repository is deployed with it', () => {
  const users = readdirSync(`${root}/apps`).filter((app) => existsSync(`${root}/apps/${app}/package.json`) && /"workspace:\*"/.test(read(`apps/${app}/package.json`)))
  assert.ok(users.includes('engine') && users.includes('studio') && users.includes('web'))
  for (const app of users) {
    const workflow = read(`.github/workflows/deploy-${app}.yml`)
    assert.match(workflow, /^ {6}- packages\/\*\*$/m, app)
    // The dots also install what the package itself depends on.
    const { name } = JSON.parse(read(`apps/${app}/package.json`)) as { name: string }
    assert.ok(workflow.includes(`--filter '${name}...'`), app)
  }
})

test('Engine and Web take only types from the world format, so that zod stays out of what they ship', () => {
  // The mark of a trial, the limits of a character and the list of places are the exceptions, because their files need no other.
  for (const file of ['trial', 'character-limits', 'place']) assert.doesNotMatch(read(`packages/module-contract/src/${file}.ts`), /\bimport\b|\bfrom ['"]/)
  const users = execFileSync('git', ['grep', '-l', '@anify/module-contract', '--', 'apps/engine/src', 'apps/engine/worker', 'apps/web/src', 'apps/web/server', 'apps/web/worker'], { cwd: root, encoding: 'utf8' }).trim().split('\n')
  for (const path of users) for (const [statement] of read(path).matchAll(/^(?:import|export)\b[^'"]*['"]@anify\/module-contract(?!\/(?:trial|character-limits|place)['"])/gm)) assert.match(statement, /^(import|export) type /, path)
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
  for (const path of ['package.json', 'apps/web/package.json', 'apps/web/games/package.json', ...globSync('apps/web/games/*/package.json', { cwd: root }), 'apps/engine/package.json', 'apps/codex-shell/package.json', 'apps/studio/package.json', 'apps/ue/package.json', 'apps/billing/package.json', 'tools/local/package.json', 'packages/module-contract/package.json', 'packages/firebase-auth/package.json']) assert.equal(JSON.parse(read(path)).license, 'SEE LICENSE IN LICENSE')
})
