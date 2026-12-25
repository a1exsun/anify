// Builds a commit away from the working tree, so that nothing ignored, untracked or set in the shell can get in.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js')

/** An empty home puts a login on this machine out of reach. With these settings wrangler looks nothing up on its own. */
export function cleanEnvironment(home: string) {
  // On an error wrangler asks the npm registry for a newer version, with no setting against it. A fresh cached answer stops that.
  mkdirSync(join(home, 'update-check'), { recursive: true })
  writeFileSync(join(home, 'update-check/wrangler-latest.json'), JSON.stringify({ latest: '0.0.0', lastUpdate: Date.now() }))
  return {
    PATH: process.env.PATH, HOME: home, TMPDIR: home,
    WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  }
}

/** Clones HEAD into folder/source, with an empty folder/home beside it. */
export function cloneHead(folder: string): string {
  const source = join(folder, 'source')
  const home = join(folder, 'home')
  execFileSync('git', ['clone', '--quiet', '--no-local', root, source], { env: cleanEnvironment(home) })
  symlinkSync(join(root, 'node_modules'), join(source, 'node_modules'))
  // The app must bundle the rules, the sample and the test tool of this copy, not those of the repository.
  const scope = join(source, 'samples/verification-page/node_modules/@anify-open')
  mkdirSync(scope, { recursive: true })
  symlinkSync(join(source, 'packages/core'), join(scope, 'core'))
  symlinkSync(join(source, 'samples/starter'), join(scope, 'starter'))
  symlinkSync(join(source, 'tools/e2e-overlay'), join(scope, 'e2e-overlay'))
  // Git ignores a folder of this name but not a link, which a commit in the copy would pick up.
  const packages = join(source, 'apps/home/node_modules')
  mkdirSync(packages)
  for (const entry of readdirSync(join(root, 'apps/home/node_modules'))) symlinkSync(join(root, 'apps/home/node_modules', entry), join(packages, entry))
  return source
}

export function buildSource(folder: string) {
  execFileSync('node_modules/.bin/vite', ['build', 'samples/verification-page', '--logLevel', 'error'],
    { cwd: join(folder, 'source'), env: cleanEnvironment(join(folder, 'home')), stdio: 'inherit' })
}

/** Looks for the overlay and the listed test models in that build, with the root build's own command. It prints what it found. */
export function isolated(folder: string): boolean {
  return spawnSync(process.execPath, ['--run', 'isolation'],
    { cwd: join(folder, 'source'), env: cleanEnvironment(join(folder, 'home')), stdio: 'inherit' }).status === 0
}
