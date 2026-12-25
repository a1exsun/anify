import { publicationCompletenessIssues } from './content-completeness.ts'
import { contentShapeIssues } from './content-shapes.ts'
import { sharedLocaleIssues } from './content-parity.ts'
import { contentReferenceIssues } from './content-references.ts'

export const CONTENT_SCHEMA_VERSION = 1 as const
export const ENGINE_WORLD_ID = 'anthromyth'
const MAX_SOURCE_BYTES = 900_000

export const METADATA_DIMENSIONS = [
  'world',
  'areas',
  'characters',
  'outfits',
  'starterKit',
  'equipment',
  'items',
  'quests',
  'scenes',
  'enemies',
  'grimoire',
  'realms',
  'regions',
] as const

export type SupportedLocale = 'en' | 'zh'
type JsonPrimitive = boolean | null | number | string
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }

export interface WorldLocaleSource {
  metadata: JsonObject
  campaigns: JsonValue[]
  sceneCatalog: JsonValue[]
  documents: JsonObject
}

export interface WorldSourceSnapshot {
  schemaVersion: typeof CONTENT_SCHEMA_VERSION
  worldId: string
  locales: Record<SupportedLocale, WorldLocaleSource>
}

export interface PublishedWorldBundle {
  schemaVersion: typeof CONTENT_SCHEMA_VERSION
  worldId: string
  revision: number
  publishedAt: string
  sourceHash: string
  locales: Record<SupportedLocale, WorldLocaleSource>
}

export class ContentValidationError extends Error {
  readonly issues: string[]

  constructor(issues: string[]) {
    super(issues.join('\n'))
    this.name = 'ContentValidationError'
    this.issues = issues
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasString(value: Record<string, unknown>, key: string): boolean {
  return typeof value[key] === 'string' && value[key].trim() !== ''
}

function assertEntityIds(
  value: unknown,
  path: string,
  issues: string[]
): string[] | null {
  if (!Array.isArray(value)) { issues.push(`${path} must be an array`); return null }
  const ids: string[] = []
  for (const [index, entry] of value.entries()) {
    if (!isRecord(entry) || !hasString(entry, 'id')) {
      issues.push(`${path}[${index}].id must be a non-empty string`)
      continue
    }
    ids.push(entry.id as string)
  }
  if (new Set(ids).size !== ids.length) {
    issues.push(`${path} contains duplicate ids`)
  }
  return ids.sort()
}

function assertStarterKit(
  value: unknown,
  path: string,
  issues: string[]
): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`)
    return
  }
  if (typeof value.enabled !== 'boolean') {
    issues.push(`${path}.enabled must be a boolean`)
  }
  if (!Array.isArray(value.grants)) {
    issues.push(`${path}.grants must be an array`)
    return
  }

  const ids: string[] = []
  for (const [index, grant] of value.grants.entries()) {
    if (!isRecord(grant)) {
      issues.push(`${path}.grants[${index}] must be an object`)
      continue
    }
    if (!hasString(grant, 'itemId')) {
      issues.push(`${path}.grants[${index}].itemId must be a non-empty string`)
    } else {
      ids.push(grant.itemId as string)
    }
    if (
      typeof grant.quantity !== 'number' ||
      !Number.isInteger(grant.quantity) ||
      grant.quantity < 1
    ) {
      issues.push(`${path}.grants[${index}].quantity must be a positive integer`)
    }
  }
  if (new Set(ids).size !== ids.length) {
    issues.push(`${path}.grants contains duplicate itemIds`)
  }
  if (value.enabled && value.grants.length === 0) {
    issues.push(`${path}.grants must not be empty when enabled`)
  }
}

// Campaign 0 starts in a shop-free origin town that only leads into its adventure area;
// that area must offer exactly one other town for completion.
function campaignZeroIssues(config: Record<string, unknown>, areas: Record<string, unknown>[], path: string): string[] {
  const origin = areas.find((area) => area.id === config.originAreaId)
  const area = areas.find((entry) => entry.id === config.areaId)
  if (!origin || !area) return []
  const issues: string[] = []
  const connected = (entry: Record<string, unknown>) => Array.isArray(entry.connectedAreas) ? entry.connectedAreas : []
  if (origin.type !== 'town' || origin.unlocked !== true) issues.push(`${path}.originAreaId must reference an unlocked town`)
  if (Array.isArray(origin.shopItemIds) && origin.shopItemIds.length > 0) issues.push(`${path}.originAreaId must not sell items`)
  if (area.type !== 'adventure' || area.unlocked !== true) issues.push(`${path}.areaId must reference an unlocked adventure area`)
  if (JSON.stringify(connected(origin)) !== JSON.stringify([area.id]) || !connected(area).includes(origin.id)) {
    issues.push(`${path}: the origin town must connect only to the Campaign 0 area, in both directions`)
  }
  const completionTowns = connected(area).filter((id) => id !== origin.id
    && areas.some((entry) => entry.id === id && entry.type === 'town' && entry.unlocked === true))
  if (completionTowns.length !== 1) issues.push(`${path}.areaId must connect to exactly one other unlocked town for completion`)
  return issues
}

// Mirrors how Engine places a new save: the starting town must lead into an adventure
// and back. Campaign 0 worlds start in its origin town, checked by campaignZeroIssues.
function playableEntryIssues(source: WorldSourceSnapshot): string[] {
  const metadata = source.locales.zh.metadata // Areas and realms match across locales.
  if ((metadata.world as JsonObject).campaignZero) return []
  const areas = metadata.areas as JsonObject[]
  const realms = metadata.realms as JsonObject[]
  const areaOf = (realm?: JsonObject) => areas.find((area) => area.id === realm?.defaultAreaId)
  const entry = areaOf(realms.find((realm) => realm.id === source.worldId))
    ?? areaOf(realms.find((realm) => realm.accessible === true && areaOf(realm)))
    ?? areas.find((area) => area.type === 'town')
    ?? areas[0]
  if (!entry) return ['metadata.areas: a playable world needs a starting town and an adventure area']
  const connects = (from: JsonObject, to: JsonObject) => (from.connectedAreas as JsonValue[]).includes(to.id)
  const playable = entry.type === 'town' && entry.unlocked === true && areas.some((area) =>
    area.type === 'adventure' && area.unlocked === true && connects(entry, area) && connects(area, entry))
  return playable ? [] : [`metadata.areas.${entry.id}: new games start here, so it must be an unlocked town connected in both directions to an unlocked adventure area`]
}

function assertLocale(
  worldId: string,
  locale: SupportedLocale,
  value: unknown,
  issues: string[],
  publication: boolean
): WorldLocaleSource | null {
  const path = `locales.${locale}`
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`)
    return null
  }

  const metadata = value.metadata
  if (!isRecord(metadata)) {
    issues.push(`${path}.metadata must be an object`)
    return null
  }

  const world = metadata.world
  if (!isRecord(world)) {
    issues.push(`${path}.metadata.world must be an object`)
  } else {
    if (world.id !== worldId) {
      issues.push(`${path}.metadata.world.id must equal ${worldId}`)
    }
    for (const field of ['name', 'version', 'type']) {
      if (!hasString(world, field)) {
        issues.push(`${path}.metadata.world.${field} must be a non-empty string`)
      }
    }
    if (typeof world.description !== 'string') {
      issues.push(`${path}.metadata.world.description must be a string`)
    }
    if (typeof world.available !== 'boolean') {
      issues.push(`${path}.metadata.world.available must be a boolean`)
    }
  }

  for (const field of ['areas', 'characters', 'equipment', 'items', 'quests', 'outfits', 'enemies', 'grimoire', 'realms', 'regions']) {
    if (!Array.isArray(metadata[field])) {
      issues.push(`${path}.metadata.${field} must be an array`)
    } else {
      assertEntityIds(metadata[field], `${path}.metadata.${field}`, issues)
    }
  }
  if (isRecord(world) && world.initialPartyCharacterIds !== undefined) {
    const party = world.initialPartyCharacterIds
    const characters = new Set(Array.isArray(metadata.characters) ? metadata.characters.filter(isRecord).map((entry) => entry.id) : [])
    if (!Array.isArray(party) || party.some((id) => typeof id !== 'string' || !id.trim() || (publication && !characters.has(id)))) {
      issues.push(`${path}.metadata.world.initialPartyCharacterIds must reference existing character IDs`)
    } else if (new Set(party).size !== party.length) {
      issues.push(`${path}.metadata.world.initialPartyCharacterIds contains duplicate character IDs`)
    }
  }
  if (publication && isRecord(world) && isRecord(world.campaignZero) && Array.isArray(metadata.areas)) {
    issues.push(...campaignZeroIssues(world.campaignZero, metadata.areas.filter(isRecord), `${path}.metadata.world.campaignZero`))
  }
  if (Array.isArray(metadata.areas) && Array.isArray(metadata.items)) {
    const items = new Map(metadata.items.filter(isRecord).map((item) => [item.id, item]))
    for (const area of metadata.areas.filter(isRecord)) {
      if (area.shopItemIds === undefined) continue
      const stock = area.shopItemIds
      if (!Array.isArray(stock) || stock.some((id) => typeof id !== 'string' || !id.trim())) {
        issues.push(`${path}.metadata.areas.${String(area.id)}.shopItemIds must be an array of item IDs`)
        continue
      }
      if (stock.length > 0 && area.type !== 'town') {
        issues.push(`${path}.metadata.areas.${String(area.id)}: only towns can define shop stock`)
      }
      if (new Set(stock).size !== stock.length) {
        issues.push(`${path}.metadata.areas.${String(area.id)}: duplicate shop item IDs`)
      }
      for (const id of stock) {
        const item = items.get(id)
        if (publication && (!item || typeof item.price !== 'number' || !Number.isSafeInteger(item.price) || item.price < 0)) {
          issues.push(`${path}.metadata.areas.${String(area.id)}: shop item ${String(id)} requires an existing item with a non-negative safe integer price`)
        }
      }
    }
  }
  if (Array.isArray(metadata.areas)) {
    const enemyIds = new Set((Array.isArray(metadata.enemies) ? metadata.enemies : []).filter(isRecord).map((enemy) => enemy.id))
    for (const area of metadata.areas.filter(isRecord)) {
      if (area.encounterEnemyIds === undefined) continue
      const encounters = area.encounterEnemyIds
      const areaPath = `${path}.metadata.areas.${String(area.id)}.encounterEnemyIds`
      if (!Array.isArray(encounters) || encounters.some((id) => typeof id !== 'string' || !id.trim())) {
        issues.push(`${areaPath} must be an array of enemy IDs`)
        continue
      }
      if (new Set(encounters).size !== encounters.length) issues.push(`${areaPath} contains duplicate enemy IDs`)
      for (const id of encounters) {
        if (publication && !enemyIds.has(id)) issues.push(`${areaPath} references unknown enemy ${String(id)}`)
      }
    }
  }
  if (Array.isArray(metadata.areas)) {
    const areaIds = new Set(metadata.areas.filter(isRecord).map((area) => area.id))
    for (const dimension of ['realms', 'regions'] as const) {
      const entries = Array.isArray(metadata[dimension]) ? metadata[dimension] : []
      for (const entry of entries.filter(isRecord)) {
        if (entry.defaultAreaId === undefined || entry.defaultAreaId === null) continue
        if (typeof entry.defaultAreaId !== 'string' || !entry.defaultAreaId.trim() || (publication && !areaIds.has(entry.defaultAreaId))) {
          issues.push(`${path}.metadata.${dimension}.${String(entry.id)}.defaultAreaId must reference an existing area or be null`)
        }
      }
    }
  }
  assertStarterKit(
    metadata.starterKit,
    `${path}.metadata.starterKit`,
    issues
  )
  if (!isRecord(metadata.scenes)) {
    issues.push(`${path}.metadata.scenes must be an object`)
  }

  if (isRecord(metadata.scenes)) {
    for (const [id, scene] of Object.entries(metadata.scenes)) {
      if (!id.trim() || !isRecord(scene) || scene.id !== id) issues.push(`${path}.metadata.scenes.${id} must have a matching scene id`)
      if (isRecord(scene)) {
        if (scene.splatUrl !== undefined && typeof scene.splatUrl !== 'string') issues.push(`${path}.metadata.scenes.${id}.splatUrl must be a string`)
        if (scene.spawnPosition !== undefined) {
          const position = scene.spawnPosition
          if (!isRecord(position) || ['x', 'y', 'z'].some((axis) => typeof position[axis] !== 'number' || !Number.isFinite(position[axis]))) issues.push(`${path}.metadata.scenes.${id} needs a finite spawnPosition`)
        }
        for (const field of ['spawnRotation', 'spawnPitch', 'cameraHeight', 'floorY', 'groundY', 'ambientLight']) {
          if (scene[field] !== undefined && (typeof scene[field] !== 'number' || !Number.isFinite(scene[field]))) issues.push(`${path}.metadata.scenes.${id}.${field} must be finite`)
        }
      }
      if (isRecord(scene) && scene.interactionPoints !== undefined) assertEntityIds(scene.interactionPoints, `${path}.metadata.scenes.${id}.interactionPoints`, issues)
    }
  }
  for (const quest of Array.isArray(metadata.quests) ? metadata.quests.filter(isRecord) : []) {
    if (quest.objectives !== undefined) assertEntityIds(quest.objectives, `${path}.metadata.quests.${quest.id}.objectives`, issues)
  }
  for (const campaign of Array.isArray(value.campaigns) ? value.campaigns.filter(isRecord) : []) {
    if (campaign.tasks !== undefined) assertEntityIds(campaign.tasks, `${path}.campaigns.${campaign.id}.tasks`, issues)
  }

  if (!Array.isArray(value.campaigns)) {
    issues.push(`${path}.campaigns must be an array`)
  } else {
    assertEntityIds(value.campaigns, `${path}.campaigns`, issues)
  }
  if (!Array.isArray(value.sceneCatalog)) {
    issues.push(`${path}.sceneCatalog must be an array`)
  } else {
    assertEntityIds(value.sceneCatalog, `${path}.sceneCatalog`, issues)
    for (const entry of value.sceneCatalog.filter(isRecord)) {
      const scene = typeof entry.sceneId === 'string' && isRecord(metadata.scenes) ? metadata.scenes[entry.sceneId] : undefined
      if (publication && (!isRecord(scene) || !hasString(scene, 'splatUrl'))) issues.push(`${path}.sceneCatalog.${entry.id}: sceneId must reference a scene with an asset URL`)
      if (publication && isRecord(scene)) {
        const position = scene.spawnPosition
        if (!isRecord(position) || ['x', 'y', 'z'].some((axis) => typeof position[axis] !== 'number' || !Number.isFinite(position[axis]))) issues.push(`${path}.sceneCatalog.${entry.id}: referenced scene needs a finite spawnPosition`)
        for (const field of ['spawnRotation', 'spawnPitch', 'cameraHeight']) {
          if (scene[field] !== undefined && (typeof scene[field] !== 'number' || !Number.isFinite(scene[field]))) issues.push(`${path}.sceneCatalog.${entry.id}: ${field} must be finite`)
        }
      }
      if ('splatUrl' in entry) issues.push(`${path}.sceneCatalog.${entry.id}: set the asset URL on the scene definition`)
    }
  }
  if (!isRecord(value.documents)) {
    issues.push(`${path}.documents must be an object`)
  }

  return value as unknown as WorldLocaleSource
}

function structuralSignature(value: unknown): string | null {
  if (Array.isArray(value)) {
    const ids = value
      .filter(isRecord)
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === 'string')
      .sort()
    return ids.length === value.length ? `ids:${JSON.stringify(ids)}` : null
  }
  if (isRecord(value)) return `keys:${JSON.stringify(Object.keys(value).sort())}`
  return null
}

function shopSignature(metadata: JsonObject): string {
  const items = new Map((Array.isArray(metadata.items) ? metadata.items : []).filter((value): value is JsonObject => isRecord(value)).map((item) => [item.id, item.price]))
  const areas = (Array.isArray(metadata.areas) ? metadata.areas : []).filter((value): value is JsonObject => isRecord(value))
  return JSON.stringify(areas.filter((area) => Array.isArray(area.shopItemIds) && area.shopItemIds.length > 0)
    .map((area) => ({ id: area.id, items: (area.shopItemIds as string[]).map((id) => [id, items.get(id)]).sort() }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id))))
}

function encounterSignature(metadata: JsonObject): string {
  const areas = (Array.isArray(metadata.areas) ? metadata.areas : []).filter((value): value is JsonObject => isRecord(value))
  return JSON.stringify(areas.filter((area) => Array.isArray(area.encounterEnemyIds) && area.encounterEnemyIds.length > 0)
    .map((area) => ({ id: area.id, enemies: [...area.encounterEnemyIds as JsonValue[]].sort() }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id))))
}

function assertLocaleParity(
  zh: WorldLocaleSource,
  en: WorldLocaleSource,
  issues: string[]
): void {
  const zhParty = isRecord(zh.metadata.world) ? zh.metadata.world.initialPartyCharacterIds ?? [] : []
  const enParty = isRecord(en.metadata.world) ? en.metadata.world.initialPartyCharacterIds ?? [] : []
  if (JSON.stringify(zhParty) !== JSON.stringify(enParty)) {
    issues.push('Initial adventure party must match across locales')
  }
  if (encounterSignature(zh.metadata) !== encounterSignature(en.metadata)) {
    issues.push('Area encounter enemy IDs must match across locales')
  }
  if (shopSignature(zh.metadata) !== shopSignature(en.metadata)) {
    issues.push('Town shop item IDs and prices must match across locales')
  }
  const sceneRefs = (locale: WorldLocaleSource) => JSON.stringify(locale.sceneCatalog.filter((entry): entry is JsonObject => isRecord(entry)).map((entry) => [entry.id, entry.sceneId]).sort())
  if (sceneRefs(zh) !== sceneRefs(en)) issues.push('Scene catalog references must match across locales')
  const metadataKeys = new Set([
    ...Object.keys(zh.metadata),
    ...Object.keys(en.metadata),
  ])
  for (const key of metadataKeys) {
    if (key === 'world' || key === 'starterKit') continue
    const zhSignature = structuralSignature(zh.metadata[key])
    const enSignature = structuralSignature(en.metadata[key])
    if (zhSignature !== enSignature) {
      issues.push(`metadata.${key} must have identical ids/keys in zh and en`)
    }
  }
  if (
    JSON.stringify(zh.metadata.starterKit) !==
    JSON.stringify(en.metadata.starterKit)
  ) {
    issues.push('metadata.starterKit must be identical in zh and en')
  }

  for (const key of ['campaigns', 'sceneCatalog'] as const) {
    if (structuralSignature(zh[key]) !== structuralSignature(en[key])) {
      issues.push(`${key} must have identical ids in zh and en`)
    }
  }

  if (structuralSignature(zh.documents) !== structuralSignature(en.documents)) {
    issues.push('documents must have identical keys in zh and en')
  }
}

function validateSource(
  input: unknown,
  expectedWorldId: string | undefined,
  publication: boolean
): WorldSourceSnapshot {
  const issues: string[] = []
  if (!isRecord(input)) {
    throw new ContentValidationError(['source must be an object'])
  }
  if (input.schemaVersion !== CONTENT_SCHEMA_VERSION) {
    issues.push(`schemaVersion must equal ${CONTENT_SCHEMA_VERSION}`)
  }
  if (!hasString(input, 'worldId')) issues.push('worldId must be a non-empty string')
  const worldId = typeof input.worldId === 'string' ? input.worldId : ''
  if (expectedWorldId && worldId !== expectedWorldId) {
    issues.push(`worldId must equal ${expectedWorldId}`)
  }
  // Engine discovers worlds by parsing the ID out of worlds:<worldId>:published.
  if (publication && !/^[A-Za-z0-9_-]{1,128}$/.test(worldId)) {
    issues.push('worldId must be 1-128 letters, digits, hyphens or underscores')
  }
  if (!isRecord(input.locales)) {
    issues.push('locales must be an object')
    throw new ContentValidationError(issues)
  }

  const zh = assertLocale(worldId, 'zh', input.locales.zh, issues, publication)
  const en = assertLocale(worldId, 'en', input.locales.en, issues, publication)
  if (zh && en) {
    assertLocaleParity(zh, en, issues)
    issues.push(...sharedLocaleIssues(zh, en))
  }
  if (issues.length === 0) issues.push(...contentShapeIssues(input as unknown as WorldSourceSnapshot))
  if (issues.length === 0) issues.push(...contentReferenceIssues(input as unknown as WorldSourceSnapshot, publication))

  if (publication && issues.length === 0) issues.push(...publicationCompletenessIssues(input as unknown as WorldSourceSnapshot))
  if (publication && issues.length === 0) issues.push(...playableEntryIssues(input as unknown as WorldSourceSnapshot))

  const serialized = JSON.stringify(input)
  const bytes = new TextEncoder().encode(serialized).byteLength
  if (bytes > MAX_SOURCE_BYTES) {
    issues.push(`source is ${bytes} bytes; maximum is ${MAX_SOURCE_BYTES}`)
  }

  if (issues.length > 0) throw new ContentValidationError(issues)
  return input as unknown as WorldSourceSnapshot
}

export function validateWorldSource(input: unknown, expectedWorldId?: string): WorldSourceSnapshot {
  return validateSource(input, expectedWorldId, false)
}

export function validatePublishedWorldSource(input: unknown, expectedWorldId?: string): WorldSourceSnapshot {
  return validateSource(input, expectedWorldId, true)
}

function emptyMetadata(worldId: string, name: string): JsonObject {
  return {
    world: {
      id: worldId,
      name,
      description: '',
      version: '1.0.0',
      type: 'campaign',
      available: false,
    },
    areas: [],
    characters: [],
    outfits: [],
    starterKit: { enabled: false, grants: [] },
    equipment: [],
    items: [],
    quests: [],
    scenes: {},
    enemies: [],
    grimoire: [],
    realms: [],
    regions: [],
  }
}

export function createEmptyWorldSource(
  worldId: string,
  name: string
): WorldSourceSnapshot {
  return {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    worldId,
    locales: {
      zh: {
        metadata: emptyMetadata(worldId, name),
        campaigns: [],
        sceneCatalog: [],
        documents: {},
      },
      en: {
        metadata: emptyMetadata(worldId, name),
        campaigns: [],
        sceneCatalog: [],
        documents: {},
      },
    },
  }
}

export function localizedWorldName(
  source: WorldSourceSnapshot,
  locale: SupportedLocale
): string {
  const world = source.locales[locale].metadata.world
  if (!isRecord(world) || !hasString(world, 'name')) {
    throw new ContentValidationError([
      `locales.${locale}.metadata.world.name must be a non-empty string`,
    ])
  }
  return world.name as string
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

export async function buildPublishedBundle(
  source: WorldSourceSnapshot,
  revision: number,
  publishedAt: string
): Promise<{ bundle: PublishedWorldBundle; serialized: string }> {
  const validated = validatePublishedWorldSource(source, source.worldId)
  const sourceHash = await sha256(JSON.stringify(validated))
  const bundle: PublishedWorldBundle = {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    worldId: validated.worldId,
    revision,
    publishedAt,
    sourceHash,
    locales: validated.locales,
  }
  return { bundle, serialized: JSON.stringify(bundle) }
}

export function publishedWorldKey(worldId: string): string {
  return `worlds:${worldId}:published`
}
