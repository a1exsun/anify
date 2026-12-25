import { studioApi } from '@/api/studio-api'
import type { Collaborator } from './data/schema'

export const collaboratorsApi = {
  getByWorld: async (worldId: string): Promise<Collaborator[]> =>
    (
      await studioApi<{ members: Collaborator[] }>(
        `/api/worlds/${worldId}/members`
      )
    ).members,

  add: async (worldId: string, email: string): Promise<void> => {
    await studioApi(`/api/worlds/${worldId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  },

  promote: async (worldId: string, userId: string): Promise<void> => {
    await studioApi<void>(
      `/api/admin/worlds/${worldId}/members/${userId}/promote`,
      { method: 'POST' }
    )
  },

  remove: async (worldId: string, userId: string): Promise<void> => {
    await studioApi<void>(`/api/worlds/${worldId}/members/${userId}`, {
      method: 'DELETE',
    })
  },
}
