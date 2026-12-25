// Public hygiene: no tracked file may carry a secret, a private file name, a path of someone's machine or a real address.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const privateName = /(^|\/)(\.env[^/]*|\.dev\.vars[^/]*|\.npmrc|id_(rsa|ed25519)[^/]*|[^/]*\.(pem|key|p8|p12|pfx|keystore))$/i
const content: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['access key', /\b(AIza[\w-]{30,}|sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|npm_\w{30,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,})/],
  ['signed token', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./],
  // /home/scenes is a route of the product's API.
  ['local path', /((?<![\w.-])\/(Users\/|home\/(?!scenes\b))|[A-Z]:\\Users\\)\w/],
]
const email = /[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}\b/gi
const placeholder = /@((.+\.)?example\.(com|net|org)|.+\.(example|test|invalid|local|localhost)|users\.noreply\.github\.com)$/i
/** Compressed bytes look like short addresses by chance, so a binary file must show a longer one. */
const emailInBinary = /[\w.+-]{4,}@[\w-]{4,}(?:\.[\w-]+)*\.(?:com|net|org|edu|io|ai|dev|app|work|cn|au)\b/gi

/** Harmless text that looks like a leak, allowed only in the files that need it. */
const containerHome = /\/home\/codex\b/g
const googleSigner = /securetoken@system\.gserviceaccount\.com/g
const allowed: Record<string, RegExp> = {
  'apps/codex-shell/Dockerfile': containerHome,
  'apps/codex-shell/scripts/bootstrap-codex-plugin.ts': containerHome,
  'apps/codex-shell/src/server/config.ts': containerHome,
  'apps/codex-shell/src/worker/env.ts': containerHome,
  'apps/codex-shell/src/worker/firebaseJwt.ts': googleSigner,
  'apps/codex-shell/tests/env.test.ts': /\/home\/codex\b|password@host\.docker\.internal/g,
  'apps/engine/tests/helpers/game-points-fixture.ts': googleSigner,
  'apps/engine/tests/helpers/local-engine.ts': googleSigner,
  'apps/engine/tests/mcp/engine-mcp.spec.ts': /sk-super[-]secret-provider-key|securetoken@system\.gserviceaccount\.com/g,
  'apps/engine/worker/auth.ts': googleSigner,
  // Part of a copyright line that has to stay as it is.
  'apps/studio/THIRD_PARTY_NOTICES.md': /thekashey@gmail\.com/g,
  'apps/studio/worker/auth.ts': googleSigner,
  // Part of a copyright line that has to stay as it is.
  'apps/web/src/components/ui/THIRD_PARTY_LICENSES.md': /team@latofonts\.com/g,
}

export function inspect(path: string, bytes: Buffer): string[] {
  const text = bytes.toString('latin1').replace(allowed[path] ?? /$^/, '')
  // The lock file quotes deprecation notices of npm packages, which name their authors.
  const addresses = path === 'pnpm-lock.yaml' ? [] : text.match(text.includes('\0') ? emailInBinary : email) ?? []
  return [
    ...(privateName.test(path) ? ['private file name'] : []),
    ...content.filter(([, pattern]) => pattern.test(text)).map(([label]) => label),
    ...(addresses.some((address) => !placeholder.test(address)) ? ['email address'] : []),
  ].map((label) => `${path}: ${label}`)
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const problems = tracked.filter((path) => existsSync(root + path)).flatMap((path) => inspect(path, readFileSync(root + path)))
  if (tracked.length === 0) problems.push('no tracked files to inspect')
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`Hygiene passed: ${tracked.length} tracked files.`)
}

if (import.meta.main) main()
