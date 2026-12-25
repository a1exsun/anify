import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react'
import { getPageNumbers } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function EditorTablePagination({
  page,
  pageCount,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: {
  page: number
  pageCount: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}) {
  const pageNumbers = getPageNumbers(page, pageCount)

  return (
    <div className='mt-auto flex flex-wrap items-center justify-between gap-4 px-2'>
      <div className='flex items-center gap-2'>
        <Select
          value={String(pageSize)}
          onValueChange={(value) => onPageSizeChange(Number(value))}
        >
          <SelectTrigger className='h-8 w-[70px]' aria-label='Rows per page'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent side='top'>
            {[10, 20, 30, 40, 50].map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className='text-sm font-medium'>Rows per page</span>
        <span className='hidden text-sm text-muted-foreground sm:inline'>
          {total} total
        </span>
      </div>
      <div className='flex items-center gap-4'>
        <span className='text-sm font-medium'>
          Page {page} of {pageCount}
        </span>
        <div className='flex items-center gap-2'>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='hidden size-8 lg:flex'
            disabled={page === 1}
            aria-label='Go to first page'
            onClick={() => onPageChange(1)}
          >
            <ChevronsLeft className='size-4' />
          </Button>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-8'
            disabled={page === 1}
            aria-label='Go to previous page'
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className='size-4' />
          </Button>
          {pageNumbers.map((pageNumber, index) =>
            pageNumber === '...' ? (
              <span
                key={`ellipsis-${index}`}
                className='px-1 text-sm text-muted-foreground'
              >
                ...
              </span>
            ) : (
              <Button
                key={pageNumber}
                type='button'
                variant={page === pageNumber ? 'default' : 'outline'}
                className='h-8 min-w-8 px-2'
                aria-label={`Go to page ${pageNumber}`}
                onClick={() => onPageChange(pageNumber as number)}
              >
                {pageNumber}
              </Button>
            )
          )}
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='size-8'
            disabled={page === pageCount}
            aria-label='Go to next page'
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight className='size-4' />
          </Button>
          <Button
            type='button'
            variant='outline'
            size='icon'
            className='hidden size-8 lg:flex'
            disabled={page === pageCount}
            aria-label='Go to last page'
            onClick={() => onPageChange(pageCount)}
          >
            <ChevronsRight className='size-4' />
          </Button>
        </div>
      </div>
    </div>
  )
}
