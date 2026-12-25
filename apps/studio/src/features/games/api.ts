import { gameOrigin, isPreviewUrl } from '@/frame-policy'
import { studioApi } from '@/api/studio-api'

export type GameVersion = {
  pointId: string
  kind: 'game'
  title: string
  version: string
  published: boolean
  revision: number
}

const post = <T>(path: string, body: FormData | Record<string, unknown>) =>
  studioApi<T>(path, {
    method: 'POST',
    body: body instanceof FormData ? body : JSON.stringify(body),
  })

/** Null keeps private play off; see VITE_GAME_ORIGIN. */
export const playOrigin = gameOrigin(import.meta.env)

export const gamesApi = {
  list: () =>
    studioApi<{ points: GameVersion[]; canPublish: boolean }>(
      '/api/game-points'
    ),

  upload: (file: File) => {
    const body = new FormData()
    body.set('file', file)
    return post<{ pointId: string; title: string }>('/api/game-packages', body)
  },

  // The message never includes the address: it carries a ticket.
  launch: async (pointId: string) => {
    if (!playOrigin) throw new Error('Private play is not configured')
    const { entryUrl } = await post<{ entryUrl: unknown }>(
      '/api/game-points/launch',
      { pointId }
    )
    if (!isPreviewUrl(entryUrl, playOrigin)) {
      throw new Error('The game is not on the configured game site')
    }
    return entryUrl
  },

  publish: ({ pointId, revision }: GameVersion) =>
    post<void>('/api/game-points/publish', { pointId, revision }),

  unpublish: ({ pointId }: GameVersion) =>
    post<void>('/api/game-points/unpublish', { pointId }),
}
