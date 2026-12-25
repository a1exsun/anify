'use client'

import * as React from 'react'
import { storage } from '@/firebase'
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage'
import { ImageIcon, Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

type ImageUploadProps = {
  value?: string
  onChange?: (url: string | undefined) => void
  storagePath?: string
  className?: string
  disabled?: boolean
}

export function ImageUpload({
  value,
  onChange,
  storagePath = 'uploads',
  className,
  disabled,
}: ImageUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [preview, setPreview] = React.useState<string | null>(null)
  const [uploading, setUploading] = React.useState(false)
  const [progress, setProgress] = React.useState(0)

  const displayUrl = value || preview

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Show local preview immediately
    const localPreview = URL.createObjectURL(file)
    setPreview(localPreview)

    // Upload to Firebase Storage
    setUploading(true)
    setProgress(0)

    const ext = file.name.split('.').pop()
    const filename = `${Date.now()}.${ext}`
    const storageRef = ref(storage, `${storagePath}/${filename}`)

    const uploadTask = uploadBytesResumable(storageRef, file)

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const pct = (snapshot.bytesTransferred / snapshot.totalBytes) * 100
        setProgress(pct)
      },
      (error) => {
        console.error('Upload error:', error)
        setUploading(false)
        setPreview(null)
        URL.revokeObjectURL(localPreview)
      },
      async () => {
        const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref)
        onChange?.(downloadUrl)
        setUploading(false)
        setPreview(null)
        URL.revokeObjectURL(localPreview)
      }
    )

    // Reset input value to allow re-selecting the same file
    e.target.value = ''
  }

  const handleRemove = () => {
    onChange?.(undefined)
    setPreview(null)
  }

  const handleClick = () => {
    if (!disabled && !uploading) {
      inputRef.current?.click()
    }
  }

  return (
    <div className={cn('relative', className)}>
      <input
        ref={inputRef}
        type='file'
        accept='image/*'
        onChange={handleFileSelect}
        className='hidden'
        disabled={disabled || uploading}
      />

      <div
        onClick={handleClick}
        className={cn(
          'relative flex h-32 w-32 cursor-pointer items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-muted-foreground/25 bg-muted/50 transition-colors hover:border-muted-foreground/50 hover:bg-muted',
          disabled && 'cursor-not-allowed opacity-50',
          uploading && 'cursor-wait'
        )}
      >
        {displayUrl ? (
          <img
            src={displayUrl}
            alt='Preview'
            className='h-full w-full object-cover'
          />
        ) : (
          <div className='flex flex-col items-center gap-1 text-muted-foreground'>
            <ImageIcon className='size-8' />
            <span className='text-xs'>Click to upload</span>
          </div>
        )}

        {uploading && (
          <div className='absolute inset-0 flex flex-col items-center justify-center bg-background/80'>
            <Loader2 className='size-6 animate-spin text-primary' />
            <span className='mt-1 text-xs text-muted-foreground'>
              {Math.round(progress)}%
            </span>
          </div>
        )}
      </div>

      {displayUrl && !uploading && (
        <Button
          type='button'
          variant='destructive'
          size='icon'
          className='absolute -top-2 -right-2 size-6'
          onClick={(e) => {
            e.stopPropagation()
            handleRemove()
          }}
          disabled={disabled}
        >
          <X className='size-3' />
        </Button>
      )}
    </div>
  )
}
