import type { Area } from '@anify/module-contract/character';
import { useState, type ReactNode } from 'react';

import { portraitPart } from '@/lib/portrait-part';

import { WorldPicture } from './WorldPicture';

/** A character without the empty space around, or only the head in a square. The class gives the height of the figure, or the width of the head. */
export function CharacterPortrait({ src, alt, figure, face, show = 'figure', className = '', fallback }: {
  src: string;
  alt: string;
  figure: Area | null;
  face: Area | null;
  show?: 'figure' | 'head';
  className?: string;
  fallback?: ReactNode;
}) {
  const [picture, setPicture] = useState({ width: 2, height: 3 });
  const part = portraitPart(picture, show, figure, face);
  const share = (length: number, whole: number) => `${length / whole * 100}%`;
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ aspectRatio: `${part.width} / ${part.height}` }}>
      <WorldPicture
        alt={alt}
        className="absolute max-w-none"
        draggable={false}
        fallback={fallback}
        onLoad={({ currentTarget }) => setPicture({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
        src={src}
        style={{ left: share(-part.x, part.width), top: share(-part.y, part.height), width: share(picture.width, part.width), height: share(picture.height, part.height) }}
      />
    </div>
  );
}
