import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { StudioApiError } from '@/api/studio-api'
import { worldsKeys } from '@/features/worlds/hooks/use-worlds'
import { contentApi } from './api'
import { issueText } from './issue-text'
import type { WorldSourceResponse, WorldSourceSnapshot } from './types'

export const isRevisionConflict = (error: unknown) =>
  error instanceof StudioApiError && error.status === 409

const contentKeys = {
  all: ['content'] as const,
  source: (worldId: string) => [...contentKeys.all, worldId, 'source'] as const,
}

export function useWorldSourceQuery(worldId: string | null) {
  return useQuery({
    queryKey: contentKeys.source(worldId || ''),
    queryFn: () => contentApi.getSource(worldId!),
    enabled: Boolean(worldId),
  })
}

export function useSaveWorldSourceMutation(worldId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      baseRevision,
      source,
    }: {
      baseRevision: number
      source: WorldSourceSnapshot
    }) => contentApi.saveSource(worldId, baseRevision, source),
    onSuccess: async ({ revision }, { source }) => {
      const queryKey = contentKeys.source(worldId)
      // A read that started before the save would bring the old revision back.
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<WorldSourceResponse>(
        queryKey,
        (current) => current && { ...current, baseRevision: revision, source }
      )
      queryClient.invalidateQueries({ queryKey: worldsKeys.all })
      toast.success('Draft saved')
    },
    onError: (error) => {
      if (!isRevisionConflict(error)) toast.error(issueText(error.message))
    },
  })
}

export function usePublishWorldMutation(worldId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (expectedRevision: number) =>
      contentApi.publish(worldId, expectedRevision),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: contentKeys.source(worldId) })
      queryClient.invalidateQueries({ queryKey: worldsKeys.all })
      toast.success(`Revision ${result.revision} published`)
    },
    onError: (error) => toast.error(issueText(error.message)),
  })
}
