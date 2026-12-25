'use client'

import * as React from 'react'
import { storage } from '@/firebase'
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage'
import { Camera, Loader2 } from 'lucide-react'
import { getInitials } from '@/stores/auth-store'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from './avatar'

type AvatarUploadProps = {
  value?: string
  onChange?: (url: string | undefined) => void
  storagePath?: string
  className?: string
  disabled?: boolean
  fallback?: string
  size?: 'sm' | 'md' | 'lg'
}

const sizeClasses = {
  sm: 'h-16 w-16',
  md: 'h-24 w-24',
  lg: 'h-32 w-32',
}

export function AvatarUpload({
  value,
  onChange,
  storagePath = 'avatars',
  className,
  disabled,
  fallback = 'U',
  size = 'lg',
}: AvatarUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [preview, setPreview] = React.useState<string | null>(null)
  const [uploading, setUploading] = React.useState(false)
  const [progress, setProgress] = React.useState(0)

  const displayUrl = preview || value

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

  const handleClick = () => {
    if (!disabled && !uploading) {
      inputRef.current?.click()
    }
  }

  return (
    <div className={cn('relative inline-block', className)}>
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
          'group relative cursor-pointer',
          disabled && 'cursor-not-allowed opacity-50',
          uploading && 'cursor-wait'
        )}
      >
        <Avatar className={cn(sizeClasses[size], 'border-2 border-muted')}>
          <AvatarImage src={displayUrl} alt='Avatar' />
          <AvatarFallback className='text-lg'>
            {getInitials(fallback)}
          </AvatarFallback>
        </Avatar>

        {/* Overlay on hover */}
        {!uploading && !disabled && (
          <div className='absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100'>
            <Camera className='size-6 text-white' />
          </div>
        )}

        {/* Upload progress overlay */}
        {uploading && (
          <div className='absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/60'>
            <Loader2 className='size-6 animate-spin text-white' />
            <span className='mt-1 text-xs text-white'>
              {Math.round(progress)}%
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
