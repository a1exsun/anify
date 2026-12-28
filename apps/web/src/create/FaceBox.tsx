import type { Area } from '@anify/module-contract/character';
import { useRef, useState } from 'react';

import { useAppI18n } from '@/i18n/useAppI18n';
import { faceIn, portraitPart } from '@/lib/portrait-part';

/** The keys that move the box, by a fiftieth of its picture. */
const KEYS: Partial<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The whole portrait with a box around the head, which the player moves and resizes. What is in the box becomes the round picture. */
export function FaceBox({ src, figure, face, onChange }: { src: string; figure: Area | null; face: Area | null; onChange: (face: Area) => void }) {
  const { t } = useAppI18n();
  const imageRef = useRef<HTMLImageElement>(null);
  const [picture, setPicture] = useState<{ width: number; height: number }>();
  const dragRef = useRef<{ x: number; y: number; box: Area }>(null);
  const box = picture && portraitPart(picture, 'head', figure, face);
  const widest = picture && Math.min(picture.width, picture.height);
  const move = (from: Area, x: number, y: number) => onChange(faceIn(picture!, { ...from, x: from.x + x, y: from.y + y }));

  return (
    <div className="space-y-3">
      <div className="relative mx-auto w-fit overflow-hidden rounded-xl bg-black/30">
        <img ref={imageRef} alt="" className="block max-h-72 max-w-full" draggable={false} onLoad={({ currentTarget }) => setPicture({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })} src={src} />
        {box && (
          <button
            aria-label={t('create.character.portrait.box')}
            className="absolute cursor-move touch-none rounded-lg border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
            onKeyDown={(event) => {
              const step = KEYS[event.key];
              if (!step) return;
              event.preventDefault();
              move(box, step[0] * picture.height / 50, step[1] * picture.height / 50);
            }}
            onPointerCancel={() => { dragRef.current = null; }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragRef.current = { x: event.clientX, y: event.clientY, box };
            }}
            onPointerMove={(event) => {
              const { current: drag } = dragRef;
              if (!drag) return;
              const scale = picture.width / imageRef.current!.clientWidth;
              move(drag.box, (event.clientX - drag.x) * scale, (event.clientY - drag.y) * scale);
            }}
            onPointerUp={() => { dragRef.current = null; }}
            style={{ left: `${box.x / picture.width * 100}%`, top: `${box.y / picture.height * 100}%`, width: `${box.width / picture.width * 100}%`, height: `${box.height / picture.height * 100}%` }}
            type="button"
          />
        )}
      </div>
      {box && (
        <label className="flex min-h-11 items-center gap-3 text-white/80">
          <span className="shrink-0">{t('create.character.portrait.size')}</span>
          <input
            className="h-2 min-w-0 flex-1 cursor-pointer accent-white"
            max={100}
            min={8}
            onChange={({ target }) => {
              const side = Number(target.value) / 100 * widest!;
              onChange(faceIn(picture, { x: box.x + (box.width - side) / 2, y: box.y + (box.height - side) / 2, width: side, height: side }));
            }}
            type="range"
            value={Math.round(box.width / widest! * 100)}
          />
        </label>
      )}
    </div>
  );
}
