// Outside contributions run this workflow, so everything that decides its power is fixed here. Changing it takes both files.
// release.test.ts refuses a second one.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { root } from './source.ts'

const blocks = {
  events: 'on:\n  pull_request:\n  push:\n    branches: [dev, preview, main]\n',
  permissions: 'permissions:\n  contents: read\n',
  job: 'jobs:\n  verify:\n    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n    steps:\n',
  checkout: `      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
`,
  node: `      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .node-version
          package-manager-cache: false
`,
  install: '      - run: corepack pnpm install --frozen-lockfile --ignore-scripts\n',
  browsers: '      - run: node_modules/.bin/playwright install --with-deps webkit\n',
  verify: '      - run: node --run verify\n',
  release: '      - run: node --run release:check\n',
  artifact: `      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: github.event_name == 'push'
        with:
          name: starter-\${{ github.sha }}
          path: samples/verification-page/dist/
          if-no-files-found: error
          retention-days: 7
`,
}

/** Every block once and in this order, and nothing else but the name, comments and empty lines. */
function inspectWorkflow(text: string): string[] {
  let rest = `\n${text}`
  let last = -1
  const problems: string[] = []
  for (const [name, block] of Object.entries(blocks)) {
    const at = text.indexOf(block)
    if (at <= last) problems.push(`${name}: missing or out of place`)
    last = Math.max(last, at)
    rest = rest.replace(`\n${block}`, '\n')
  }
  return [...problems, ...rest.split('\n').filter((line) => !/^(name: \w+|\s*#.*|)$/.test(line)).map((line) => `not allowed: ${line.trim()}`)]
}

const workflow = readFileSync(join(root, '.github/workflows/verify.yml'), 'utf8')

test('the workflow verifies with read access and nothing more', () => {
  assert.deepEqual(inspectWorkflow(workflow), [])
})

test('any change of its events, power, machine, actions or checks is refused', () => {
  const changes: Record<string, [string, string]> = {
    'privileged event': ['  pull_request:\n', '  pull_request_target:\n'],
    'further event': ['  pull_request:\n', '  pull_request:\n  workflow_dispatch:\n'],
    'further branch': ['[dev, preview, main]', "[dev, preview, main, 'feat/**']"],
    'no event for outside contributions': ['  pull_request:\n', ''],
    'write access': ['contents: read', 'contents: write'],
    'further permission': ['  contents: read\n', '  contents: read\n  id-token: write\n'],
    'all permissions': ['permissions:\n  contents: read\n', 'permissions: write-all\n'],
    'default permissions': ['permissions:\n  contents: read\n', ''],
    'permission of the job': ['    steps:\n', '    permissions:\n      contents: write\n    steps:\n'],
    'own machine': ['runs-on: ubuntu-24.04', 'runs-on: self-hosted'],
    'kept credentials': ['persist-credentials: false', 'persist-credentials: true'],
    'credentials kept by default': ['        with:\n          persist-credentials: false\n', ''],
    'movable tag': ['@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1', '@v7'],
    'other commit': ['actions/setup-node@8', 'actions/setup-node@9'],
    'further action': ['      - run: node --run verify\n', '      - uses: actions/cache@v5\n      - run: node --run verify\n'],
    'cache': ['package-manager-cache: false', 'package-manager-cache: true'],
    'cache by default': ['          package-manager-cache: false\n', ''],
    'secret': ['    steps:\n', '    env:\n      TOKEN: ${{ secrets.TOKEN }}\n    steps:\n'],
    'environment': ['    steps:\n', '    environment: preview\n    steps:\n'],
    'deployment': ['      - run: node --run release:check\n', '      - run: node --run release:check\n      - run: node scripts/publish.ts upload\n'],
    'lifecycle scripts': [' --ignore-scripts', ''],
    'loose lock file': [' --frozen-lockfile', ''],
    'bare pnpm': ['corepack pnpm', 'pnpm'],
    'no verify': ['      - run: node --run verify\n', ''],
    'no release check': ['      - run: node --run release:check\n', ''],
    'artifact outside build': ['path: samples/verification-page/dist/', 'path: ./'],
    'artifact from PR': ["if: github.event_name == 'push'", 'if: always()'],
    'ignored failure': ['      - run: node --run verify\n', '      - run: node --run verify\n        continue-on-error: true\n'],
    'verify before install': ['    steps:\n', '    steps:\n      - run: node --run verify\n'],
  }
  for (const [name, [from, to]] of Object.entries(changes)) {
    assert.ok(workflow.includes(from), name)
    assert.notDeepEqual(inspectWorkflow(workflow.replace(from, to)), [], name)
  }
})
