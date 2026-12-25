import { studioApi } from '@/api/studio-api'
import type {
  PublishResult,
  WorldSourceResponse,
  WorldSourceSnapshot,
} from './types'

export const contentApi = {
  getSource: (worldId: string) =>
    studioApi<WorldSourceResponse>(`/api/worlds/${worldId}/source`),

  saveSource: (
    worldId: string,
    baseRevision: number,
    source: WorldSourceSnapshot
  ) =>
    studioApi<{ revision: number }>(`/api/worlds/${worldId}/source`, {
      method: 'PUT',
      body: JSON.stringify({ baseRevision, source }),
    }),

  publish: (worldId: string, expectedRevision: number) =>
    studioApi<PublishResult>(`/api/worlds/${worldId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    }),
}
