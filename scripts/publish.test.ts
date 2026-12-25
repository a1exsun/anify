// Runs the pinned wrangler against a stand-in for the API on this machine. It proves what is asked for, not what the cloud allows.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { inspectAccess, publish, type Access } from './publish.ts'
import { digestOf, listFiles, target, worker } from './release.ts'
import { cleanEnvironment, wrangler } from './source.ts'

const account = '0'.repeat(32)
const token = 'not-a-real-token-0000'
/** Made up, like everything here. */
const own = ['cf:service=example-app', 'cf:environment=example']
const scripts = `/accounts/${account}/workers/scripts/${worker}`

/** Files are sent with a token that the API gave out for this one upload. */
const session = `${Buffer.from('{}').toString('base64url')}.${Buffer.from('{"exp":4102444800}').toString('base64url')}.x`

type Fault = 'refused' | 'lost answer' | 'then unreadable' | 'late' | 'late and lost answer'

/** Knows one Worker and, like a token for only that Worker, refuses everything else. */
async function standIn(t: TestContext, first?: Fault, owner: { id?: string; labels?: unknown; status?: number; race?: (labels: unknown) => unknown; lost?: boolean } = {}) {
  let fault = first
  const requests: string[] = []
  const outside: string[] = []
  const sent: string[] = []
  let form = ''
  const versions: string[] = [randomUUID(), randomUUID()]
  let live = versions[0]!
  let broken = false
  /** The labels of the Worker as a whole, not of a version. */
  let labels = 'labels' in owner ? owner.labels : own
  /** What reads go on to show when the API is slow to show a change. */
  let old: { versions: string[]; live: string } | null = null
  const time = new Date(0).toISOString()
  const version = (id: string) => ({
    id, number: versions.indexOf(id) + 1, metadata: { created_on: time, modified_on: time, source: 'wrangler', author_email: '', author_id: '' }, annotations: {},
    resources: { bindings: [], script: { etag: '', handlers: [], last_deployed_from: 'wrangler' }, script_runtime: { compatibility_date: target.compatibility_date, usage_model: 'standard' } }, startup_time_ms: 1,
  })
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk) => chunks.push(chunk)).on('end', () => {
      const body = Buffer.concat(chunks).toString()
      const { pathname } = new URL(request.url!, 'http://127.0.0.1')
      const path = pathname.replace('/client/v4', '')
      const call = `${request.method} ${path}`
      requests.push(call)
      const send = (status: number, result: unknown) => response.writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify({ success: status < 400, errors: status < 400 ? [] : [{ code: 10000, message: 'Refused' }], messages: [], result }))
      const known = [scripts, `/accounts/${account}/workers/services/${worker}`].some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
      if (path === `/accounts/${account}/workers/assets/upload` && request.headers.authorization === `Bearer ${session}`) return send(201, { jwt: session })
      if (!known || request.headers.authorization !== `Bearer ${token}`) {
        outside.push(call)
        return send(403, null)
      }
      if (broken) return send(500, null)
      const change = (apply: () => unknown) => {
        if (fault === 'refused') return send(403, null)
        if (fault?.startsWith('late')) old = { versions: [...versions], live }
        else old = null
        const result = apply()
        broken = fault === 'then unreadable'
        return fault && fault !== 'late' ? send(400, null) : send(200, result)
      }
      if (call === `PATCH ${scripts}/script-settings`) {
        labels = JSON.parse(body).tags
        return send(200, {})
      }
      if (path.includes('/services/')) return send(owner.lost && versions.length > 2 ? 500 : owner.status ?? 200, { id: owner.id ?? worker, default_environment: { environment: 'production', script: { id: worker, tag: '', tags: labels, last_deployed_from: 'wrangler', modified_on: time } }, environments: [] })
      if (path === `${scripts}/assets-upload-session`) {
        const manifest = JSON.parse(body).manifest as Record<string, { hash: string }>
        sent.push(...Object.keys(manifest))
        return send(200, { jwt: session, buckets: [[...new Set(Object.values(manifest).map(({ hash }) => hash))]] })
      }
      if (call === `POST ${scripts}/versions`) return change(() => { form = body; if (owner.race) labels = owner.race(labels); versions.push(randomUUID()); return version(versions.at(-1)!) })
      if (path === `${scripts}/versions`) return send(200, { items: (old?.versions ?? versions).map(version) })
      if (path.startsWith(`${scripts}/versions/`)) return send(200, version(path.split('/').at(-1)!))
      if (call === `POST ${scripts}/deployments`) return change(() => { live = JSON.parse(body).versions[0].version_id; return { id: randomUUID() } })
      if (path === `${scripts}/deployments`) return send(200, { deployments: [{ id: randomUUID(), source: 'wrangler', strategy: 'percentage', author_email: '', created_on: time, annotations: {}, versions: [{ version_id: old?.live ?? live, percentage: 100 }] }] })
      return send(200, {})
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); server.close() })
  const access: Access = { account, token, api: `http://127.0.0.1:${(server.address() as AddressInfo).port}/client/v4` }
  return { access, requests, outside, versions, sent, next: (value?: Fault) => { fault = value }, form: () => form, labels: () => labels, live: () => live, writes: () => requests.filter((call) => !call.startsWith('GET ')) }
}

/** A release of three files, in place of building the commit again. */
function release(folder: string) {
  const dist = join(folder, 'built')
  mkdirSync(join(dist, 'assets'), { recursive: true })
  for (const [path, text] of [['index.html', 'page'], ['assets/app.js', 'script'], ['_headers', '/*\n  X-Robots-Tag: noindex\n']] as const) writeFileSync(join(dist, path), text)
  return { problems: [] as string[], files: listFiles(dist), dist }
}

function temporary(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'anify-publish-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

test('upload sends exactly the checked files as one new version and leaves the live one alone', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  const { access, outside, versions, sent, form, labels, live, writes } = await standIn(t)
  const { ok, message } = await publish('upload', digest, access, release)
  assert.ok(ok, message)
  assert.equal(versions.length, 3)
  assert.ok(message.includes(versions[2]!))
  assert.equal(live(), versions[0])
  assert.deepEqual(labels(), own)
  assert.deepEqual(sent.sort(), ['/assets/app.js', '/index.html'])
  assert.match(form(), /X-Robots-Tag: noindex/)
  // No code, binding, secret, address or setting of the former preview is carried over or sent.
  const metadata = JSON.parse(form().match(/name="metadata"\r\n\r\n(.*)\r\n/)![1]!) as { assets: { config: Record<string, unknown> } }
  assert.equal(metadata.assets.config.not_found_handling, '404-page')
  assert.deepEqual(Object.keys(metadata).sort(), ['annotations', 'assets', 'compatibility_date', 'compatibility_flags'])
  assert.equal(form().match(/name="/g)!.length, 1)
  assert.deepEqual(writes(), [`POST ${scripts}/assets-upload-session`, `POST /accounts/${account}/workers/assets/upload`, `POST ${scripts}/versions`])
  assert.deepEqual(outside, [])
})

test('an upload never writes the labels, whatever the shell says, and other labels before the two stay as well', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  const hostile = { CLOUDFLARE_ENV: 'other', WRANGLER_CI_OVERRIDE_NAME: 'other', CLOUDFLARE_API_BASE_URL: 'http://127.0.0.1:9/client/v4', CLOUDFLARE_ACCOUNT_ID: '1'.repeat(32) }
  Object.assign(process.env, hostile)
  t.after(() => { for (const name of Object.keys(hostile)) delete process.env[name] })
  await Promise.all([own, ['team', 'cf:other=1', ...own]].map(async (before) => {
    const { access, outside, labels, live, versions, writes } = await standIn(t, undefined, { labels: before })
    const { ok, message } = await publish('upload', digest, access, release)
    assert.ok(ok, message)
    assert.deepEqual(labels(), before)
    assert.deepEqual(writes().filter((call) => !/\/(assets-upload-session|upload|versions)$/.test(call)), [])
    assert.equal(live(), versions[0])
    assert.deepEqual(outside, [])
  }))
})

test('an upload is refused before any change when the labels are unreadable, malformed or in conflict', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  const [service, environment] = own as [string, string]
  const owners: Parameters<typeof standIn>[2][] = [
    { status: 500 }, { status: 403 }, { id: 'some-other-worker' }, { id: '' },
    ...[undefined, null, {}, 'cf:service=example-app', [], ['team'], [service], [environment], [service, 1, environment], [environment, service], [...own, 'team'], [service, 'team', environment],
      [service, ...own], [service, environment, environment], ['cf:service=other', ...own], ['cf:service=', environment], [service, 'cf:environment='], ['cf:service=a b', environment], [service, 'cf:environment=a=b']].map((labels) => ({ labels })),
  ]
  // One after the other would take long, all at once would start too many programs.
  for (let i = 0; i < owners.length; i += 6) {
    await Promise.all(owners.slice(i, i + 6).map(async (owner) => {
      const { access, versions, live, writes } = await standIn(t, undefined, owner)
      const { ok, message } = await publish('upload', digest, access, release)
      const what = JSON.stringify(owner)
      assert.equal(ok, false, what)
      assert.match(message, /labels of the Worker cannot be read.*\nNothing was sent/, what)
      assert.ok(!message.includes('example'), 'no label in the message')
      assert.deepEqual(writes(), [], what)
      assert.equal(live(), versions[0])
      // The way back does not depend on labels and does not touch them.
      if (i === 0) {
        assert.ok((await publish('rollback', versions[1]!, access)).ok, what)
        assert.deepEqual(writes(), [`POST ${scripts}/deployments`])
      }
    }))
  }
})

test('labels that change or cannot be read during an upload are reported, and nothing is sent again or switched', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  await Promise.all([{ race: () => [] }, { race: () => ['cf:service=other', 'cf:environment=example'] }, { lost: true }].map(async (owner) => {
    const { access, versions, live, writes } = await standIn(t, undefined, owner)
    const { ok, message } = await publish('upload', digest, access, release)
    assert.equal(ok, false)
    assert.match(message, /labels of the Worker cannot be read or are not the ones from before\. Do not send it again and do not switch/)
    assert.equal(versions.length, 3)
    assert.equal(live(), versions[0])
    assert.equal(writes().filter((call) => call === `POST ${scripts}/versions`).length, 1, 'sent once')
    assert.ok(writes().every((call) => !/script-settings|deployments/.test(call)))
  }))
})

test('upload refuses another release or a failed check before any request', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  const { access, requests } = await standIn(t)
  assert.match((await publish('upload', '0'.repeat(64), access, release)).message, /not the checked one/)
  assert.match((await publish('upload', digest, access, (folder) => ({ ...release(folder), problems: ['build: x'] }))).message, /build: x/)
  assert.deepEqual(requests, [])
})

test('deploy and rollback send exactly one change, to the one Worker', async (t) => {
  await Promise.all(['deploy', 'rollback'].map(async (action) => {
    const { access, outside, versions, live, writes } = await standIn(t)
    const { ok, message } = await publish(action, versions[1]!, access)
    assert.ok(ok, message)
    assert.equal(live(), versions[1])
    assert.deepEqual(writes(), [`POST ${scripts}/deployments`])
    assert.deepEqual(outside, [])
  }))
})

test('after a failure the message tells what is really live', async (t) => {
  await Promise.all(([['refused', false, /not confirmed/], ['lost answer', true, /the change was made\. Do not repeat it/], ['then unreadable', true, /cannot be read\. Look it up in the dashboard/]] as const).map(async ([fault, changed, wanted]) => {
    const { access, versions, live } = await standIn(t, fault)
    const { ok, message } = await publish('deploy', versions[1]!, access)
    assert.equal(ok, false, fault)
    assert.match(message, wanted)
    assert.equal(live() === versions[1], changed)
    assert.ok(!message.includes(token) && !message.includes(account), 'no access data in the message')
  }))
})

test('a change that is not visible yet is reported as not confirmed and never sent again', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  await Promise.all((['late', 'late and lost answer'] as const).flatMap((fault) => ['upload', 'deploy', 'rollback'].map(async (action) => {
    const { access, versions, live, writes } = await standIn(t, fault)
    const { ok, message } = await publish(action, action === 'upload' ? digest : versions[1]!, access, release)
    assert.equal(ok, false)
    assert.match(message, /not confirmed\. Do not send it again\. Only read/)
    assert.doesNotMatch(message, /nothing changed/)
    assert.equal(action === 'upload' ? versions.length : live(), action === 'upload' ? 3 : versions[1], 'the change was made')
    assert.equal(writes().filter((call) => /\/(versions|deployments)$/.test(call)).length, 1, 'sent once')
  })))
})

test('an upload is only confirmed by the version it returned, not by one that shows up in the list', async (t) => {
  const digest = digestOf(release(temporary(t)).files)
  await Promise.all((['late', 'late and lost answer', 'lost answer', undefined] as const).map(async (fault) => {
    const { access, versions, writes, next } = await standIn(t, 'late')
    assert.match((await publish('upload', digest, access, release)).message, /not confirmed/)
    next(fault)
    const { ok, message } = await publish('upload', digest, access, release)
    const [, , earlier, own] = versions
    assert.equal(versions.length, 4, 'each command uploads once')
    assert.equal(writes().filter((call) => call === `POST ${scripts}/versions`).length, 2)
    assert.ok(!message.includes(earlier!), 'the earlier upload is not offered')
    assert.equal(message.includes(own!), !fault?.includes('lost'), 'only a returned version is named')
    if (!fault) return assert.ok(ok, message)
    assert.equal(ok, false)
    assert.match(message, /not confirmed\. Do not send it again\. Only read/)
  }))
})

test('a target that already reads as live is not changed, and the read is not taken for the truth', async (t) => {
  await Promise.all(['deploy', 'rollback'].map(async (action) => {
    const { access, versions, live, writes } = await standIn(t, 'late')
    assert.match((await publish('deploy', versions[1]!, access)).message, /not confirmed/)
    const { ok, message } = await publish(action, versions[0]!, access)
    assert.equal(ok, false)
    assert.match(message, /reads as live.*can lag behind.*dashboard/)
    assert.doesNotMatch(message, /is already live/)
    assert.match(message, /Nothing was sent/)
    assert.equal(live(), versions[1])
    assert.equal(writes().length, 1, 'only the first command changed something')
  }))
})

test('anything but a known version of this Worker is refused before a change', async (t) => {
  const { access, versions, writes, requests } = await standIn(t)
  for (const [action, subject] of [['delete', versions[1]!], ['triggers', versions[1]!], ['deploy', ''], ['deploy', '--name=other'], ['deploy', `${versions[1]}@50`], ['upload', versions[1]!]] as const) {
    assert.equal((await publish(action, subject, access)).ok, false, action)
  }
  assert.deepEqual(requests, [])
  for (const subject of [versions[0]!, randomUUID()]) assert.match((await publish('deploy', subject, access)).message, /reads as live|not in the list/)
  assert.match((await publish('deploy', versions[1]!, { ...access, token: 'another-token-0000000' })).message, /cannot be read/)
  assert.deepEqual(writes(), [])
  assert.deepEqual(inspectAccess(access), [])
  for (const wrong of [{ account: '' }, { token: '' }, { api: 'https://example.com/client/v4' }]) assert.equal(inspectAccess({ ...access, ...wrong }).length, 1)
})

test('the general deploy would leave the one Worker and write settings, which is why it does not exist here', async (t) => {
  const { access, outside, writes } = await standIn(t)
  const folder = temporary(t)
  const { dist } = release(folder)
  writeFileSync(join(folder, 'wrangler.json'), JSON.stringify({ ...target, workers_dev: true, assets: { directory: dist } }))
  await new Promise((resolve) => execFile(process.execPath, [wrangler, 'deploy'], {
    cwd: folder, env: { ...cleanEnvironment(join(folder, 'home')), CI: 'true', CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_API_BASE_URL: access.api },
  }, resolve))
  t.diagnostic([...writes(), ...outside.map((call) => `refused ${call}`)].join('\n'))
  assert.ok(outside.length > 0)
  assert.ok(writes().some((call) => /script-settings|subdomain/.test(call)))
})
