import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, CircleAlert, Languages } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type BilingualFieldProps = {
  label: string
  description?: ReactNode
  zhValue: string
  enValue: string
  required?: boolean
  multiline?: boolean
  zhPlaceholder?: string
  enPlaceholder?: string
  minHeightClassName?: string
  onZhChange: (value: string) => void
  onEnChange: (value: string) => void
}

export function BilingualRequirement() {
  return (
    <div className='flex items-start gap-2 text-sm text-muted-foreground'>
      <Languages className='mt-0.5 size-4 shrink-0' />
      <p>
        Localized text is used in player-facing content and AI context, so
        fields with a 中文 / EN switch require both languages.
      </p>
    </div>
  )
}

export function BilingualField({
  label,
  description,
  zhValue,
  enValue,
  required = false,
  multiline = false,
  zhPlaceholder,
  enPlaceholder,
  minHeightClassName = 'min-h-24',
  onZhChange,
  onEnChange,
}: BilingualFieldProps) {
  const [activeLanguage, setActiveLanguage] = useState<'zh' | 'en'>('zh')
  const inputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const refocusAfterLanguageChange = useRef(false)
  const zhMissing = required && !zhValue.trim()
  const enMissing = required && !enValue.trim()
  const fieldId = useId()
  const activeValue = activeLanguage === 'zh' ? zhValue : enValue
  const activeMissing = activeLanguage === 'zh' ? zhMissing : enMissing
  const activePlaceholder =
    activeLanguage === 'zh' ? zhPlaceholder : enPlaceholder
  const activeLabel = activeLanguage === 'zh' ? '中文' : 'English'
  const activeOnChange = activeLanguage === 'zh' ? onZhChange : onEnChange

  useEffect(() => {
    if (!refocusAfterLanguageChange.current) return
    refocusAfterLanguageChange.current = false
    const control = multiline ? textareaRef.current : inputRef.current
    control?.focus()
    control?.setSelectionRange(activeValue.length, activeValue.length)
  }, [activeLanguage, activeValue.length, multiline])

  const selectLanguage = (language: 'zh' | 'en') => {
    if (language === activeLanguage) {
      const control = multiline ? textareaRef.current : inputRef.current
      control?.focus()
      return
    }
    refocusAfterLanguageChange.current = true
    setActiveLanguage(language)
  }

  return (
    <fieldset className='min-w-0 space-y-3'>
      <div className='flex min-w-0 flex-wrap items-start justify-between gap-3'>
        <div className='min-w-0'>
          <legend className='flex items-center gap-2 text-sm font-medium'>
            <Languages className='size-4 text-muted-foreground' />
            {label}
            {required && <span className='text-destructive'>*</span>}
          </legend>
          {description && (
            <p className='mt-1 text-xs text-muted-foreground'>{description}</p>
          )}
        </div>

        <div
          role='tablist'
          aria-label={`${label} language`}
          className='inline-flex shrink-0 rounded-md border bg-muted/40 p-1'
        >
          <LanguageTab
            language='zh'
            label='中文'
            selected={activeLanguage === 'zh'}
            missing={zhMissing}
            panelId={`${fieldId}-panel`}
            onSelect={selectLanguage}
          />
          <LanguageTab
            language='en'
            label='EN'
            selected={activeLanguage === 'en'}
            missing={enMissing}
            panelId={`${fieldId}-panel`}
            onSelect={selectLanguage}
          />
        </div>
      </div>

      <div
        id={`${fieldId}-panel`}
        role='tabpanel'
        aria-label={`${label} ${activeLabel}`}
        className='min-w-0'
      >
        {multiline ? (
          <Textarea
            ref={textareaRef}
            id={`${fieldId}-input`}
            value={activeValue}
            aria-invalid={activeMissing}
            aria-required={required || undefined}
            placeholder={activePlaceholder}
            className={cn(
              'max-w-full min-w-0',
              minHeightClassName,
              activeMissing &&
                'border-destructive focus-visible:ring-destructive/30'
            )}
            onChange={(event) => activeOnChange(event.target.value)}
          />
        ) : (
          <Input
            ref={inputRef}
            id={`${fieldId}-input`}
            value={activeValue}
            aria-invalid={activeMissing}
            aria-required={required || undefined}
            placeholder={activePlaceholder}
            className={cn(
              'max-w-full min-w-0',
              activeMissing &&
                'border-destructive focus-visible:ring-destructive/30'
            )}
            onChange={(event) => activeOnChange(event.target.value)}
          />
        )}
      </div>
    </fieldset>
  )
}

function LanguageTab({
  language,
  label,
  selected,
  missing,
  panelId,
  onSelect,
}: {
  language: 'zh' | 'en'
  label: string
  selected: boolean
  missing: boolean
  panelId: string
  onSelect: (language: 'zh' | 'en') => void
}) {
  return (
    <button
      type='button'
      role='tab'
      aria-selected={selected}
      aria-controls={panelId}
      aria-invalid={missing || undefined}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors',
        'focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        selected
          ? 'bg-background text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground',
        missing && !selected && 'text-destructive'
      )}
      onClick={() => onSelect(language)}
    >
      {label}
      {missing ? (
        <CircleAlert className='size-3.5' />
      ) : (
        <Check className='size-3.5 text-emerald-600' />
      )}
    </button>
  )
}
