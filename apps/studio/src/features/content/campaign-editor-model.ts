import type { JsonObject } from './types'

export type CampaignCharacterRecord = JsonObject & {
  id?: string
  name: string
  summary: string
  role?: string
}
export type CampaignTaskRecord = JsonObject & {
  id: string
  title: string
  objective: string
  locationAreaId: string
  completionFlagKey: string
  prerequisiteTaskIds?: string[]
  gmGuidance?: string
}
export type CampaignRecord = JsonObject & {
  id: string
  title: string
  summary: string
  worldview: string
  presetStory: string
  presetCharacters: CampaignCharacterRecord[]
  prerequisiteCampaignIds?: string[]
  order?: number
  tasks: CampaignTaskRecord[]
}
export type CampaignCollection = { zh: CampaignRecord[]; en: CampaignRecord[] }
export type CampaignSharedPatch = Partial<{
  prerequisiteCampaignIds: string[] | undefined
  order: number | undefined
}>
export type CampaignLocalizedPatch = Partial<{
  title: string
  summary: string
  worldview: string
  presetStory: string
}>
export type CampaignCharacterSharedPatch = Partial<{ id: string | undefined }>
export type CampaignCharacterLocalizedPatch = Partial<{
  name: string
  summary: string
  role: string | undefined
}>
export type CampaignTaskSharedPatch = Partial<{
  locationAreaId: string
  completionFlagKey: string
  prerequisiteTaskIds: string[] | undefined
}>
export type CampaignTaskLocalizedPatch = Partial<{
  title: string
  objective: string
  gmGuidance: string | undefined
}>
type ParsedCampaignCollection =
  | { collection: CampaignCollection; error: null }
  | { collection: null; error: string }

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function requiredString(record: JsonObject, key: string, path: string) {
  const value = record[key]
  if (typeof value !== 'string') {
    throw new Error(`${path}.${key} must be a string.`)
  }
  return value
}

function optionalString(record: JsonObject, key: string, path: string) {
  const value = record[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new Error(`${path}.${key} must be a string.`)
  }
  return value
}

function optionalNumber(record: JsonObject, key: string, path: string) {
  const value = record[key]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path}.${key} must be a finite number.`)
  }
  return value
}

function optionalStringArray(value: unknown, path: string) {
  if (value === undefined) return undefined
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(`${path} must be an array of strings.`)
  }
  return [...value]
}

function parseCharacters(value: unknown, path: string) {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array.`)
  return value.map((raw, index): CampaignCharacterRecord => {
    const entryPath = `${path}[${index}]`
    if (!isObject(raw)) throw new Error(`${entryPath} must be an object.`)
    const character: CampaignCharacterRecord = {
      ...raw,
      name: requiredString(raw, 'name', entryPath),
      summary: requiredString(raw, 'summary', entryPath),
    }
    const id = optionalString(raw, 'id', entryPath)
    const role = optionalString(raw, 'role', entryPath)
    if (id !== undefined) character.id = id
    if (role !== undefined) character.role = role
    return character
  })
}

function parseTasks(value: unknown, path: string) {
  if (!Array.isArray(value)) throw new Error(`${path} must be an array.`)
  const ids = new Set<string>()
  return value.map((raw, index): CampaignTaskRecord => {
    const entryPath = `${path}[${index}]`
    if (!isObject(raw)) throw new Error(`${entryPath} must be an object.`)
    const id = requiredString(raw, 'id', entryPath).trim()
    if (!id) throw new Error(`${entryPath}.id cannot be empty.`)
    if (ids.has(id)) throw new Error(`${path} has duplicate id "${id}".`)
    ids.add(id)
    const task: CampaignTaskRecord = {
      ...raw,
      id,
      title: requiredString(raw, 'title', entryPath),
      objective: requiredString(raw, 'objective', entryPath),
      locationAreaId: requiredString(raw, 'locationAreaId', entryPath),
      completionFlagKey: requiredString(raw, 'completionFlagKey', entryPath),
    }
    const prerequisites = optionalStringArray(
      raw.prerequisiteTaskIds,
      `${entryPath}.prerequisiteTaskIds`
    )
    const gmGuidance = optionalString(raw, 'gmGuidance', entryPath)
    if (prerequisites) task.prerequisiteTaskIds = prerequisites
    if (gmGuidance !== undefined) task.gmGuidance = gmGuidance
    return task
  })
}

function parseLocale(text: string, locale: string): CampaignRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new Error(
      `${locale} campaigns JSON is invalid: ${error instanceof Error ? error.message : 'Invalid JSON'}`
    )
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} campaigns must be a JSON array.`)
  }
  const ids = new Set<string>()
  return value.map((raw, index) => {
    const path = `${locale} campaign ${index + 1}`
    if (!isObject(raw)) throw new Error(`${path} must be an object.`)
    const id = requiredString(raw, 'id', path).trim()
    if (!id) throw new Error(`${path}.id cannot be empty.`)
    if (ids.has(id))
      throw new Error(`${locale} campaigns has duplicate id "${id}".`)
    ids.add(id)
    const campaign: CampaignRecord = {
      ...raw,
      id,
      title: requiredString(raw, 'title', path),
      summary: requiredString(raw, 'summary', path),
      worldview: requiredString(raw, 'worldview', path),
      presetStory: requiredString(raw, 'presetStory', path),
      presetCharacters: parseCharacters(
        raw.presetCharacters,
        `${path}.presetCharacters`
      ),
      tasks: parseTasks(raw.tasks, `${path}.tasks`),
    }
    const prerequisites = optionalStringArray(
      raw.prerequisiteCampaignIds,
      `${path}.prerequisiteCampaignIds`
    )
    const order = optionalNumber(raw, 'order', path)
    if (prerequisites) campaign.prerequisiteCampaignIds = prerequisites
    if (order !== undefined) campaign.order = order
    return campaign
  })
}

function alignedCampaign(zh: CampaignRecord, en: CampaignRecord) {
  return (
    zh.presetCharacters.length === en.presetCharacters.length &&
    zh.presetCharacters.every(
      (character, index) => character.id === en.presetCharacters[index].id
    ) &&
    zh.tasks.length === en.tasks.length &&
    zh.tasks.every((task, index) => task.id === en.tasks[index].id)
  )
}

export function parseCampaignCollection(
  zhText: string,
  enText: string
): ParsedCampaignCollection {
  try {
    const zh = parseLocale(zhText, 'Chinese')
    const en = parseLocale(enText, 'English')
    if (
      zh.length !== en.length ||
      zh.some(
        (campaign, index) =>
          campaign.id !== en[index].id || !alignedCampaign(campaign, en[index])
      )
    ) {
      return {
        collection: null,
        error:
          'Chinese and English campaigns, preset characters, and tasks must have matching structures. Use JSON mode to repair them.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Campaigns JSON is invalid.',
    }
  }
}

function patchRecord<T extends JsonObject>(
  record: T,
  patch: Record<string, unknown>
): T {
  const next: JsonObject = { ...record }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value as never
  }
  return next as T
}

function nextId(ids: Array<string | undefined>, base: string) {
  const existing = new Set(ids.filter((id): id is string => Boolean(id)))
  if (!existing.has(base)) return base
  let suffix = 2
  while (existing.has(`${base}-${suffix}`)) suffix += 1
  return `${base}-${suffix}`
}

export function addCampaignPair(collection: CampaignCollection) {
  const id = nextId(
    collection.zh.map((campaign) => campaign.id),
    'new-campaign'
  )
  const empty = (): CampaignRecord => ({
    id,
    title: '',
    summary: '',
    worldview: '',
    presetStory: '',
    presetCharacters: [],
    tasks: [],
  })
  return {
    id,
    collection: {
      zh: [...collection.zh, empty()],
      en: [...collection.en, empty()],
    },
  }
}

export function updateCampaignPair(
  collection: CampaignCollection,
  id: string,
  patches: {
    shared?: CampaignSharedPatch
    zh?: CampaignLocalizedPatch
    en?: CampaignLocalizedPatch
  }
): CampaignCollection {
  return {
    zh: collection.zh.map((campaign) =>
      campaign.id === id
        ? patchRecord(
            patchRecord(campaign, patches.shared ?? {}),
            patches.zh ?? {}
          )
        : campaign
    ),
    en: collection.en.map((campaign) =>
      campaign.id === id
        ? patchRecord(
            patchRecord(campaign, patches.shared ?? {}),
            patches.en ?? {}
          )
        : campaign
    ),
  }
}

export function renameCampaignPair(
  collection: CampaignCollection,
  currentId: string,
  input: string
): CampaignCollection {
  const id = input.trim()
  if (!id) throw new Error('Campaign ID cannot be empty.')
  if (
    id !== currentId &&
    collection.zh.some((campaign) => campaign.id === id)
  ) {
    throw new Error(`Campaign ID "${id}" already exists.`)
  }
  return {
    zh: collection.zh.map((campaign) =>
      campaign.id === currentId ? { ...campaign, id } : campaign
    ),
    en: collection.en.map((campaign) =>
      campaign.id === currentId ? { ...campaign, id } : campaign
    ),
  }
}

export function deleteCampaignPair(
  collection: CampaignCollection,
  id: string
): CampaignCollection {
  return {
    zh: collection.zh.filter((campaign) => campaign.id !== id),
    en: collection.en.filter((campaign) => campaign.id !== id),
  }
}

export function addCampaignCharacterPair(
  collection: CampaignCollection,
  campaignId: string
): CampaignCollection {
  const campaign = collection.zh.find((entry) => entry.id === campaignId)
  if (!campaign) return collection
  const id = nextId(
    campaign.presetCharacters.map((character) => character.id),
    'new-character'
  )
  const empty = (): CampaignCharacterRecord => ({
    id,
    name: '',
    summary: '',
  })
  const add = (campaigns: CampaignRecord[]) =>
    campaigns.map((entry) =>
      entry.id === campaignId
        ? {
            ...entry,
            presetCharacters: [...entry.presetCharacters, empty()],
          }
        : entry
    )
  return { zh: add(collection.zh), en: add(collection.en) }
}

export function updateCampaignCharacterPair(
  collection: CampaignCollection,
  campaignId: string,
  index: number,
  patches: {
    shared?: CampaignCharacterSharedPatch
    zh?: CampaignCharacterLocalizedPatch
    en?: CampaignCharacterLocalizedPatch
  }
): CampaignCollection {
  const update = (
    campaigns: CampaignRecord[],
    localized: CampaignCharacterLocalizedPatch
  ) =>
    campaigns.map((campaign) =>
      campaign.id === campaignId
        ? {
            ...campaign,
            presetCharacters: campaign.presetCharacters.map(
              (character, characterIndex) =>
                characterIndex === index
                  ? patchRecord(
                      patchRecord(character, patches.shared ?? {}),
                      localized
                    )
                  : character
            ),
          }
        : campaign
    )
  return {
    zh: update(collection.zh, patches.zh ?? {}),
    en: update(collection.en, patches.en ?? {}),
  }
}

export function deleteCampaignCharacterPair(
  collection: CampaignCollection,
  campaignId: string,
  index: number
): CampaignCollection {
  const remove = (campaigns: CampaignRecord[]) =>
    campaigns.map((campaign) =>
      campaign.id === campaignId
        ? {
            ...campaign,
            presetCharacters: campaign.presetCharacters.filter(
              (_, characterIndex) => characterIndex !== index
            ),
          }
        : campaign
    )
  return { zh: remove(collection.zh), en: remove(collection.en) }
}

export function addCampaignTaskPair(
  collection: CampaignCollection,
  campaignId: string
): CampaignCollection {
  const campaign = collection.zh.find((entry) => entry.id === campaignId)
  if (!campaign) return collection
  const id = nextId(
    campaign.tasks.map((task) => task.id),
    'new-task'
  )
  const empty = (): CampaignTaskRecord => ({
    id,
    title: '',
    objective: '',
    locationAreaId: '',
    completionFlagKey: '',
  })
  const add = (campaigns: CampaignRecord[]) =>
    campaigns.map((entry) =>
      entry.id === campaignId
        ? { ...entry, tasks: [...entry.tasks, empty()] }
        : entry
    )
  return { zh: add(collection.zh), en: add(collection.en) }
}

export function updateCampaignTaskPair(
  collection: CampaignCollection,
  campaignId: string,
  taskId: string,
  patches: {
    shared?: CampaignTaskSharedPatch
    zh?: CampaignTaskLocalizedPatch
    en?: CampaignTaskLocalizedPatch
  }
): CampaignCollection {
  const update = (
    campaigns: CampaignRecord[],
    localized: CampaignTaskLocalizedPatch
  ) =>
    campaigns.map((campaign) =>
      campaign.id === campaignId
        ? {
            ...campaign,
            tasks: campaign.tasks.map((task) =>
              task.id === taskId
                ? patchRecord(
                    patchRecord(task, patches.shared ?? {}),
                    localized
                  )
                : task
            ),
          }
        : campaign
    )
  return {
    zh: update(collection.zh, patches.zh ?? {}),
    en: update(collection.en, patches.en ?? {}),
  }
}

export function renameCampaignTaskPair(
  collection: CampaignCollection,
  campaignId: string,
  currentId: string,
  input: string
): CampaignCollection {
  const id = input.trim()
  if (!id) throw new Error('Campaign task ID cannot be empty.')
  const campaign = collection.zh.find((entry) => entry.id === campaignId)
  if (id !== currentId && campaign?.tasks.some((task) => task.id === id)) {
    throw new Error(`Campaign task ID "${id}" already exists.`)
  }
  const rename = (campaigns: CampaignRecord[]) =>
    campaigns.map((entry) =>
      entry.id === campaignId
        ? {
            ...entry,
            tasks: entry.tasks.map((task) =>
              task.id === currentId ? { ...task, id } : task
            ),
          }
        : entry
    )
  return { zh: rename(collection.zh), en: rename(collection.en) }
}

export function deleteCampaignTaskPair(
  collection: CampaignCollection,
  campaignId: string,
  taskId: string
): CampaignCollection {
  const remove = (campaigns: CampaignRecord[]) =>
    campaigns.map((campaign) =>
      campaign.id === campaignId
        ? {
            ...campaign,
            tasks: campaign.tasks.filter((task) => task.id !== taskId),
          }
        : campaign
    )
  return { zh: remove(collection.zh), en: remove(collection.en) }
}
