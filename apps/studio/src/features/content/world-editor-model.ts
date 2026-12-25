import type { JsonObject, JsonValue } from './types'

export const WORLD_TYPES = ['campaign', 'sandbox'] as const
type WorldRecord = JsonObject & {
  id: string
  name: string
  description: string
  version: string
  type: string
  available: boolean
}

export type WorldPair = { zh: WorldRecord; en: WorldRecord }

type WorldSharedPatch = Partial<{
  id: string
  version: string
  type: string
  coverImage: string | undefined
  available: boolean
  defaultCharacter: string | undefined
  initialPartyCharacterIds: string[]
  createdAt: string | undefined
  updatedAt: string | undefined
}>

type WorldLocalizedPatch = Partial<{
  name: string
  description: string
}>

type CampaignZeroRecord = {
  originAreaId: string
  areaId: string
  opening: { narrative: string; choices: string[] }
}

type CampaignZeroOpeningPatch = Partial<CampaignZeroRecord['opening']>

type ParsedWorldPair =
  | { pair: WorldPair; error: null }
  | { pair: null; error: string }

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function stringValue(record: JsonObject, key: string, path: string): string {
  const value = record[key]
  if (typeof value !== 'string')
    throw new Error(`${path}.${key} must be a string.`)
  return value
}

function booleanValue(record: JsonObject, key: string, path: string): boolean {
  const value = record[key]
  if (typeof value !== 'boolean')
    throw new Error(`${path}.${key} must be a boolean.`)
  return value
}

function optionalString(record: JsonObject, key: string, path: string) {
  const value = record[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string')
    throw new Error(`${path}.${key} must be a string.`)
  return value
}

function parseStringArray(
  value: JsonValue | undefined,
  path: string
): string[] {
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(`${path} must be a string array.`)
  }
  return value as string[]
}

function parseCampaignZero(value: JsonValue, path: string): CampaignZeroRecord {
  if (!isObject(value)) throw new Error(`${path} must be an object.`)
  const opening = value.opening
  if (!isObject(opening)) throw new Error(`${path}.opening must be an object.`)
  return {
    originAreaId: stringValue(value, 'originAreaId', path),
    areaId: stringValue(value, 'areaId', path),
    opening: {
      narrative: stringValue(opening, 'narrative', `${path}.opening`),
      choices: parseStringArray(opening.choices, `${path}.opening.choices`),
    },
  }
}

function parseWorld(text: string, locale: 'Chinese' | 'English'): WorldRecord {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} world JSON is invalid: ${message}`)
  }
  if (!isObject(value)) throw new Error(`${locale} world must be an object.`)
  const path = `${locale} world`
  const world: WorldRecord = {
    ...value,
    id: stringValue(value, 'id', path),
    name: stringValue(value, 'name', path),
    description: stringValue(value, 'description', path),
    version: stringValue(value, 'version', path),
    type: stringValue(value, 'type', path),
    available:
      value.available === undefined
        ? true
        : booleanValue(value, 'available', path),
  }
  const coverImage = optionalString(value, 'coverImage', path)
  const defaultCharacter = optionalString(value, 'defaultCharacter', path)
  const createdAt = optionalString(value, 'createdAt', path)
  const updatedAt = optionalString(value, 'updatedAt', path)
  if (coverImage !== undefined) world.coverImage = coverImage
  if (defaultCharacter !== undefined) world.defaultCharacter = defaultCharacter
  if (value.initialPartyCharacterIds !== undefined) {
    world.initialPartyCharacterIds = parseStringArray(
      value.initialPartyCharacterIds,
      `${path}.initialPartyCharacterIds`
    )
  }
  if (value.campaignZero !== undefined) {
    parseCampaignZero(value.campaignZero, `${path}.campaignZero`)
  }
  if (createdAt !== undefined) world.createdAt = createdAt
  if (updatedAt !== undefined) world.updatedAt = updatedAt
  return world
}

export function parseWorldPair(
  zhText: string,
  enText: string
): ParsedWorldPair {
  try {
    const zh = parseWorld(zhText, 'Chinese')
    const en = parseWorld(enText, 'English')
    if (zh.id !== en.id)
      throw new Error('World IDs must match across languages.')
    return { pair: { zh, en }, error: null }
  } catch (error) {
    return {
      pair: null,
      error: error instanceof Error ? error.message : 'Unable to parse world.',
    }
  }
}

// Available controls listing and entry only; published content is public either way.
export function publicationNotice(available: boolean, revision: number) {
  return [
    available
      ? 'Players will see this world in the adventure list and can enter it.'
      : 'Available is off: players will not see this world in the adventure list and cannot enter it.',
    `All Chinese and English content in revision ${revision} becomes public${available ? '' : ' anyway; this does not make it private or undo publication'}.`,
    'Later drafts stay private until you publish again. A published world cannot be deleted.',
  ].join(' ')
}

function patchRecord<T extends JsonObject>(record: T, patch: object): T {
  const next: JsonObject = { ...record }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value as JsonValue
  }
  return next as T
}

export function updateWorldPair(
  pair: WorldPair,
  patches: {
    shared?: WorldSharedPatch
    zh?: WorldLocalizedPatch
    en?: WorldLocalizedPatch
  }
): WorldPair {
  return {
    zh: patchRecord(
      patchRecord(pair.zh, patches.shared ?? {}),
      patches.zh ?? {}
    ),
    en: patchRecord(
      patchRecord(pair.en, patches.shared ?? {}),
      patches.en ?? {}
    ),
  }
}

const EMPTY_CAMPAIGN_ZERO: CampaignZeroRecord = {
  originAreaId: '',
  areaId: '',
  opening: { narrative: '', choices: ['', '', ''] },
}

export function campaignZeroOf(record: WorldRecord): CampaignZeroRecord | null {
  return isObject(record.campaignZero)
    ? (record.campaignZero as unknown as CampaignZeroRecord)
    : null
}

export function setCampaignZeroEnabled(
  pair: WorldPair,
  enabled: boolean
): WorldPair {
  const next = (record: WorldRecord): WorldRecord => {
    const copy: WorldRecord = { ...record }
    if (enabled) copy.campaignZero = structuredClone(EMPTY_CAMPAIGN_ZERO)
    else delete copy.campaignZero
    return copy
  }
  return { zh: next(pair.zh), en: next(pair.en) }
}

// Area IDs are shared across locales; the opening text is localized.
export function updateCampaignZero(
  pair: WorldPair,
  patch: {
    originAreaId?: string
    areaId?: string
    zh?: CampaignZeroOpeningPatch
    en?: CampaignZeroOpeningPatch
  }
): WorldPair {
  const next = (
    record: WorldRecord,
    opening: CampaignZeroOpeningPatch | undefined
  ): WorldRecord => {
    const current = campaignZeroOf(record) ?? EMPTY_CAMPAIGN_ZERO
    const campaignZero: CampaignZeroRecord = {
      originAreaId: patch.originAreaId ?? current.originAreaId,
      areaId: patch.areaId ?? current.areaId,
      opening: { ...current.opening, ...opening },
    }
    return { ...record, campaignZero: campaignZero as unknown as JsonObject }
  }
  return { zh: next(pair.zh, patch.zh), en: next(pair.en, patch.en) }
}
