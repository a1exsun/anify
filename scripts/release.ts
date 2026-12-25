// Checks for the preview, without access to an account: "check" reads local files, "smoke" only sends GET requests.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { parseVersion, type Version } from '../samples/verification-page/src/version.ts'
import { isPrivateName } from './hygiene.ts'
import { buildSource, cloneHead, isolated, root } from './source.ts'

/** The Worker of the former preview. It keeps its address, so only versions are added and switched, never settings. */
export const worker = 'anify-web-preview'
const address = 'https://preview.anify.ai'

/** The whole target. Any other key, such as an account, a route or a binding, is refused. */
export const target: Record<string, unknown> = {
  name: worker,
  compatibility_date: '2026-12-01',
  workers_dev: false,
  preview_urls: false,
  send_metrics: false,
  assets: { directory: '../../samples/verification-page/dist', not_found_handling: '404-page' },
}

export function inspectTarget(config: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(target), ...Object.keys(config)])]
    .filter((key) => !isDeepStrictEqual(config[key], target[key]))
    .map((key) => `target: "${key}" must be ${key in target ? JSON.stringify(target[key]) : 'absent'}`)
}

/** These would sign wrangler in or silently rename the target. Only names are reported, never values. */
export function inspectEnvironment(names: string[]): string[] {
  return names.filter((name) => /^(CLOUDFLARE|CF|WRANGLER)_/.test(name)).map((name) => `environment: ${name} must not be set`)
}

export function inspectBuild(build: Version, head: string): string[] {
  return [
    ...(build.commit === head ? [] : [`build: made from ${build.commit}, not from ${head}`]),
    ...(build.dirty ? ['build: contains changes that are not committed'] : []),
  ]
}

/** Paths with their SHA-256. */
export type Files = Record<string, string>

export function listFiles(folder: string): Files {
  const files: Files = {}
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const path = join(entry.parentPath, entry.name)
    const name = path.slice(folder.length + 1)
    if (!entry.isFile()) throw new Error(`build: ${name} is not a plain file`)
    files[name] = createHash('sha256').update(readFileSync(path)).digest('hex')
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1))
}

/** The build must be exactly what the commit makes: nothing added, removed or changed, and nothing private. */
export function inspectFiles(found: Files, wanted: Files): string[] {
  return [...new Set([...Object.keys(wanted), ...Object.keys(found)])].flatMap((path) => [
    ...(isPrivateName(path) ? [`build: ${path} has a private file name`] : []),
    ...(!(path in wanted) ? [`build: ${path} does not come from the commit`] : !(path in found) ? [`build: ${path} is missing`]
      : found[path] !== wanted[path] ? [`build: ${path} differs from the commit`] : []),
  ])
}

/** Takes "git status --porcelain --ignored". Ignored files such as .env can steer the tools, so only known output is let through. */
export function inspectTree(status: string): string[] {
  return status.split('\n').filter((line) => line && !/^!! (.*\/)?(node_modules\/|dist\/|test-results\/|playwright-report\/|\.DS_Store)$/.test(line))
    .map((line) => `working tree: ${line.slice(3)} is not part of the commit`)
}

/** Names one exact release: this target with these files. */
export const digestOf = (files: Files) => createHash('sha256').update(JSON.stringify([target, Object.entries(files)])).digest('hex')

/** Builds HEAD again in the given folder and compares everything that decides what would be uploaded, and where. */
export function inspectRelease(folder: string): { problems: string[]; files: Files; dist: string } {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'))
  const dist = join(cloneHead(folder), 'samples/verification-page/dist')
  buildSource(folder)
  const files = listFiles(dist)
  return {
    problems: [
      ...inspectTarget(json('deploy/preview/wrangler.json')),
      ...inspectTree(git('status', '--porcelain', '--ignored')),
      ...inspectBuild(parseVersion(json('samples/verification-page/dist/version.json')), git('rev-parse', 'HEAD').trim()),
      ...inspectFiles(listFiles(join(root, 'samples/verification-page/dist')), files),
      ...(isolated(folder) ? [] : ['build: the test tool isolation check failed, see above']),
    ],
    files,
    dist,
  }
}

export function isPreviewOrigin(origin: string): boolean {
  return origin === address || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
}

export async function smoke(origin: string, commit: string): Promise<string[]> {
  if (!isPreviewOrigin(origin)) return [`smoke: ${origin} is not the preview`]
  const problems: string[] = []
  const expect = (path: string, what: string, found: unknown, wanted: unknown) => {
    if (found !== wanted) problems.push(`${path}: ${what} is ${JSON.stringify(found)}, not ${JSON.stringify(wanted)}`)
  }
  const get = async (path: string, status: number, cache: string | null, headers = {}) => {
    const response = await fetch(origin + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(8000) })
    expect(path, 'status', response.status, status)
    if (status !== 304) expect(path, 'cache-control', response.headers.get('cache-control'), cache)
    expect(path, 'x-robots-tag', response.headers.get('x-robots-tag'), 'noindex, nofollow')
    expect(path, 'x-content-type-options', response.headers.get('x-content-type-options'), 'nosniff')
    expect(path, 'referrer-policy', response.headers.get('referrer-policy'), 'no-referrer')
    expect(path, 'content-security-policy', response.headers.get('content-security-policy'), "frame-ancestors 'none'")
    expect(path, 'set-cookie', response.headers.get('set-cookie'), null)
    return response
  }
  const revalidated = 'public, max-age=0, must-revalidate'
  const untouched = `${revalidated}, no-transform`
  try {
    const assets = new Set<string>()
    const page = async (path: string, status: number) => {
      const response = await get(path, status, untouched)
      expect(path, 'etag present', response.headers.has('etag'), true)
      expect(path, 'location', response.headers.get('location'), null)
      const html = await response.text()
      expect(path, 'label', html.includes('不含 AI，不含 UE'), true)
      expect(path, 'noindex in the page', html.includes('<meta name="robots" content="noindex" />'), true)
      // The edge may add its own, such as web analytics. Only the scripts of the build belong here, and none is inline.
      expect(path, 'foreign scripts', html.replace(/<script type="module" crossorigin src="\/assets\/[^"]+"><\/script>/g, '').match(/<script[^>]*>/gi)?.join(' ') ?? '', '')
      for (const [, asset] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) assets.add(asset!)
      await get(path, 304, null, { 'If-None-Match': response.headers.get('etag') ?? '' })
      return html
    }
    for (const path of ['/', '/adventure/']) await page(path, 200)
    // Most of these are addresses of sign-in and services, as a former preview has them. All show the one page that says
    // so, never another one and never a redirect. The worker of that preview leaves /login and /register to this page.
    const missing = await page('/missing', 404)
    expect('/missing', 'link to the home page', missing.includes('<a href="/">'), true)
    for (const path of ['/_headers', '/login', '/login?next=https://example.com/', '/login/', '/register', '/auth/callback', '/api/', '/api/session', '/mcp']) {
      expect(path, 'the page for missing addresses', await page(path, 404) === missing, true)
    }
    await get('/assets/missing.js', 404, revalidated)
    expect('/', 'has assets', assets.size > 0, true)
    for (const path of assets) await get(path, 200, revalidated)
    // The second one would name another host if the slashes were kept.
    for (const [path, location] of [['/adventure', '/adventure/'], ['//example.com/', '/example.com/']] as const) {
      expect(path, 'location', (await get(path, 307, untouched)).headers.get('location'), location)
    }
    // Browsers with the worker of the former preview refuse any other type and would keep that worker.
    expect('/sw.js', 'content-type', (await get('/sw.js', 200, 'no-store')).headers.get('content-type')?.split(';')[0], 'text/javascript')
    problems.push(...inspectBuild(parseVersion(await (await get('/version.json', 200, 'no-store')).json()), commit))
  } catch (error) {
    problems.push(`smoke: ${error}`)
  }
  return problems
}

function check(): string[] {
  const environment = inspectEnvironment(Object.keys(process.env))
  if (environment.length > 0) return environment
  const folder = mkdtempSync(join(tmpdir(), 'anify-release-'))
  try {
    const { problems, files } = inspectRelease(folder)
    if (problems.length === 0) {
      console.log(`Target: ${worker}, static files only, no route or binding.`)
      for (const [path, hash] of Object.entries(files)) console.log(`  ${hash.slice(0, 16)}  ${path}`)
      console.log(`Release check passed. Nothing was published. Release: ${digestOf(files)}`)
    }
    return problems
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

async function main([command, origin, commit]: string[]) {
  let problems: string[]
  if (command === 'check') problems = check()
  else if (command === 'smoke' && origin && commit) {
    problems = await smoke(origin, commit)
    if (problems.length === 0) console.log(`Smoke passed: ${origin} serves ${commit}.`)
  } else throw new Error('usage: release.ts check | release.ts smoke <origin> <full commit>')
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
}

if (import.meta.main) await main(process.argv.slice(2))
