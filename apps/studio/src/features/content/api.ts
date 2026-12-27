import { studioApi } from '@/api/studio-api'
import type { WorldSourceResponse, WorldSource } from './types'

export const contentApi = {
  getSource: (worldId: string) =>
    studioApi<WorldSourceResponse>(`/api/worlds/${worldId}/source`),

  saveSource: (worldId: string, baseRevision: number, source: WorldSource) =>
    studioApi<{ revision: number }>(`/api/worlds/${worldId}/source`, {
      method: 'PUT',
      body: JSON.stringify({ baseRevision, source }),
    }),

  getRevisions: (worldId: string) =>
    studioApi<{ revisions: { revision: number; createdAt: string }[] }>(
      `/api/worlds/${worldId}/revisions`
    ),

  getRevision: (worldId: string, revision: number) =>
    studioApi<{ source: WorldSource }>(
      `/api/worlds/${worldId}/revisions/${revision}`
    ),

  /** What players get now. */
  getPublished: (worldId: string) =>
    studioApi<{ source: WorldSource }>(`/api/worlds/${worldId}/published`),

  /** The address is null when the repository has exactly this world already. */
  submit: (worldId: string, expectedRevision: number) =>
    studioApi<{ pullRequest: string | null }>(`/api/worlds/${worldId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision, licence: 'CC-BY-4.0' }),
    }),
}
