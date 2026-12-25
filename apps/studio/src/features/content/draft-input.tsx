import { useState, type ComponentProps } from 'react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'

/**
 * Renames an entry when the field is left. The form around it must keep its React key, because a
 * new form would take the focus and the next characters away from the field chosen meanwhile.
 */
export function IdInput({
  id,
  onRename,
}: {
  id: string
  /** Throws an error with the reason when the new ID is refused. */
  onRename: (nextId: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      className='font-mono'
      value={draft ?? id}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const nextId = draft?.trim()
        setDraft(null)
        if (nextId === undefined || nextId === id) return
        try {
          onRename(nextId)
        } catch (error) {
          toast.error(
            error instanceof Error ? error.message : 'Unable to change the ID.'
          )
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') setDraft(null)
      }}
    />
  )
}

/**
 * Shows exactly what is typed until the field is left, so that it can be empty meanwhile. The entry
 * always gets the number that `onChange` makes of it, and the field shows that number afterwards.
 */
export function NumberInput({
  value,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'onBlur'>) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      {...props}
      type='number'
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value)
        onChange?.(event)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
