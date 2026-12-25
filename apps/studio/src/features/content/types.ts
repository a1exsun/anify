type JsonPrimitive = boolean | null | number | string
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }
export type StudioLocale = 'en' | 'zh'

interface WorldLocaleSource {
  metadata: JsonObject
  campaigns: JsonValue[]
  sceneCatalog: JsonValue[]
  documents: JsonObject
}

export interface WorldSourceSnapshot {
  schemaVersion: 1
  worldId: string
  locales: Record<StudioLocale, WorldLocaleSource>
}

export interface WorldSourceResponse {
  baseRevision: number
  publishedRevision: number | null
  source: WorldSourceSnapshot
  updatedAt: string
  updatedBy: string
}

export interface PublishResult {
  bundleBytes: number
  key: string
  publishedAt: string
  revision: number
  sourceHash: string
}
