import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseAdventure } from '@anify-open/core'
import { defineConfig, type Plugin } from 'vite'
import type { Version } from './src/version.ts'

const root = new URL('../../', import.meta.url)
const starter = new URL('samples/starter/adventure.json', root)

function currentVersion(): Version {
  const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { version: string }
  // A source archive inside someone else's repository must not report that repository's commit.
  if (!existsSync(new URL('.git', root))) return { version, commit: 'unknown', dirty: true }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const inputs = ['apps/web', 'packages', 'samples', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']
  let commit = 'unknown'
  try {
    commit = git('rev-parse', '--verify', '--quiet', 'HEAD')
  } catch {
    // A new repository has no commit yet.
  }
  return { version, commit, dirty: commit === 'unknown' || git('status', '--porcelain', '--', ...inputs) !== '' }
}

// An illegal sample must fail the build, not the player's page.
const checkedSample: Plugin = {
  name: 'checked-sample',
  buildStart() {
    this.addWatchFile(fileURLToPath(starter))
    parseAdventure(JSON.parse(readFileSync(starter, 'utf8')))
  },
}

const build = JSON.stringify(currentVersion())

const versionFile: Plugin = {
  name: 'version-file',
  configureServer(server) {
    server.middlewares.use('/version.json', (_request, response) => {
      response.setHeader('Content-Type', 'application/json').end(build)
    })
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: build })
  },
}

// The dev server injects inline styles, so only the built page carries the policy.
const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'",
    },
    injectTo: 'head-prepend',
  }],
}

export default defineConfig({
  // A missing file must be a 404, not the page.
  appType: 'mpa',
  build: {
    modulePreload: { polyfill: false },
    rolldownOptions: { input: ['index.html', 'adventure/index.html', '404.html'].map((page) => fileURLToPath(new URL(page, import.meta.url))) },
  },
  define: { __BUILD__: build },
  plugins: [checkedSample, versionFile, contentPolicy],
  preview: { host: '127.0.0.1', port: 4317, strictPort: true },
  server: { host: '127.0.0.1', port: 5317, strictPort: true },
})
