import { studioApi } from '@/api/studio-api'
import type { World } from './data/schema'

export const worldsApi = {
  getAll: async (): Promise<World[]> => {
    const response = await studioApi<{ worlds: World[] }>('/api/worlds')
    return response.worlds
  },

  create: async (name: string): Promise<World> => {
    return (
      await studioApi<{ world: World }>('/api/worlds', {
        method: 'POST',
        body: JSON.stringify({ name }),
      })
    ).world
  },

  delete: async (id: string): Promise<void> => {
    await studioApi<void>(`/api/worlds/${id}`, { method: 'DELETE' })
  },
}
