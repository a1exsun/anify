import { useState, type ComponentProps, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface WorldPictureProps extends Omit<ComponentProps<'img'>, 'src' | 'onError'> {
  src: string | null | undefined;
  fallback?: ReactNode;
}

/** A picture whose address comes from world data. An address that gives no picture looks like a missing one: `fallback`. */
export function WorldPicture({ src, fallback = null, ...image }: WorldPictureProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (!src || src === failedSrc) return fallback;
  return <img {...image} src={src} onError={() => setFailedSrc(src)} />;
}

/** The first letter of a name, in place of a portrait. */
export function NameInitial({ name, className }: { name: string | undefined; className?: string }) {
  return (
    <span className={cn('flex h-full w-full items-center justify-center text-base font-semibold text-white/70', className)}>
      {name?.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

/** An icon from world data: an emoji, or the address of a picture. */
export function WorldIcon({ icon, fallback = null, className }: { icon: string | null | undefined; fallback?: ReactNode; className?: string }) {
  if (icon && !/^(?:\/|http)/.test(icon)) return icon;
  return <WorldPicture alt="" className={className} fallback={fallback} src={icon} />;
}
