import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  METADATA_DIMENSIONS,
  validateWorldSource,
  type JsonObject,
  type JsonValue,
  type PublishedWorldBundle,
  type SupportedLocale,
  type WorldSourceSnapshot,
} from '../worker/content-contract.ts'

const STUDIO_ORIGIN = 'https://studio.preview.anify.ai'
const ENGINE_ORIGIN = 'https://api.preview.anify.ai'
const WORLD_ID = 'anthromyth'
const PUBLISHED_KEY = `worlds:${WORLD_ID}:published`
const AUTH_TOKEN = process.env.STUDIO_E2E_AUTH_TOKEN?.trim()
const TEST_TIMEOUT_MS = 120_000

assert.ok(AUTH_TOKEN, 'STUDIO_E2E_AUTH_TOKEN is required')

type SourceResponse = {
  baseRevision: number
  publishedRevision: number | null
  source: WorldSourceSnapshot
}

type SaveResponse = { revision: number }

type PublishResponse = {
  key: string
  revision: number
  sourceHash: string
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireObject(value: unknown, path: string): JsonObject {
  if (!isObject(value)) throw new Error(`${path} must be an object`)
  return value
}

function requireArray(value: unknown, path: string): JsonValue[] {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array`)
  return value
}

function markObject(value: unknown, marker: string, path: string): void {
  requireObject(value, path).studioE2e = marker
}

function markFirstArrayEntity(value: unknown, marker: string, path: string): void {
  const entries = requireArray(value, path)
  if (entries.length === 0) throw new Error(`${path} needs an existing entity`)
  markObject(entries[0], marker, `${path}[0]`)
}

function markFirstRecordEntity(value: unknown, marker: string, path: string): void {
  const entries = Object.entries(requireObject(value, path))
  if (entries.length === 0) throw new Error(`${path} needs an existing entity`)
  markObject(entries[0][1], marker, `${path}.${entries[0][0]}`)
}

function e2eQuest(locale: SupportedLocale, marker: string): JsonObject {
  return {
    id: 'studio-e2e-publication-quest',
    name: locale === 'zh' ? 'Studio 发布链路验证' : 'Studio publication verification',
    description: marker,
    category: 'side',
    level: 1,
    objectives: [],
    rewards: [{ type: 'gold', amount: 1 }],
    studioE2e: marker,
  }
}

function buildMarkedSource(
  baseline: WorldSourceSnapshot,
  marker: string
): WorldSourceSnapshot {
  const source = structuredClone(baseline)

  for (const locale of ['zh', 'en'] as const) {
    const localized = source.locales[locale]
    const metadata = localized.metadata

    for (const dimension of METADATA_DIMENSIONS) {
      const path = `locales.${locale}.metadata.${dimension}`
      if (dimension === 'world' || dimension === 'starterKit') {
        markObject(metadata[dimension], marker, path)
      } else if (dimension === 'scenes') {
        markFirstRecordEntity(metadata[dimension], marker, path)
      } else if (dimension === 'quests') {
        const quests = requireArray(metadata.quests, path)
        quests.push(e2eQuest(locale, marker))
      } else {
        markFirstArrayEntity(metadata[dimension], marker, path)
      }
    }

    markFirstArrayEntity(localized.campaigns, marker, `locales.${locale}.campaigns`)
    markFirstArrayEntity(
      localized.sceneCatalog,
      marker,
      `locales.${locale}.sceneCatalog`
    )
    localized.documents['studio-e2e-publication'] = { studioE2e: marker }
  }

  return validateWorldSource(source, WORLD_ID)
}

function hasMarkedArrayEntity(value: unknown, marker: string): boolean {
  return Array.isArray(value) && value.some((entry) => isObject(entry) && entry.studioE2e === marker)
}

function hasMarkedRecordEntity(value: unknown, marker: string): boolean {
  return (
    isObject(value) &&
    Object.values(value).some((entry) => isObject(entry) && entry.studioE2e === marker)
  )
}

function assertLocaleMarkers(
  bundle: PublishedWorldBundle,
  locale: SupportedLocale,
  marker: string
): void {
  const localized = bundle.locales[locale]
  for (const dimension of METADATA_DIMENSIONS) {
    const value = localized.metadata[dimension]
    const path = `${locale}.metadata.${dimension}`
    if (dimension === 'world' || dimension === 'starterKit') {
      assert.equal(requireObject(value, path).studioE2e, marker, path)
    } else if (dimension === 'scenes') {
      assert.ok(hasMarkedRecordEntity(value, marker), path)
    } else {
      assert.ok(hasMarkedArrayEntity(value, marker), path)
    }
  }
  assert.ok(hasMarkedArrayEntity(localized.campaigns, marker), `${locale}.campaigns`)
  assert.ok(
    hasMarkedArrayEntity(localized.sceneCatalog, marker),
    `${locale}.sceneCatalog`
  )
  assert.equal(
    requireObject(localized.documents['studio-e2e-publication'], `${locale}.documents`).studioE2e,
    marker
  )
}

function assertBundleMarkers(
  bundle: PublishedWorldBundle,
  revision: number,
  marker: string
): void {
  assert.equal(bundle.worldId, WORLD_ID)
  assert.equal(bundle.revision, revision)
  assertLocaleMarkers(bundle, 'zh', marker)
  assertLocaleMarkers(bundle, 'en', marker)
}

async function studioApi<T>(path: string, init?: RequestInit): Promise<T> {
  for (let attempt = 1; attempt <= 15; attempt += 1) {
    const response = await fetch(`${STUDIO_ORIGIN}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${AUTH_TOKEN}`,
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    })
    const text = await response.text()
    if (response.status === 401 && attempt < 15) {
      console.log('[preview-publication] Waiting for Preview E2E credential propagation')
      await new Promise((resolve) => setTimeout(resolve, 2_000))
      continue
    }
    if (!response.ok) {
      throw new Error(`Studio ${path} returned HTTP ${response.status}: ${text}`)
    }
    return JSON.parse(text) as T
  }
  throw new Error(`Studio ${path} did not return a response`)
}

async function engineJson(path: string): Promise<JsonValue> {
  const response = await fetch(`${ENGINE_ORIGIN}${path}`)
  if (!response.ok) {
    throw new Error(`Engine ${path} returned HTTP ${response.status}`)
  }
  return (await response.json()) as JsonValue
}

function readPreviewBundle(): PublishedWorldBundle {
  const raw = execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'kv',
      'key',
      'get',
      PUBLISHED_KEY,
      '--text',
      '--binding',
      'WORLD_DATA',
      '--env',
      'preview',
      '--remote',
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  )
  return JSON.parse(raw) as PublishedWorldBundle
}

async function eventually(label: string, check: () => Promise<void> | void): Promise<void> {
  const deadline = Date.now() + TEST_TIMEOUT_MS
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      await check()
      return
    } catch (error) {
      lastError = error
      console.log(`[preview-publication] Waiting for ${label}`)
      await new Promise((resolve) => setTimeout(resolve, 2_000))
    }
  }
  throw lastError
}

async function verifyEngineMetadata(
  revision: number,
  marker: string
): Promise<void> {
  for (const locale of ['zh', 'en'] as const) {
    const metadata = requireObject(
      await engineJson(
        `/api/v1/worlds/${WORLD_ID}/metadata?language=${locale}&revision=${revision}`
      ),
      `Engine ${locale} metadata`
    )
    const syntheticBundle = {
      worldId: WORLD_ID,
      revision,
      locales: {
        [locale]: {
          metadata,
          campaigns: [],
          sceneCatalog: [],
          documents: {},
        },
      },
    } as unknown as PublishedWorldBundle

    for (const dimension of METADATA_DIMENSIONS) {
      const value = syntheticBundle.locales[locale].metadata[dimension]
      if (dimension === 'world' || dimension === 'starterKit') {
        assert.equal(requireObject(value, dimension).studioE2e, marker)
      } else if (dimension === 'scenes') {
        assert.ok(hasMarkedRecordEntity(value, marker), dimension)
      } else {
        assert.ok(hasMarkedArrayEntity(value, marker), dimension)
      }
    }

    const sceneResponse = requireObject(
      await engineJson(
        `/api/v1/home/scenes?worldId=${WORLD_ID}&language=${locale}&revision=${revision}`
      ),
      `Engine ${locale} scene catalog`
    )
    assert.equal(sceneResponse.revision, revision)
    assert.ok(hasMarkedArrayEntity(sceneResponse.scenes, marker))
  }
}

function sha256Source(source: WorldSourceSnapshot): string {
  return createHash('sha256').update(JSON.stringify(source)).digest('hex')
}

const marker = `studio-e2e-${Date.now()}-${randomUUID()}`
const baseline = await studioApi<SourceResponse>(`/api/worlds/${WORLD_ID}/source`)
const baselineSource = structuredClone(baseline.source)
const baselineHash = sha256Source(baselineSource)
const markedSource = buildMarkedSource(baselineSource, marker)
let testRevision: number | null = null
let verificationError: unknown = null

try {
  const saved = await studioApi<SaveResponse>(`/api/worlds/${WORLD_ID}/source`, {
    method: 'PUT',
    body: JSON.stringify({
      baseRevision: baseline.baseRevision,
      source: markedSource,
    }),
  })
  testRevision = saved.revision

  const published = await studioApi<PublishResponse>(
    `/api/worlds/${WORLD_ID}/publish`,
    {
      method: 'POST',
      body: JSON.stringify({ expectedRevision: testRevision }),
    }
  )
  assert.equal(published.key, PUBLISHED_KEY)
  assert.equal(published.revision, testRevision)

  await eventually('Preview KV test revision', () => {
    assertBundleMarkers(readPreviewBundle(), testRevision!, marker)
  })
  await eventually('Engine test revision', () =>
    verifyEngineMetadata(testRevision!, marker)
  )

  console.log(
    `[preview-publication] Verified ${METADATA_DIMENSIONS.length + 3} bilingual dimensions in Preview KV and Engine revision ${testRevision}`
  )
} catch (error) {
  verificationError = error
} finally {
  if (testRevision !== null) {
    const current = await studioApi<SourceResponse>(`/api/worlds/${WORLD_ID}/source`)
    assert.equal(
      current.baseRevision,
      testRevision,
      'World changed concurrently; refusing to overwrite another Studio revision'
    )
    const restored = await studioApi<SaveResponse>(
      `/api/worlds/${WORLD_ID}/source`,
      {
        method: 'PUT',
        body: JSON.stringify({
          baseRevision: current.baseRevision,
          source: baselineSource,
        }),
      }
    )
    const republished = await studioApi<PublishResponse>(
      `/api/worlds/${WORLD_ID}/publish`,
      {
        method: 'POST',
        body: JSON.stringify({ expectedRevision: restored.revision }),
      }
    )
    assert.equal(republished.sourceHash, baselineHash)

    await eventually('restored Preview KV revision', () => {
      const bundle = readPreviewBundle()
      assert.equal(bundle.revision, restored.revision)
      assert.equal(bundle.sourceHash, baselineHash)
      assert.ok(!JSON.stringify(bundle).includes(marker))
    })
    await eventually('restored Engine revision', async () => {
      const metadata = await engineJson(
        `/api/v1/worlds/${WORLD_ID}/metadata?language=zh&revision=${restored.revision}`
      )
      const scenes = requireObject(
        await engineJson(
          `/api/v1/home/scenes?worldId=${WORLD_ID}&language=zh&revision=${restored.revision}`
        ),
        'restored scenes'
      )
      assert.equal(scenes.revision, restored.revision)
      assert.ok(!JSON.stringify({ metadata, scenes }).includes(marker))
    })

    console.log(
      `[preview-publication] Restored the exact baseline source and published revision ${restored.revision} (${baselineHash})`
    )
  }
}

if (verificationError) throw verificationError
