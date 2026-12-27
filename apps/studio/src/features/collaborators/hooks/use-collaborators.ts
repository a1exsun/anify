import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { worldsKeys } from '@/features/worlds/hooks/use-worlds'
import { collaboratorsApi } from '../api'

const collaboratorsKeys = {
  all: ['collaborators'] as const,
  byWorld: (worldId: string) => [...collaboratorsKeys.all, worldId] as const,
}

export function useCollaboratorsQuery(worldId: string) {
  return useQuery({
    queryKey: collaboratorsKeys.byWorld(worldId),
    queryFn: () => collaboratorsApi.getByWorld(worldId),
    enabled: Boolean(worldId),
  })
}

export function useAddCollaboratorMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ worldId, email }: { worldId: string; email: string }) =>
      collaboratorsApi.add(worldId, email),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collaboratorsKeys.byWorld(variables.worldId),
      })
      toast.success('Editor added')
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useRemoveCollaboratorMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ worldId, userId }: { worldId: string; userId: string }) =>
      collaboratorsApi.remove(worldId, userId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collaboratorsKeys.byWorld(variables.worldId),
      })
      toast.success('Editor removed')
    },
    onError: (error) => toast.error(error.message),
  })
}

/** Removes the user from a world of somebody else. */
export function useLeaveWorldMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ worldId, userId }: { worldId: string; userId: string }) =>
      collaboratorsApi.remove(worldId, userId),
    onSuccess: () => {
      toast.success('已退出这个世界。You left the world.')
      return queryClient.invalidateQueries({ queryKey: worldsKeys.all })
    },
    onError: (error) => toast.error(error.message),
  })
}

export function usePromoteCollaboratorMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ worldId, userId }: { worldId: string; userId: string }) =>
      collaboratorsApi.promote(worldId, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: collaboratorsKeys.all })
      toast.success('Editor promoted to Studio admin')
    },
    onError: (error) => toast.error(error.message),
  })
}
