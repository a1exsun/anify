import type { JsonObject, JsonValue } from './types'

export const SCENE_CATALOG_TYPES = ['indoor', 'outdoor', 'fantasy'] as const

type Vector3Record = JsonObject & { x: number; y: number; z: number }

export type SceneRecord = JsonObject & {
  id: string
  name: string
  splatUrl: string
  spawnPosition: Vector3Record
  floorY: number
  walls: JsonValue[]
  interactionPoints: JsonValue[]
}

export type SceneCollection = {
  zh: Record<string, SceneRecord>
  en: Record<string, SceneRecord>
}

export type SceneSharedPatch = Partial<{
  splatUrl: string
  spawnPosition: Vector3Record
  spawnRotation: number | undefined
  floorY: number
  cameraHeight: number | undefined
  groundY: number | undefined
  ambientLight: number | undefined
  skybox: string | undefined
}>

export type SceneLocalizedPatch = Partial<{
  name: string
  description: string | undefined
}>

export type SceneCatalogRecord = JsonObject & {
  id: string
  name: string
  description: string
  thumbnail: string
  sceneId: string
  type: string
  isUnlocked: boolean
}

export type SceneCatalogCollection = {
  zh: SceneCatalogRecord[]
  en: SceneCatalogRecord[]
}

export type SceneCatalogSharedPatch = Partial<{
  thumbnail: string
  sceneId: string
  type: string
  isUnlocked: boolean
}>

export type SceneCatalogLocalizedPatch = Partial<{
  name: string
  description: string
}>

type Parsed<T> =
  | { collection: T; error: null }
  | { collection: null; error: string }

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseJson(text: string, label: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${label} JSON is invalid: ${message}`)
  }
}

function finiteNumber(value: JsonValue | undefined, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path} must be a finite number.`)
  }
  return value
}

function vector3(value: JsonValue | undefined, path: string): Vector3Record {
  if (!isObject(value)) throw new Error(`${path} must be an object.`)
  return {
    ...value,
    x: finiteNumber(value.x, `${path}.x`),
    y: finiteNumber(value.y, `${path}.y`),
    z: finiteNumber(value.z, `${path}.z`),
  }
}

function parseSceneRecord(
  value: JsonValue,
  key: string,
  path: string
): SceneRecord {
  if (!isObject(value)) throw new Error(`${path} must be an object.`)
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.splatUrl !== 'string'
  ) {
    throw new Error(`${path} needs string id, name, and splatUrl fields.`)
  }
  if (value.id !== key) {
    throw new Error(`${path}.id must match its object key "${key}".`)
  }
  if (!Array.isArray(value.walls) || !Array.isArray(value.interactionPoints)) {
    throw new Error(`${path} needs walls and interactionPoints arrays.`)
  }
  return {
    ...value,
    id: key,
    name: value.name,
    splatUrl: value.splatUrl,
    spawnPosition: vector3(value.spawnPosition, `${path}.spawnPosition`),
    floorY: finiteNumber(value.floorY, `${path}.floorY`),
    walls: value.walls,
    interactionPoints: value.interactionPoints,
  }
}

function parseLocaleScenes(
  text: string,
  locale: string
): Record<string, SceneRecord> {
  const value = parseJson(text, `${locale} scenes`)
  if (!isObject(value))
    throw new Error(`${locale} scenes must be a JSON object.`)
  return Object.fromEntries(
    Object.entries(value).map(([key, scene]) => [
      key,
      parseSceneRecord(scene, key, `${locale} scene "${key}"`),
    ])
  )
}

function sameIds(first: string[], second: string[]): boolean {
  return (
    first.length === second.length && first.every((id) => second.includes(id))
  )
}

export function parseSceneCollection(
  zhText: string,
  enText: string
): Parsed<SceneCollection> {
  try {
    const zh = parseLocaleScenes(zhText, 'Chinese')
    const en = parseLocaleScenes(enText, 'English')
    if (!sameIds(Object.keys(zh), Object.keys(en))) {
      return {
        collection: null,
        error:
          'Chinese and English scenes must contain the same object keys. Use JSON mode to repair them.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error: error instanceof Error ? error.message : 'Scenes JSON is invalid.',
    }
  }
}

function applyPatch<T extends JsonObject>(record: T, patch: object): T {
  const next: JsonObject = { ...record }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next as T
}

function nextId(ids: string[], prefix: string): string {
  if (!ids.includes(prefix)) return prefix
  let suffix = 2
  while (ids.includes(`${prefix}-${suffix}`)) suffix += 1
  return `${prefix}-${suffix}`
}

function emptyScene(id: string): SceneRecord {
  return {
    id,
    name: '',
    description: '',
    splatUrl: '',
    spawnPosition: { x: 0, y: 0, z: 0 },
    floorY: 0,
    walls: [],
    interactionPoints: [],
  }
}

export function addScenePair(collection: SceneCollection): {
  collection: SceneCollection
  id: string
} {
  const id = nextId(Object.keys(collection.zh), 'new-scene')
  return {
    id,
    collection: {
      zh: { ...collection.zh, [id]: emptyScene(id) },
      en: { ...collection.en, [id]: emptyScene(id) },
    },
  }
}

export function updateScenePair(
  collection: SceneCollection,
  id: string,
  patches: {
    shared?: SceneSharedPatch
    zh?: SceneLocalizedPatch
    en?: SceneLocalizedPatch
  }
): SceneCollection {
  const update = (
    scene: SceneRecord,
    localized: SceneLocalizedPatch
  ): SceneRecord =>
    applyPatch(applyPatch(scene, patches.shared ?? {}), localized)
  return {
    zh: { ...collection.zh, [id]: update(collection.zh[id], patches.zh ?? {}) },
    en: { ...collection.en, [id]: update(collection.en[id], patches.en ?? {}) },
  }
}

export function renameScenePair(
  collection: SceneCollection,
  currentId: string,
  nextIdInput: string
): SceneCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Scene ID cannot be empty.')
  if (
    nextId !== currentId &&
    Object.prototype.hasOwnProperty.call(collection.zh, nextId)
  ) {
    throw new Error(`Scene ID "${nextId}" already exists.`)
  }
  const rename = (source: Record<string, SceneRecord>) =>
    Object.fromEntries(
      Object.entries(source).map(([key, scene]) =>
        key === currentId ? [nextId, { ...scene, id: nextId }] : [key, scene]
      )
    )
  return { zh: rename(collection.zh), en: rename(collection.en) }
}

export function deleteScenePair(
  collection: SceneCollection,
  id: string
): SceneCollection {
  const remove = (source: Record<string, SceneRecord>) =>
    Object.fromEntries(Object.entries(source).filter(([key]) => key !== id))
  return { zh: remove(collection.zh), en: remove(collection.en) }
}

function parseLocaleCatalog(
  text: string,
  locale: string
): SceneCatalogRecord[] {
  const value = parseJson(text, `${locale} sceneCatalog`)
  if (!Array.isArray(value)) {
    throw new Error(`${locale} sceneCatalog must be a JSON array.`)
  }
  const ids = new Set<string>()
  return value.map((entry, index) => {
    const path = `${locale} sceneCatalog entry ${index + 1}`
    if (!isObject(entry)) throw new Error(`${path} must be an object.`)
    if (
      typeof entry.id !== 'string' ||
      !entry.id.trim() ||
      typeof entry.name !== 'string' ||
      typeof entry.description !== 'string' ||
      typeof entry.thumbnail !== 'string' ||
      typeof entry.sceneId !== 'string' ||
      typeof entry.type !== 'string' ||
      typeof entry.isUnlocked !== 'boolean'
    ) {
      throw new Error(
        `${path} needs id, name, description, thumbnail, sceneId, type, and isUnlocked.`
      )
    }
    const id = entry.id.trim()
    if (ids.has(id))
      throw new Error(`${locale} sceneCatalog has duplicate id "${id}".`)
    ids.add(id)
    return {
      ...entry,
      id,
      name: entry.name,
      description: entry.description,
      thumbnail: entry.thumbnail,
      sceneId: entry.sceneId,
      type: entry.type,
      isUnlocked: entry.isUnlocked,
    }
  })
}

export function parseSceneCatalogCollection(
  zhText: string,
  enText: string
): Parsed<SceneCatalogCollection> {
  try {
    const zh = parseLocaleCatalog(zhText, 'Chinese')
    const en = parseLocaleCatalog(enText, 'English')
    if (
      !sameIds(
        zh.map(({ id }) => id),
        en.map(({ id }) => id)
      )
    ) {
      return {
        collection: null,
        error:
          'Chinese and English sceneCatalog entries must have the same IDs. Use JSON mode to repair them.',
      }
    }
    const enById = new Map(en.map((entry) => [entry.id, entry]))
    return {
      collection: { zh, en: zh.map(({ id }) => enById.get(id)!) },
      error: null,
    }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error
          ? error.message
          : 'sceneCatalog JSON is invalid.',
    }
  }
}

function emptyCatalogEntry(id: string): SceneCatalogRecord {
  return {
    id,
    name: '',
    description: '',
    thumbnail: '',
    sceneId: '',
    type: 'indoor',
    isUnlocked: true,
  }
}

export function addSceneCatalogPair(collection: SceneCatalogCollection): {
  collection: SceneCatalogCollection
  id: string
} {
  const id = nextId(
    collection.zh.map(({ id }) => id),
    'new-catalog-scene'
  )
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyCatalogEntry(id)],
      en: [...collection.en, emptyCatalogEntry(id)],
    },
  }
}

export function updateSceneCatalogPair(
  collection: SceneCatalogCollection,
  id: string,
  patches: {
    shared?: SceneCatalogSharedPatch
    zh?: SceneCatalogLocalizedPatch
    en?: SceneCatalogLocalizedPatch
  }
): SceneCatalogCollection {
  const update = (
    entry: SceneCatalogRecord,
    localized: SceneCatalogLocalizedPatch
  ) => applyPatch(applyPatch(entry, patches.shared ?? {}), localized)
  return {
    zh: collection.zh.map((entry) =>
      entry.id === id ? update(entry, patches.zh ?? {}) : entry
    ),
    en: collection.en.map((entry) =>
      entry.id === id ? update(entry, patches.en ?? {}) : entry
    ),
  }
}

export function renameSceneCatalogPair(
  collection: SceneCatalogCollection,
  currentId: string,
  nextIdInput: string
): SceneCatalogCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Scene Catalog ID cannot be empty.')
  if (nextId !== currentId && collection.zh.some(({ id }) => id === nextId)) {
    throw new Error(`Scene Catalog ID "${nextId}" already exists.`)
  }
  const rename = (entry: SceneCatalogRecord) =>
    entry.id === currentId ? { ...entry, id: nextId } : entry
  return { zh: collection.zh.map(rename), en: collection.en.map(rename) }
}

export function deleteSceneCatalogPair(
  collection: SceneCatalogCollection,
  id: string
): SceneCatalogCollection {
  return {
    zh: collection.zh.filter((entry) => entry.id !== id),
    en: collection.en.filter((entry) => entry.id !== id),
  }
}

export function finiteInput(input: string, fallback = 0): number {
  const value = Number(input)
  return Number.isFinite(value) ? value : fallback
}
