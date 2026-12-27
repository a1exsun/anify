import type { WorldSource } from '@anify/module-contract/check'

export type {
  JsonObject,
  JsonValue,
  WorldSource,
} from '@anify/module-contract/check'
export type StudioLocale = 'en' | 'zh'

export interface WorldSourceResponse {
  baseRevision: number
  source: WorldSource
  updatedAt: string
  updatedBy: string
}
