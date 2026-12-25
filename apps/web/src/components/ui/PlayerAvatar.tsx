import { User } from 'lucide-react';
import { useEffect, useState } from 'react';

interface PlayerAvatarProps {
  src: string | null | undefined;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeMap = {
  sm: 'h-8 w-8',
  md: 'h-12 w-12',
  lg: 'h-20 w-20',
} as const;

const iconSizeMap = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-8 w-8',
} as const;

export function PlayerAvatar({ src, alt = 'Avatar', size = 'md', className = '' }: PlayerAvatarProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const showImage = Boolean(src) && !hasError;

  return (
    <div
      className={`shrink-0 overflow-hidden rounded-full border border-white/20 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.28)] ${sizeMap[size]} ${className}`}
    >
      {showImage ? (
        // Uploaded avatars allow CORS but send no resource policy, so an isolated page needs a CORS request.
        <img
          alt={alt}
          crossOrigin="anonymous"
          className="h-full w-full object-cover"
          src={src ?? undefined}
          onError={() => setHasError(true)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-white/55">
          <User aria-hidden="true" className={iconSizeMap[size]} strokeWidth={1.8} />
        </div>
      )}
    </div>
  );
}
