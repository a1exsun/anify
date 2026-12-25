import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { worldsApi } from '../api'

export const worldsKeys = {
  all: ['worlds'] as const,
  list: () => [...worldsKeys.all, 'list'] as const,
}

export function useWorldsQuery() {
  return useQuery({
    queryKey: worldsKeys.list(),
    queryFn: () => worldsApi.getAll(),
  })
}

export function useCreateWorldMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => worldsApi.create(name),
    onSuccess: () => {
      toast.success('World created')
      // The list must have the new world before it can be selected.
      return queryClient.invalidateQueries({ queryKey: worldsKeys.all })
    },
    onError: (error) => toast.error(error.message),
  })
}

export function useDeleteWorldMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => worldsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: worldsKeys.all })
      toast.success('World deleted')
    },
    onError: (error) => toast.error(error.message),
  })
}
