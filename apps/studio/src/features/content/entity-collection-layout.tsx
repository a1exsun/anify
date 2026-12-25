import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUpDown,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EditorTablePagination } from './editor-table-pagination'
import { useDeleteEntries } from './use-delete-entries'

type EntityCollectionRow = {
  id: string
  title: string
  searchText?: string
  cells: Record<string, ReactNode>
}

type EntityCollectionColumn = {
  key: string
  label: string
  className?: string
  hideable?: boolean
}

export function EntityCollectionList({
  title,
  description,
  addLabel,
  rows,
  columns,
  actions,
  emptyMessage,
  onAdd,
  onOpen,
  onDelete,
  onDeleteMany,
}: {
  title: string
  description: string
  addLabel: string
  rows: EntityCollectionRow[]
  columns: EntityCollectionColumn[]
  actions?: ReactNode
  emptyMessage: string
  onAdd: () => void
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onDeleteMany: (ids: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedRows, setSelectedRows] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(
    () =>
      Object.fromEntries(columns.map((column) => [column.key, true] as const))
  )
  const normalizedQuery = query.trim().toLowerCase()
  const filteredRows = useMemo(
    () =>
      rows
        .filter((row) =>
          `${row.id} ${row.title} ${row.searchText ?? ''}`
            .toLowerCase()
            .includes(normalizedQuery)
        )
        .sort((left, right) => {
          const comparison = left.title.localeCompare(right.title, 'en')
          return sortDirection === 'asc' ? comparison : -comparison
        }),
    [normalizedQuery, rows, sortDirection]
  )
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filteredRows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )
  const pageIds = pageRows.map((row) => row.id)
  const allVisibleSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedRows.includes(id))
  const shownColumns = columns.filter(
    (column) => !column.hideable || visibleColumns[column.key]
  )

  const { confirmDelete, confirmationDialog } = useDeleteEntries()
  const removeOne = (row: EntityCollectionRow) =>
    confirmDelete(`"${row.title}"`, [row.id], () => {
      onDelete(row.id)
      setSelectedRows((current) => current.filter((id) => id !== row.id))
    })

  const removeSelected = () => {
    onDeleteMany(selectedRows)
    setSelectedRows([])
  }

  return (
    <div className='flex min-h-[34rem] min-w-0 flex-col gap-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-2xl font-bold tracking-tight'>{title}</h2>
          <p className='text-sm text-muted-foreground'>{description}</p>
        </div>
        <div className='flex flex-wrap items-center justify-end gap-2'>
          {actions}
          <Button type='button' onClick={onAdd}>
            {addLabel} <Plus className='size-4' />
          </Button>
        </div>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-1 flex-wrap items-center gap-2'>
          <div className='relative max-w-sm min-w-56 flex-1'>
            <Search className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
            <Input
              value={query}
              className='ps-9 shadow-none'
              placeholder={`Filter ${title.toLowerCase()}...`}
              aria-label={`Filter ${title.toLowerCase()}`}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
            />
          </div>
        </div>
        <div className='flex items-center gap-2'>
          <DeleteSelectedButton ids={selectedRows} onDelete={removeSelected} />
          {columns.some((column) => column.hideable) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type='button' variant='outline' size='sm'>
                  <SlidersHorizontal className='size-4' /> View
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end'>
                <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                {columns
                  .filter((column) => column.hideable)
                  .map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.key}
                      checked={visibleColumns[column.key]}
                      onCheckedChange={(checked) =>
                        setVisibleColumns((current) => ({
                          ...current,
                          [column.key]: Boolean(checked),
                        }))
                      }
                    >
                      {column.label}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className='overflow-x-auto rounded-lg border bg-card'>
        <Table className='min-w-[860px]'>
          <TableHeader>
            <TableRow className='hover:bg-transparent'>
              <TableHead className='w-11'>
                <Checkbox
                  checked={
                    allVisibleSelected ||
                    (pageIds.some((id) => selectedRows.includes(id)) &&
                      'indeterminate')
                  }
                  aria-label={`Select all visible ${title.toLowerCase()}`}
                  onCheckedChange={(checked) =>
                    setSelectedRows((current) =>
                      checked
                        ? [...new Set([...current, ...pageIds])]
                        : current.filter((id) => !pageIds.includes(id))
                    )
                  }
                />
              </TableHead>
              <TableHead>
                <button
                  type='button'
                  className='flex items-center gap-1.5 font-medium hover:text-foreground'
                  aria-label='Sort Name'
                  onClick={() =>
                    setSortDirection((current) =>
                      current === 'asc' ? 'desc' : 'asc'
                    )
                  }
                >
                  Name
                  <ArrowUpDown className='size-3.5' />
                </button>
              </TableHead>
              {shownColumns.map((column) => (
                <TableHead key={column.key} className={column.className}>
                  {column.label}
                </TableHead>
              ))}
              <TableHead className='w-14' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.length === 0 ? (
              <EmptyRow colSpan={3 + shownColumns.length}>
                {rows.length === 0
                  ? emptyMessage
                  : `No ${title.toLowerCase()} match this filter.`}
              </EmptyRow>
            ) : (
              pageRows.map((row) => {
                const isSelected = selectedRows.includes(row.id)
                return (
                  <TableRow
                    key={row.id}
                    data-state={isSelected ? 'selected' : undefined}
                    className='group'
                    onDoubleClick={() => onOpen(row.id)}
                  >
                    <TableCell>
                      <Checkbox
                        checked={isSelected}
                        aria-label={`Select ${row.id}`}
                        onCheckedChange={(checked) =>
                          setSelectedRows((current) =>
                            checked
                              ? [...new Set([...current, row.id])]
                              : current.filter((id) => id !== row.id)
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className='max-w-52'>
                      <button
                        type='button'
                        className='block max-w-full text-left font-medium hover:underline'
                        onClick={() => onOpen(row.id)}
                      >
                        <span className='block truncate'>
                          {row.title || row.id}
                        </span>
                      </button>
                    </TableCell>
                    {shownColumns.map((column) => (
                      <TableCell key={column.key}>
                        {row.cells[column.key]}
                      </TableCell>
                    ))}
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type='button'
                            size='icon'
                            variant='ghost'
                            className='size-8 opacity-70 group-hover:opacity-100'
                            aria-label={`Actions for ${row.id}`}
                          >
                            <MoreHorizontal className='size-4' />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end'>
                          <DropdownMenuItem onSelect={() => onOpen(row.id)}>
                            Edit entry
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant='destructive'
                            onSelect={() => removeOne(row)}
                          >
                            Delete from both languages
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <EditorTablePagination
        page={currentPage}
        pageCount={pageCount}
        pageSize={pageSize}
        total={filteredRows.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setPage(1)
        }}
      />
      {confirmationDialog}
    </div>
  )
}

export function EntityEditorHeader({
  title,
  id,
  actions,
  backLabel,
  onBack,
}: {
  title: string
  id: string
  actions?: ReactNode
  backLabel: string
  onBack: () => void
}) {
  return (
    <div className='flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
      <div className='flex min-w-0 items-center gap-3'>
        <Button
          type='button'
          size='icon'
          variant='outline'
          aria-label={backLabel}
          onClick={onBack}
        >
          <ArrowLeft className='size-4' />
        </Button>
        <div className='min-w-0'>
          <h2 className='truncate text-xl font-semibold tracking-tight'>
            {title || id}
          </h2>
          <p className='truncate font-mono text-xs text-muted-foreground'>
            {id}
          </p>
        </div>
      </div>
      <div className='flex flex-wrap items-center justify-end gap-2'>
        {actions}
      </div>
    </div>
  )
}

export function DeleteEntryButton({
  id,
  name,
  onDelete,
}: {
  id: string
  name: string
  onDelete: () => void
}) {
  const { confirmDelete, confirmationDialog } = useDeleteEntries()
  return (
    <>
      <Button
        type='button'
        variant='destructive'
        size='sm'
        onClick={() => confirmDelete(`"${name || id}"`, [id], onDelete)}
      >
        <Trash2 className='size-4' /> Delete
      </Button>
      {confirmationDialog}
    </>
  )
}

export function DeleteSelectedButton({
  ids,
  onDelete,
}: {
  ids: string[]
  onDelete: () => void
}) {
  const { confirmDelete, confirmationDialog } = useDeleteEntries()
  if (ids.length === 0) return null
  const entries = ids.length === 1 ? '1 entry' : `${ids.length} entries`
  return (
    <>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='text-destructive hover:text-destructive'
        onClick={() => confirmDelete(entries, ids, onDelete)}
      >
        <Trash2 className='size-4' /> Delete {ids.length}
      </Button>
      {confirmationDialog}
    </>
  )
}

export function EmptyRow({
  colSpan,
  children,
}: {
  colSpan: number
  children: ReactNode
}) {
  return (
    <TableRow>
      <TableCell
        colSpan={colSpan}
        className='h-32 text-center text-muted-foreground'
      >
        {/* The table is wider than a phone; sticky keeps the text in view. */}
        <span className='sticky inset-x-2 inline-block max-w-[80vw] whitespace-normal'>
          {children}
        </span>
      </TableCell>
    </TableRow>
  )
}
