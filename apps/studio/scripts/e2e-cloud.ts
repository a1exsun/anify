// What only the deployed Studio can show: the new version answers with its page, all migrations are applied,
// and the Worker of the games and drafts answers on its own site.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'

const setting = (name: string) => {
  const value = process.env[name]?.trim()
  assert.ok(value, `${name} is required`)
  return value
}
const baseUrl = setting('E2E_BASE_URL')
const versionTag = setting('E2E_VERSION_TAG')
const gameOrigin = setting('VITE_GAME_ORIGIN')

// Without a limit one lost answer would use up the time of all retries.
const get = (url: string | URL) => fetch(url, { signal: AbortSignal.timeout(10_000) })

async function page(path: string) {
  const response = await get(new URL(path, baseUrl))
  assert.equal(response.status, 200, `${path} answered ${response.status}`)
  return response
}

async function checkStudio() {
  const health = await (await page('/health')).json()
  assert.equal(health.version, versionTag, 'the deployed version does not answer yet')
  assert.equal(health.environment, 'preview')
  const missing = readdirSync(new URL('../migrations', import.meta.url)).filter(
    (name) => !health.migrations.includes(name)
  )
  assert.deepEqual(missing, [], 'Preview D1 lacks migrations, run db:migrate:preview')

  const html = await (await page('/sign-in')).text()
  const script = /<script[^>]+src="([^"]+\.js)"/.exec(html)?.[1]
  assert.ok(script, 'the page has no script')
  // A missing file would get the page itself, also with status 200.
  assert.match((await page(script)).headers.get('Content-Type') ?? '', /javascript/)

  // Without a ticket it refuses everything, but only this Worker does so with a policy.
  const games = await get(gameOrigin)
  assert.equal(games.status, 404, `the game origin answered ${games.status}`)
  assert.match(games.headers.get('Content-Security-Policy') ?? '', /^sandbox allow-scripts; default-src 'none'/)

  // It asks Studio for the draft, which has none under this key.
  const draft = await get(`${gameOrigin}/room/${'-'.repeat(43)}`)
  assert.equal(draft.status, 404, `the page of a draft answered ${draft.status}`)
  assert.match(await draft.text(), /This draft is gone/)
}

for (const deadline = Date.now() + 120_000; ; ) {
  try {
    await checkStudio()
    console.log(`[e2e-cloud] Studio ${versionTag} works at ${baseUrl}`)
    break
  } catch (error) {
    if (Date.now() > deadline) throw error
    console.log(`[e2e-cloud] waiting: ${error instanceof Error ? error.message : error}`)
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
}
