import type { WorldSource } from '@anify/module-contract/check'

export type {
  JsonObject,
  JsonValue,
  WorldSource,
} from '@anify/module-contract/check'
export type StudioLocale = 'en' | 'zh'

export interface WorldSourceResponse {
  baseRevision: number
  publishedRevision: number | null
  source: WorldSource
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
