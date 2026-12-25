import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { digestOf, inspectBuild, inspectEnvironment, inspectFiles, inspectTarget, inspectTree, isPreviewOrigin, smoke } from './release.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const config = JSON.parse(readFileSync(`${root}deploy/preview/wrangler.json`, 'utf8'))
const commit = 'a'.repeat(40)

test('the committed target is the preview and no package script or workflow can publish it', () => {
  assert.deepEqual(inspectTarget(config), [])
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n')
  assert.deepEqual(files.filter((file) => /(^|\/)wrangler\.(jsonc?|toml)$/.test(file)), ['deploy/preview/wrangler.json'])
  // workflow.test.ts fixes every line of this one, so it cannot publish either.
  assert.deepEqual(files.filter((file) => file.startsWith('.github/')), ['.github/workflows/verify.yml'])
  const { scripts } = JSON.parse(readFileSync(`${root}package.json`, 'utf8')) as { scripts: Record<string, string> }
  for (const [name, script] of Object.entries(scripts)) assert.doesNotMatch(script, /wrangler|publish|\bpush\b/, name)
})

test('any other target is refused', () => {
  const wrong: Record<string, unknown>[] = [
    { name: 'some-other-worker' }, { name: 'anify-web' }, { name: 'anify-open-preview' }, { workers_dev: true }, { preview_urls: true }, { account_id: 'x' }, { route: 'example.com/*' },
    { routes: [{ pattern: 'example.com', custom_domain: true }] }, { env: { production: {} } }, { main: 'worker.js' }, { vars: { A: '1' } },
    { kv_namespaces: [] }, { r2_buckets: [] }, { d1_databases: [] }, { durable_objects: { bindings: [] } }, { services: [] }, { build: { command: 'x' } },
    { assets: { ...config.assets, directory: '../../' } }, { assets: { ...config.assets, binding: 'ASSETS' } }, { assets: undefined },
    { assets: { ...config.assets, not_found_handling: 'none' } }, { assets: { ...config.assets, not_found_handling: 'single-page-application' } },
  ]
  for (const change of wrong) {
    const problems = inspectTarget({ ...config, ...change })
    assert.equal(problems.length, 1, JSON.stringify(change))
    assert.match(problems[0]!, new RegExp(`"${Object.keys(change)[0]}"`))
  }
})

test('credentials, a renamed target and a build that is not the committed one are refused', () => {
  assert.deepEqual(inspectEnvironment(['PATH', 'HOME']), [])
  assert.equal(inspectEnvironment(['CLOUDFLARE_API_TOKEN', 'CF_API_KEY', 'WRANGLER_CI_OVERRIDE_NAME']).length, 3)
  const build = { version: '0.1.0', commit, dirty: false }
  assert.deepEqual(inspectBuild(build, commit), [])
  assert.equal(inspectBuild({ ...build, dirty: true }, commit).length, 1)
  assert.equal(inspectBuild({ ...build, commit: 'unknown' }, commit).length, 1)
  assert.equal(inspectBuild(build, 'b'.repeat(40)).length, 1)
})

test('a build with a file added, removed, changed or private is refused', () => {
  const wanted = { 'index.html': '1', 'version.json': '2' }
  assert.deepEqual(inspectFiles({ ...wanted }, wanted), [])
  assert.deepEqual(inspectFiles({ ...wanted, 'notes.txt': '3' }, wanted), ['build: notes.txt does not come from the commit'])
  assert.deepEqual(inspectFiles({ 'index.html': '1' }, wanted), ['build: version.json is missing'])
  assert.deepEqual(inspectFiles({ ...wanted, 'index.html': '3' }, wanted), ['build: index.html differs from the commit'])
  // Private names are refused even when they were committed.
  for (const name of ['.env', '.env.local', 'a/.dev.vars', '.npmrc', 'key.pem']) assert.equal(inspectFiles({ ...wanted, [name]: '3' }, { ...wanted, [name]: '3' }).length, 1, name)
  assert.notEqual(digestOf(wanted), digestOf({ ...wanted, 'index.html': '3' }))
})

test('anything in the working tree beyond the commit and known output is refused, also when git ignores it', () => {
  assert.deepEqual(inspectTree('!! node_modules/\n!! samples/verification-page/dist/\n!! samples/verification-page/node_modules/\n!! test-results/\n!! .DS_Store\n'), [])
  for (const line of ['!! .env', '!! .env.local', '!! deploy/preview/.dev.vars', '!! deploy/preview/.wrangler/', '!! samples/verification-page/public/.env', '?? notes.txt', ' M package.json', '!! node_modules']) {
    assert.equal(inspectTree(`${line}\n`).length, 1, line)
  }
})

test('only this machine and the preview address can be smoke tested', () => {
  for (const origin of ['http://127.0.0.1:4395', 'https://preview.anify.ai']) assert.ok(isPreviewOrigin(origin), origin)
  for (const origin of ['https://example.com', 'http://preview.anify.ai', 'https://anify.ai', 'https://www.preview.anify.ai', 'https://preview-anify.ai', 'https://previewxanify.ai',
    'https://preview.anify.ai.example.com', 'https://preview.anify.ai.', 'https://preview.anify.ai/', 'https://preview.anify.ai/path', 'https://preview.anify.ai?x', 'https://preview.anify.ai:443', 'https://preview.anify.ai:8443',
    ['https://someone:secret', 'preview.anify.ai'].join('@'), ['https://preview.anify.ai', 'example.com'].join('@'), 'https://PREVIEW.anify.ai', ' https://preview.anify.ai', 'https://preview.anify.ai\n',
    'https://anify-web-preview.someone.workers.dev', ['http://127.0.0.1:4395', 'localhost'].join('@'), 'http://localhost:4395', 'https://127.0.0.1:4395', 'http://127.0.0.1']) assert.ok(!isPreviewOrigin(origin), origin)
})

type Answer = { status: number; headers: Record<string, string>; body: string }

const page = '<meta name="robots" content="noindex" /><p>不含 AI，不含 UE</p><script type="module" crossorigin src="/assets/a.js"></script>'

/** A correct preview, with one answer changed at a time. */
async function smokeWith(change: (path: string, answer: Answer) => void): Promise<string[]> {
  const notFound = page.replace('a.js', 'b.js') + '<a href="/">home</a>'
  const redirects: Record<string, string> = { '/adventure': '/adventure/', '//example.com/': '/example.com/' }
  const bodies: Record<string, string> = { '/': page, '/adventure/': page, '/assets/b.js': '', '/assets/a.js': '', '/sw.js': '', '/version.json': JSON.stringify({ version: '0.1.0', commit, dirty: false }) }
  const server = createServer((request, response: ServerResponse) => {
    const path = request.url!
    const found = path in bodies
    const cache = ['/version.json', '/sw.js'].includes(path) ? 'no-store' : `public, max-age=0, must-revalidate${path.startsWith('/assets/') ? '' : ', no-transform'}`
    const answer: Answer = {
      status: path in redirects ? 307 : request.headers['if-none-match'] === '"1"' ? 304 : found ? 200 : 404,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "frame-ancestors 'none'",
        'Cache-Control': cache,
        ...(path === '/sw.js' ? { 'Content-Type': 'text/javascript; charset=utf-8' } : {}),
        ...(path in redirects ? { Location: redirects[path]! } : { ETag: '"1"' }),
      },
      body: path in redirects ? '' : bodies[path] ?? notFound,
    }
    change(path, answer)
    response.writeHead(answer.status, answer.headers).end(answer.status === 304 ? undefined : answer.body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    return await smoke(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, commit)
  } finally {
    server.closeAllConnections()
    server.close()
  }
}

/** What Cloudflare does to a page of a proxied domain with web analytics, unless the page forbids it: add a script and drop the ETag. */
function analytics(_path: string, answer: Answer) {
  if (!answer.body.includes('<script') || answer.headers['Cache-Control']?.includes('no-transform')) return
  if (answer.status === 304) answer.status = 200
  delete answer.headers.ETag
  answer.body += '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="{}"></script>'
}

test('analytics of the edge stay out of a page that forbids changes, and are named in one that does not', async () => {
  assert.deepEqual(await smokeWith(analytics), [])
  const problems = await smokeWith((path, answer) => {
    if (answer.headers['Cache-Control']) answer.headers['Cache-Control'] = answer.headers['Cache-Control'].replace(', no-transform', '')
    analytics(path, answer)
  })
  for (const path of ['/', '/adventure/', '/missing', '/login']) {
    for (const what of ['cache-control', 'etag', 'foreign scripts', 'status is']) assert.ok(problems.some((problem) => problem.startsWith(`${path}: ${what}`)), `${path} ${what} in ${JSON.stringify(problems)}`)
  }
})

test('the smoke test passes a correct preview and names what is wrong with any other', async () => {
  assert.deepEqual(await smokeWith(() => {}), [])
  const at = (wanted: string, edit: (answer: Answer) => void) => (path: string, answer: Answer) => { if (path === wanted) edit(answer) }
  const cases: [RegExp, (path: string, answer: Answer) => void][] = [
    [/^\/adventure\/: x-robots-tag/, at('/adventure/', ({ headers }) => { delete headers['X-Robots-Tag'] })],
    [/^\/: noindex in the page/, at('/', (answer) => { answer.body = answer.body.replace('noindex', 'all') })],
    [/^\/: label/, at('/', (answer) => { answer.body = answer.body.replace('不含 AI', '') })],
    [/^\/: cache-control/, at('/', ({ headers }) => { headers['Cache-Control'] = 'public, max-age=3600' })],
    [/^\/: cache-control/, at('/', ({ headers }) => { headers['Cache-Control'] = 'public, max-age=0, must-revalidate' })],
    [/^\/: etag/, at('/', ({ headers }) => { delete headers.ETag })],
    [/^\/: status is 200, not 304/, at('/', (answer) => { if (answer.status === 304) answer.status = 200 })],
    ...['<script src="https://example.com/a.js"></script>', "<SCRIPT defer src='//example.com/a.js'></SCRIPT>", '<script src="/cdn-cgi/a.js"></script>', '<script>1</script>', '<script data-src="/assets/a.js" src="https://example.com/a.js"></script>', '<script src="/assets/a.js">1</script>', '<script\nsrc=https://example.com/a.js></script>']
      .map((script): [RegExp, (path: string, answer: Answer) => void] => [/^\/adventure\/: foreign scripts/, at('/adventure/', (answer) => { answer.body += script })]),
    [/^\/version\.json: cache-control/, at('/version.json', ({ headers }) => { headers['Cache-Control'] = 'public, max-age=60' })],
    [/^\/sw\.js: status/, at('/sw.js', (answer) => { answer.status = 404 })],
    [/^\/sw\.js: cache-control/, at('/sw.js', ({ headers }) => { headers['Cache-Control'] = 'public, max-age=60' })],
    [/^\/sw\.js: content-type/, at('/sw.js', ({ headers }) => { headers['Content-Type'] = 'text/html' })],
    [/^\/assets\/missing\.js: cache-control/, at('/assets/missing.js', ({ headers }) => { headers['Cache-Control'] = 'public, max-age=31536000, immutable' })],
    [/^\/assets\/a\.js: status/, at('/assets/a.js', (answer) => { answer.status = 404 })],
    [/^\/missing: status/, at('/missing', (answer) => { answer.status = 200 })],
    ...['/login', '/register', '/auth/callback', '/api/', '/api/session', '/mcp'].map((path): [RegExp, (path: string, answer: Answer) => void] =>
      [new RegExp(`^${path}: status is 200, not 404`), at(path, (answer) => { answer.status = 200 })]),
    [/^\/: status is 302, not 200/, at('/', (answer) => { answer.status = 302; answer.headers.Location = 'https://example.com/' })],
    [/^\/login: status is 302, not 404/, at('/login', (answer) => { answer.status = 302; answer.headers.Location = '/' })],
    [/^\/login\?next=\S+: status is 302, not 404/, at('/login?next=https://example.com/', (answer) => { answer.status = 302; answer.headers.Location = 'https://example.com/' })],
    [/^\/login: the page for missing/, at('/login', (answer) => { answer.body = page })],
    [/^\/auth\/callback: the page for missing/, at('/auth/callback', (answer) => { answer.body += ' ' })],
    [/^\/mcp: location/, at('/mcp', ({ headers }) => { headers.Location = '/' })],
    [/^\/missing: link to the home page/, at('/missing', (answer) => { answer.body = page })],
    [/^\/missing: foreign scripts/, at('/missing', (answer) => { answer.body += '<script src="https://example.com/a.js"></script>' })],
    [/^\/missing: cache-control/, at('/missing', ({ headers }) => { delete headers['Cache-Control'] })],
    [/^\/assets\/b\.js: status/, at('/assets/b.js', (answer) => { answer.status = 404 })],
    [/^\/\/example\.com\/: location/, at('//example.com/', ({ headers }) => { headers.Location = '//example.com/' })],
    [/^\/adventure: location/, at('/adventure', ({ headers }) => { headers.Location = '//example.com/adventure/' })],
    [/^\/_headers: status/, at('/_headers', (answer) => { answer.status = 200 })],
    [/^\/adventure: location/, at('/adventure', ({ headers }) => { headers.Location = 'https://example.com/' })],
    [/^\/: set-cookie/, at('/', ({ headers }) => { headers['Set-Cookie'] = 'a=1' })],
    [/^\/: content-security-policy/, at('/', ({ headers }) => { delete headers['Content-Security-Policy'] })],
    [/^build: made from b/, at('/version.json', (answer) => { answer.body = answer.body.replaceAll('a'.repeat(40), 'b'.repeat(40)) })],
    [/^build: contains changes/, at('/version.json', (answer) => { answer.body = answer.body.replace('false', 'true') })],
    [/^smoke: /, at('/version.json', (answer) => { answer.body = 'broken' })],
  ]
  for (const [wanted, change] of cases) {
    const problems = await smokeWith(change)
    assert.ok(problems.some((problem) => wanted.test(problem)), `${wanted} in ${JSON.stringify(problems)}`)
  }
  assert.match((await smoke('https://example.com', commit))[0]!, /is not the preview/)
})
