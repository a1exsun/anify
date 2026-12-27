import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { StudioApiError } from '@/api/studio-api'
import { worldsKeys } from '@/features/worlds/hooks/use-worlds'
import { contentApi } from './api'
import type { WorldSourceResponse, WorldSource } from './types'

export const isRevisionConflict = (error: unknown) =>
  error instanceof StudioApiError && error.status === 409

const contentKeys = {
  all: ['content'] as const,
  source: (worldId: string) => [...contentKeys.all, worldId, 'source'] as const,
  revisions: (worldId: string, current: number) =>
    [...contentKeys.all, worldId, 'revisions', current] as const,
}

export function useWorldSourceQuery(worldId: string | null) {
  return useQuery({
    queryKey: contentKeys.source(worldId || ''),
    queryFn: () => contentApi.getSource(worldId!),
    enabled: Boolean(worldId),
  })
}

/** The saved versions of a world, read again after every save. */
export function useRevisionsQuery(
  worldId: string,
  current: number,
  enabled: boolean
) {
  return useQuery({
    queryKey: contentKeys.revisions(worldId, current),
    queryFn: () => contentApi.getRevisions(worldId),
    enabled,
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
      source: WorldSource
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
  })
}

export function useSubmitWorldMutation(worldId: string) {
  return useMutation({
    mutationFn: (expectedRevision: number) =>
      contentApi.submit(worldId, expectedRevision),
  })
}

/** Saves an old revision as the newest draft, or what players get now. */
export function useRestoreMutation(worldId: string) {
  const save = useSaveWorldSourceMutation(worldId)
  return useMutation({
    mutationFn: async ({
      baseRevision,
      revision,
    }: {
      baseRevision: number
      revision?: number
    }) => {
      const { source } = await (revision
        ? contentApi.getRevision(worldId, revision)
        : contentApi.getPublished(worldId))
      return save.mutateAsync({ baseRevision, source })
    },
  })
}
