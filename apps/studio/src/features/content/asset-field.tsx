import { useId, useState } from 'react'
import {
  ASSET_HINT,
  isWrongAsset,
  type AssetKind,
} from '@anify/module-contract'
import { ImageIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { resolveAnifyAssetUrl } from './asset-preview'

type AssetInputProps = {
  label: string
  value: string
  kind?: AssetKind
  placeholder?: string
  className?: string
  onChange: (value: string) => void
}

/** The address of a file. A wrong one gets a hint while it is typed. */
export function AssetInput({
  label,
  value,
  kind = 'image',
  placeholder = '/r2/…',
  className,
  onChange,
}: AssetInputProps) {
  const id = useId()
  const wrong = isWrongAsset(value, kind)
  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={wrong || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => {
          if (value !== value.trim()) onChange(value.trim())
        }}
      />
      <p
        id={`${id}-hint`}
        role='status'
        className='text-xs text-destructive empty:hidden'
      >
        {wrong && ASSET_HINT}
      </p>
    </div>
  )
}

/** A picture, or the words that its address gives none. */
export function AssetImage({
  src,
  alt,
  className,
}: {
  src: string
  alt: string
  className: string
}) {
  const [failedSrc, setFailedSrc] = useState('')
  if (src === failedSrc)
    return (
      <p role='status' className='p-3 text-xs text-destructive'>
        这个地址没有图片。This address gives no picture.
      </p>
    )
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailedSrc(src)}
    />
  )
}

/** The address of a picture with its preview. */
export function AssetField({
  previewAlt,
  className = 'md:col-span-2 xl:col-span-3',
  ...input
}: AssetInputProps & { previewAlt: string }) {
  const { value, kind } = input
  const previewUrl = resolveAnifyAssetUrl(value)
  return (
    <>
      <AssetInput className={className} {...input} />
      <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
        {previewUrl ? (
          <AssetImage
            src={previewUrl}
            alt={previewAlt}
            className='max-h-20 max-w-full object-contain'
          />
        ) : kind === 'icon' && value && !isWrongAsset(value, kind) ? (
          <span className='truncate text-4xl'>{value}</span>
        ) : (
          <div className='flex items-center gap-2 text-xs text-muted-foreground'>
            <ImageIcon className='size-4' /> No preview
          </div>
        )}
      </div>
    </>
  )
}
