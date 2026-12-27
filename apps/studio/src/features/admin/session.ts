import { useQuery } from '@tanstack/react-query'
import { studioApi } from '@/api/studio-api'
import { useAuthStore } from '@/stores/auth-store'

export function useStudioSession() {
  const uid = useAuthStore((state) => state.user?.uid)
  return useQuery({
    queryKey: ['studio-session', uid],
    queryFn: ({ signal }) =>
      studioApi<{
        uid: string
        role: 'member' | 'admin'
        /** Whether this Studio can submit worlds to a repository. */
        repository: boolean
      }>('/api/session', { signal }),
    enabled: Boolean(uid),
    staleTime: 0,
  })
}
