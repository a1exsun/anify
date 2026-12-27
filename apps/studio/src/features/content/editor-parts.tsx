import { useId, type ReactNode } from 'react'
import { ArrowUpDown, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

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

/** A list of entries with a button that adds one. */
export function SectionCard({
  title,
  hint,
  addLabel,
  onAdd,
  children,
}: {
  title: string
  hint?: string
  addLabel: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <div>
          <CardTitle className='text-base'>{title}</CardTitle>
          {hint && <p className='mt-1 text-xs text-muted-foreground'>{hint}</p>}
        </div>
        <Button type='button' size='sm' variant='outline' onClick={onAdd}>
          <Plus className='size-4' /> {addLabel}
        </Button>
      </CardHeader>
      <CardContent className='space-y-4'>{children}</CardContent>
    </Card>
  )
}

export function SwitchRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string
  description?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className='flex items-center justify-between gap-3 rounded-md border px-3 py-2.5'>
      <div className='space-y-1'>
        <Label htmlFor={id}>{label}</Label>
        {description && (
          <p id={`${id}-description`} className='text-xs text-muted-foreground'>
            {description}
          </p>
        )}
      </div>
      <Switch
        id={id}
        aria-describedby={description && `${id}-description`}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
    </div>
  )
}
