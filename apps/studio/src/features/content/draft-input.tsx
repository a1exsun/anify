import { useState } from 'react'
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
