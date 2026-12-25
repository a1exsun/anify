// Public hygiene: every tracked file has a recorded source, and neither the repository nor the build leaks private data.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** All that a folder entry may cover. Anything else, known or not, needs its own line, so new formats need no change here. */
const sourceText = /\.(ts|js|mjs|css|html|json|md)$/
const embedded = /data:[^,\s]{1,100};base64,/i
/** What Unreal Engine packs, cooks or generates, and the folders of the engine itself. */
const unreal = /(\.(pak|ucas|utoc|uexp|ubulk|uptnl)|(^|\/)(Engine\/(Binaries|Content|Plugins|Shaders|Source)|Binaries|DerivedDataCache|Intermediate|Saved)\/.*)$/i
const privateName = /(^|\/)(\.env[^/]*|\.dev\.vars[^/]*|\.npmrc|id_(rsa|ed25519)[^/]*|[^/]*\.(pem|key|p8|p12|pfx|keystore))$/i
const content: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['access key', /\b(AIza[\w-]{30,}|sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|npm_\w{30,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,})/],
  ['signed token', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./],
  ['email address', /[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i],
  ['local path', /(\/Users\/|(?<!\bapps)\/home\/|[A-Z]:\\Users\\)\w/],
  ['private address', /\b(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/],
]

export const isPrivateName = (path: string) => privateName.test(path)

export function sourceEntries(provenance: string): string[] {
  return [...provenance.matchAll(/^\| `([^`]+)` \|/gm)].map((match) => match[1]!)
}

/** The text of a file, or null when it is binary. */
function textOf(bytes: Buffer): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return /[\0-\x08\x0e-\x1f]/.test(text) ? null : text
  } catch {
    return null
  }
}

/** A pak file ends with its mark, an utoc file starts with one. An ucas file has none and needs its utoc. */
const isUnrealPackage = (bytes: Buffer) =>
  bytes.subarray(-256).includes(Buffer.from('e1126f5a', 'hex')) || bytes.subarray(0, 16).equals(Buffer.from('-==--==--==--==-'))

/** Refused whatever docs/provenance.md says, in the repository as in the build. */
export function inspectFile(path: string, bytes: Buffer): string[] {
  return [
    ...(isPrivateName(path) ? [`${path}: private file name`] : []),
    ...(unreal.test(path) || isUnrealPackage(bytes) ? [`${path}: packaged or engine content of Unreal Engine`] : []),
    ...(sourceText.test(path) && textOf(bytes) === null ? [`${path}: named as source text but binary`] : []),
  ]
}

export function inspectSource(path: string, bytes: Buffer, entries: string[]): string[] {
  const text = sourceText.test(path) ? textOf(bytes) : null
  const covered = text !== null && !embedded.test(text) && entries.some((entry) => entry.endsWith('/') && path.startsWith(entry))
  return [...inspectFile(path, bytes), ...(covered || entries.includes(path) ? [] : [`${path}: needs its own line in docs/provenance.md`])]
}

export function inspectText(path: string, text: string): string[] {
  return content.filter(([, pattern]) => pattern.test(text)).map(([label]) => `${path}: ${label}`)
}

/** Addresses that the libraries of apps/home carry as text: names of XML formats, links in messages and a licence line, and the router's stand-in for a page without an origin. Nothing is requested from them. */
const libraryAddresses = new Set([
  'http://www.w3.org/2000/svg', 'http://www.w3.org/1998/Math/MathML', 'http://www.w3.org/1999/xlink', 'http://www.w3.org/XML/1998/namespace',
  'https://react.dev/errors/', 'https://tailwindcss.com', 'http://localhost',
  'https://tanstack.com/router/v1/docs/framework/react/guide/not-found-errors#migrating-from-notfoundroute',
])

export function inspectBuild(path: string, text: string): string[] {
  const problems = inspectText(path, text)
  const addresses = text.match(/\b(https?|wss?):\/\/[^\s"'`)]*/gi) ?? []
  if (addresses.some((address) => !(path.startsWith('apps/home/dist/') && libraryAddresses.has(address)))) problems.push(`${path}: external address`)
  if (path.endsWith('.map') || /sourceMappingURL=/.test(text)) problems.push(`${path}: source map`)
  return problems
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const entries = sourceEntries(readFileSync(`${root}docs/provenance.md`, 'utf8'))
  const problems = tracked.filter((path) => existsSync(root + path)).flatMap((path) => {
    const bytes = readFileSync(root + path)
    return [...inspectSource(path, bytes, entries), ...inspectText(path, bytes.toString())]
  })
  if (tracked.length === 0) problems.push('no tracked files to inspect')
  const built = ['samples/verification-page/dist', 'apps/home/dist'].flatMap((folder) => readdirSync(root + folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
  for (const entry of built) {
    const path = `${entry.parentPath}/${entry.name}`.slice(root.length)
    const bytes = readFileSync(root + path)
    problems.push(...inspectFile(path, bytes), ...inspectBuild(path, bytes.toString()))
  }
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`Hygiene passed: ${tracked.length} tracked files, ${built.length} built files.`)
}

if (import.meta.main) main()
