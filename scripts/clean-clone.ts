// Clone the current commit into two new temporary folders. Each clone installs into its own store and verifies.
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('..', import.meta.url))

async function verifyClone([port, overlayPort, drillPort]: [number, number, number]): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), 'anify-open-'))
  const clone = join(folder, 'repo')
  const run = async (command: string, ...args: string[]) => (await execute(command, args, {
    cwd: clone, env: { ...process.env, ANIFY_E2E_PORT: String(port), ANIFY_OVERLAY_PORT: String(overlayPort), ANIFY_DRILL_PORT: String(drillPort) }, maxBuffer: 64 * 1024 * 1024,
  })).stdout
  try {
    await execute('git', ['clone', '--quiet', '--no-local', root, clone])
    await run('corepack', 'pnpm', 'install', '--frozen-lockfile', '--store-dir', join(folder, 'store'))
    await run('node_modules/.bin/commitlint', '--last')
    const output = await run(process.execPath, '--run', 'verify')
    await run(process.execPath, '--run', 'release:check')
    const changes = await run('git', 'status', '--porcelain')
    if (changes) throw new Error(`Verification changed the clone:\n${changes}`)
    const version = await run('cat', 'samples/verification-page/dist/version.json')
    return `${output}\nClean clone passed: ${version}`
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const results = await Promise.allSettled(([[4321, 4378, 4395], [4322, 4380, 4396]] as [number, number, number][]).map(verifyClone))
for (const result of results) {
  if (result.status === 'fulfilled') console.log(result.value)
  else {
    console.error(result.reason, result.reason.stdout ?? '')
    process.exitCode = 1
  }
}
