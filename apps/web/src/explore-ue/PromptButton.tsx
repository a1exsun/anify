import { Hand } from 'lucide-react';
import type { Ref } from 'react';

import { LiquidGlass } from '@/components/ui/liquid-glass';

import type { SceneDevice } from './bridge.ts';

const KEY = { keys: 'F', gamepad: 'B' };

/** Lies on what the player can use. `--x` and `--y` are its place, which the scene sends with every frame. */
export function PromptButton({ ref, text, device, onUse }: { ref: Ref<HTMLDivElement>; text: string; device: SceneDevice; onUse: () => void }) {
  return (
    // Clear of the edges, of the Dock and of the buttons for the thumbs.
    <div
      ref={ref}
      className="absolute left-[clamp(6.5rem,var(--x)*100%,100%-6.5rem)] top-[clamp(var(--mobile-dock-top)+6rem,var(--y)*100%,66%)] w-max max-w-52 -translate-1/2"
    >
      <LiquidGlass label={text} backgroundColor="rgba(8, 10, 14, 0.5)" blurAmount={10} padding="6px 16px 6px 6px" onClick={onUse}>
        <span className="flex items-center gap-2 text-left text-base leading-5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 font-semibold">
            {device === 'touch' ? <Hand aria-hidden className="size-4.5" /> : KEY[device]}
          </span>
          {text}
        </span>
      </LiquidGlass>
    </div>
  );
}
