import * as React from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { getInitials } from '@/stores/auth-store'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from './avatar'

type AvatarUploadProps = {
  value?: string
  onSelect: (file: File) => void
  uploading: boolean
  fallback?: string
}

export function AvatarUpload({
  value,
  onSelect,
  uploading,
  fallback = 'U',
}: AvatarUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) onSelect(file)

    // Reset input value to allow re-selecting the same file
    e.target.value = ''
  }

  const handleClick = () => {
    if (!uploading) {
      inputRef.current?.click()
    }
  }

  return (
    <div className='relative inline-block'>
      <input
        ref={inputRef}
        type='file'
        accept='image/*'
        onChange={handleFileSelect}
        className='hidden'
        disabled={uploading}
      />

      <div
        onClick={handleClick}
        className={cn(
          'group relative cursor-pointer',
          uploading && 'cursor-wait'
        )}
      >
        <Avatar className='h-32 w-32 border-2 border-muted'>
          <AvatarImage src={value} alt='Avatar' />
          <AvatarFallback className='text-lg'>
            {getInitials(fallback)}
          </AvatarFallback>
        </Avatar>

        {/* Overlay on hover */}
        {!uploading && (
          <div className='absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100'>
            <Camera className='size-6 text-white' />
          </div>
        )}

        {/* Upload overlay */}
        {uploading && (
          <div className='absolute inset-0 flex items-center justify-center rounded-full bg-black/60'>
            <Loader2 className='size-6 animate-spin text-white' />
          </div>
        )}
      </div>
    </div>
  )
}
