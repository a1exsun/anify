import type { ReactNode } from 'react'
import { ArrowUpDown, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

export function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}

export function SortableHeader({
  label,
  active,
  direction,
  onClick,
}: {
  label: string
  active: boolean
  direction: 'asc' | 'desc'
  onClick: () => void
}) {
  return (
    <button
      type='button'
      className='flex items-center gap-1.5 font-medium hover:text-foreground'
      aria-label={`Sort ${label} ${
        active && direction === 'asc' ? 'descending' : 'ascending'
      }`}
      onClick={onClick}
    >
      {label}
      <ArrowUpDown
        className={cn('size-3.5', active ? 'opacity-100' : 'opacity-45')}
      />
    </button>
  )
}

export function DeleteButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      type='button'
      size='icon'
      variant='outline'
      aria-label={label}
      onClick={onClick}
    >
      <Trash2 className='size-4' />
    </Button>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className='rounded-md border border-dashed p-4 text-sm text-muted-foreground'>
      {children}
    </p>
  )
}

export function ReferenceList({
  id,
  values,
}: {
  id: string
  values: string[]
}) {
  return (
    <datalist id={id}>
      {values.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  )
}
