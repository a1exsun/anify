import assert from 'node:assert/strict'

const baseUrl = process.env.E2E_BASE_URL?.trim()
assert.ok(baseUrl, 'E2E_BASE_URL is required')

const readyTimeoutMs = 120_000
const readyIntervalMs = 5_000
const deadline = Date.now() + readyTimeoutMs
let lastError: Error | null = null

async function assertWebApp(): Promise<void> {
  const rootResponse = await fetch(new URL('/', baseUrl))
  assert.equal(rootResponse.status, 200)
  assert.match(rootResponse.headers.get('content-type') ?? '', /text\/html/)

  const rootHtml = await rootResponse.text()
  assert.match(rootHtml, /id=["']root["']/)

  const routeResponse = await fetch(new URL('/sign-in', baseUrl))
  assert.equal(routeResponse.status, 200)
  assert.match(routeResponse.headers.get('content-type') ?? '', /text\/html/)
  assert.match(await routeResponse.text(), /id=["']root["']/)

  const assetPath = rootHtml.match(/(?:src|href)=["']([^"']+\.(?:js|css))["']/)?.[1]
  assert.ok(assetPath, 'App shell must reference a JavaScript or CSS asset')
  assert.equal((await fetch(new URL(assetPath, baseUrl))).status, 200)
}

async function assertApi(): Promise<void> {
  const response: Response = await fetch(new URL('/health', baseUrl))
  assert.equal(response.status, 200)

  const health = (await response.json()) as Record<string, unknown>
  assert.equal(health.environment, 'preview')
  assert.equal(health.service, 'anify-studio-api')
  assert.equal(health.schemaReady, true, 'Preview D1 migrations must be applied')
}

while (Date.now() < deadline) {
  try {
    await Promise.all([assertWebApp(), assertApi()])

    console.log(`[e2e-cloud] Preview Studio and API are healthy at ${baseUrl}`)
    process.exit(0)
  } catch (error) {
    lastError = error instanceof Error ? error : new Error(String(error))
    console.log(`[e2e-cloud] Waiting for Preview worker: ${lastError.message}`)
    await new Promise((resolve) => setTimeout(resolve, readyIntervalMs))
  }
}

throw new Error(
  `Preview worker did not become healthy within ${readyTimeoutMs}ms: ${lastError?.message ?? 'unknown error'}`
)
