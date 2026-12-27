import { useState, type ComponentProps, type ReactNode } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { BilingualField } from './bilingual-field'
import { Field } from './editor-parts'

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

/**
 * The text of a list. It stays as it is typed until the field is left, because a tidied one would
 * lose each space and separator at once. The entry always gets the tidied list.
 */
function useListDraft(
  values: string[],
  separator: string | RegExp,
  joiner: string,
  onChange: (values: string[]) => void
) {
  const [draft, setDraft] = useState<string | null>(null)
  return {
    value: draft ?? values.join(joiner),
    change: (text: string) => {
      setDraft(text)
      const entries = text.split(separator).map((entry) => entry.trim())
      onChange([...new Set(entries.filter(Boolean))])
    },
    leave: () => setDraft(null),
  }
}

/** A list with an entry on each line, or in one line between commas. */
export function ListField({
  label,
  values,
  kind = 'ids',
  placeholder,
  className,
  children,
  onChange,
}: {
  label: string
  values: string[]
  /** Only text may contain commas. */
  kind?: 'ids' | 'inline-ids' | 'text'
  placeholder?: string
  className?: string
  children?: ReactNode
  onChange: (values: string[]) => void
}) {
  const inline = kind === 'inline-ids'
  const list = useListDraft(
    values,
    kind === 'text' ? '\n' : /[\n,]/,
    inline ? ', ' : '\n',
    onChange
  )
  const Control = inline ? Input : Textarea
  return (
    <Field label={label} className={className}>
      <Control
        aria-label={label}
        value={list.value}
        placeholder={placeholder}
        className={cn(
          !inline && 'min-h-24',
          kind !== 'text' && 'font-mono',
          kind === 'ids' && 'text-xs'
        )}
        onChange={(event: { target: { value: string } }) =>
          list.change(event.target.value)
        }
        onBlur={list.leave}
      />
      {children}
    </Field>
  )
}

/** A list of texts in both languages, with an entry on each line. */
export function BilingualListField({
  zhValues,
  enValues,
  onZhChange,
  onEnChange,
  ...props
}: Pick<
  ComponentProps<typeof BilingualField>,
  'label' | 'zhPlaceholder' | 'enPlaceholder'
> & {
  zhValues: string[]
  enValues: string[]
  onZhChange: (values: string[]) => void
  onEnChange: (values: string[]) => void
}) {
  const zh = useListDraft(zhValues, '\n', '\n', onZhChange)
  const en = useListDraft(enValues, '\n', '\n', onEnChange)
  return (
    <div
      onBlur={() => {
        zh.leave()
        en.leave()
      }}
    >
      <BilingualField
        {...props}
        multiline
        required={zhValues.length > 0 || enValues.length > 0}
        zhValue={zh.value}
        enValue={en.value}
        onZhChange={zh.change}
        onEnChange={en.change}
      />
    </div>
  )
}
