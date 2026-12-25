import type { UseQueryResult } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'

/** Why a read failed, with a button to read again. Shows nothing without an error. */
export function QueryError({
  query,
}: {
  query: Pick<UseQueryResult, 'error' | 'isFetching' | 'refetch'>
}) {
  if (!query.error) return null
  return (
    <div role='alert' className='flex flex-wrap items-center gap-3'>
      <p className='text-destructive'>{query.error.message}</p>
      <Button
        variant='outline'
        size='sm'
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        Try again
      </Button>
    </div>
  )
}
