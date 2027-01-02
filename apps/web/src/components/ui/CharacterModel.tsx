import { useEffect, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** A person in 3D, as high as the parent, whom the player turns by dragging. The children, the picture of the same person, stand there until the model is loaded, or for good when it cannot be. */
export function CharacterModel({ src, alt, children }: { src: string; alt: string; children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const canvas = canvasRef.current!;
    const controller = new AbortController();
    // three is large, and most visits need none of it.
    import('@/lib/character-scene').then(({ showPerson }) => showPerson(canvas, src, controller.signal)).then(() => setShown(true), (error: unknown) => {
      if (!controller.signal.aborted) console.error('[CharacterModel] The model is not shown:', error);
    });
    return () => controller.abort();
  }, [src]);
  const fade = (visible: boolean) => cn('transition-[opacity,visibility] duration-300', !visible && 'invisible opacity-0');
  return (
    <div className="relative h-full">
      <div className={cn('h-full', fade(!shown))}>{children}</div>
      {/* A vertical swipe still scrolls. */}
      <canvas aria-label={alt} className={cn('absolute left-1/2 max-w-none -translate-x-1/2 cursor-grab touch-pan-y active:cursor-grabbing', fade(shown))} ref={canvasRef} role="img" />
    </div>
  );
}
