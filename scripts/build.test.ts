// Runs the real root build and release check on a copy of the working tree. The copy gets its own list, so no example name enters the app.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build, defaultClientConditions } from 'vite'
import models from '../samples/verification-page/src/e2e-models.ts'
import { cloneHead, root } from './source.ts'

const name = 'probe-7'
const label = '探针 七'
const LIST = 'samples/verification-page/src/e2e-models.ts'
const PAGE = 'samples/verification-page/src/main.ts'
const listed = `const models: Record<string, string> = ${JSON.stringify({ [name]: label })}\nexport default models\n`

const folder = mkdtempSync(join(tmpdir(), 'anify-build-'))
test.after(() => rmSync(folder, { recursive: true }))
const source = cloneHead(folder)
for (const path of execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)) {
  if (existsSync(join(root, path))) cpSync(join(root, path), join(source, path))
}
const page = readFileSync(join(source, PAGE), 'utf8')

/** Writes the list (null removes it) and adds code to the page, then runs the root build script. */
function rootBuild(list: string | null, code = '') {
  if (list === null) rmSync(join(source, LIST), { force: true })
  else writeFileSync(join(source, LIST), list)
  writeFileSync(join(source, PAGE), page + code)
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--run', 'build'], { cwd: source, encoding: 'utf8' })
  return { passed: status === 0, output: stdout + stderr }
}
const built = () => readdirSync(join(source, 'samples/verification-page/dist'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('\n')
const shown = (text: string) => `\ndocument.body.dataset.probe = ${JSON.stringify(text)}\n`
const mounted = `
import { mountOverlay } from '@anify-open/e2e-overlay'
import models from '#e2e-models'
mountOverlay({ gameWindow: window, gameOrigin: location.origin, focusTarget: document.body, models })
`

test('the app as it is passes the root build', () => {
  const { passed, output } = rootBuild(readFileSync(join(root, LIST), 'utf8'))
  assert.ok(passed, output)
})

test('the root build refuses a single name or label of the list, and says which', () => {
  for (const word of [name, label]) {
    const { passed, output } = rootBuild(listed, shown(word))
    assert.equal(passed, false, word)
    assert.match(output, new RegExp(`E2E overlay found in:\\n.*\\(${word}\\)`))
  }
})

test('the root build leaves ordinary models alone', () => {
  const { passed, output } = rootBuild(listed, shown(`default hero ${name}1 big-${name} 探针`))
  assert.ok(passed, output)
  assert.match(output, /test models checked: 1/)
})

test('the root build stops at a missing or damaged list', () => {
  for (const list of [null, '', 'export default {', 'export const models = {}', 'export default null', "export default ['fox']",
    "export default 'fox'", "export default { Fox: 'Fox' }", "export default { fox: '' }", "export default { default: 'Fox' }"]) {
    const { passed, output } = rootBuild(list)
    assert.equal(passed, false, String(list))
    assert.match(output, /e2e-models|bad model list/, String(list))
  }
})

test('the explicit test build takes the same list, which the root build keeps out of the page', async () => {
  const { passed, output } = rootBuild(listed, mounted)
  assert.ok(passed, output)
  assert.doesNotMatch(built(), new RegExp(`${name}|${label}|anify\\.e2e\\.`))
  await build({ root: join(source, 'samples/verification-page'), logLevel: 'error', resolve: { conditions: ['anify-e2e', ...defaultClientConditions] } })
  for (const word of [name, label, 'anify.e2e.']) assert.ok(built().includes(word), word)
})

/** Commits the list (null removes it) and the page with added code, builds with Vite alone and runs the release check, as if the root build had been skipped. */
function releaseCheck(list: string | null, code = '') {
  if (list === null) rmSync(join(source, LIST), { force: true })
  else writeFileSync(join(source, LIST), list)
  writeFileSync(join(source, PAGE), page + code)
  const run = (command: string, ...args: string[]) => spawnSync(command, args, { cwd: source, encoding: 'utf8' })
  assert.equal(run('git', 'add', '-A').status, 0)
  const committed = run('git', '-c', 'user.name=test', '-c', 'user.email=test@localhost', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '-m', 'test')
  assert.equal(committed.status, 0, committed.stderr)
  assert.equal(run('node_modules/.bin/vite', 'build', 'samples/verification-page').status, 0)
  const { status, stdout, stderr } = run(process.execPath, '--run', 'release:check')
  return { passed: status === 0, output: stdout + stderr }
}

test('the release check on its own refuses a leaked test model and a missing list, and says how many models it looked for', () => {
  // Git ignores the folder node_modules but not the link that cloneHead makes, and the release check refuses unknown files.
  const modules = join(source, 'node_modules')
  rmSync(modules)
  mkdirSync(modules)
  for (const entry of readdirSync(join(root, 'node_modules'))) symlinkSync(join(root, 'node_modules', entry), join(modules, entry))

  const none = releaseCheck(readFileSync(join(root, LIST), 'utf8'))
  assert.ok(none.passed, none.output)
  const count = Object.keys(models).length
  assert.match(none.output, new RegExp(`test models checked: ${count}\\n`))
  const kept = releaseCheck(listed, mounted)
  assert.ok(kept.passed, kept.output)
  assert.match(kept.output, /test models checked: 1\n/)
  for (const word of [name, label]) {
    const { passed, output } = releaseCheck(listed, shown(word))
    assert.equal(passed, false, word)
    assert.match(output, new RegExp(`E2E overlay found in:\\n.*\\(${word}\\)`))
    assert.doesNotMatch(output, /Release: /)
  }
  const missing = releaseCheck(null)
  assert.equal(missing.passed, false)
  assert.match(missing.output, /ERR_MODULE_NOT_FOUND/)
  assert.doesNotMatch(missing.output, /Release: /)
})
