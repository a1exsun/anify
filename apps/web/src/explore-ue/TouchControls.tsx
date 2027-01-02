import { ArrowUp, ChevronsDown, Footprints, type LucideIcon, Zap } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { SceneAction } from './bridge.ts';
import type { SceneConnection } from './connect.ts';

const GLASS = 'rgba(8, 10, 14, 0.34)';
/** A swipe over the width of a phone turns the player by a quarter, as the games on a phone do. */
const DEGREES_PER_PIXEL = 0.25;
/** The knob stays inside its ring, which the finger may leave. */
const KNOB_TRAVEL = 0.32;

const BUTTONS: [SceneAction, LucideIcon, string][] = [
  ['gait', Footprints, 'size-13'],
  ['crouch', ChevronsDown, 'size-13'],
  ['sprint', Zap, 'size-13'],
  ['jump', ArrowUp, 'size-16'],
];

/** The ring and the knob of both sticks. The knob is moved without React, with every step of the finger. */
function Stick({ knobRef }: { knobRef: RefObject<HTMLSpanElement | null> }) {
  return (
    <LiquidGlass backgroundColor={GLASS} blurAmount={8} className="size-full" fullWidth padding="0">
      <span className="flex aspect-square w-full items-center justify-center">
        <span ref={knobRef} className="size-[42%] rounded-full border border-white/50 bg-white/30 shadow-[0_4px_16px_rgba(0,0,0,0.3)]" />
      </span>
    </LiquidGlass>
  );
}

function moveKnob(knob: HTMLSpanElement | null, x: number, y: number, size: number) {
  const reach = Math.min(1, size * KNOB_TRAVEL / (Math.hypot(x, y) || 1));
  if (knob) knob.style.translate = `${x * reach}px ${y * reach}px`;
}

/** Over the whole picture: a stick on the left, round buttons on the right, and everywhere else a drag turns the camera. */
export function TouchControls({ connectionRef }: { connectionRef: RefObject<SceneConnection | null> }) {
  const { t } = useAppI18n();
  const moveKnobRef = useRef<HTMLSpanElement>(null);
  const lookKnobRef = useRef<HTMLSpanElement>(null);
  const moving = useRef<number>(null);
  const looking = useRef<{ id: number; x: number; y: number }>(null);
  const turn = useRef({ x: 0, y: 0, frame: 0 });
  const [look, setLook] = useState<{ x: number; y: number }>();

  // A panel takes the controls away under the finger. The scene lets the held buttons go in its pause.
  useEffect(() => {
    const pending = turn.current;
    return () => {
      cancelAnimationFrame(pending.frame);
      connectionRef.current?.move(0, 0);
    };
  }, [connectionRef]);

  const startMove = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (moving.current !== null) return;
    moving.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    move(event);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (moving.current !== event.pointerId) return;
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - left - width / 2, event.clientY - top - width / 2];
    moveKnob(moveKnobRef.current, x, y, width);
    const reach = Math.max(Math.hypot(x, y), width * KNOB_TRAVEL);
    connectionRef.current?.move(x / reach, -y / reach);
  };
  const endMove = (event: PointerEvent) => {
    if (moving.current !== event.pointerId) return;
    moving.current = null;
    moveKnob(moveKnobRef.current, 0, 0, 0);
    connectionRef.current?.move(0, 0);
  };

  const startLook = (event: PointerEvent<HTMLDivElement>) => {
    if (looking.current) return;
    looking.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    const { left, top } = event.currentTarget.getBoundingClientRect();
    setLook({ x: event.clientX - left, y: event.clientY - top });
  };
  const turnBy = (event: PointerEvent<HTMLDivElement>) => {
    const last = looking.current;
    if (last?.id !== event.pointerId || !look) return;
    const pending = turn.current;
    pending.x += event.clientX - last.x;
    pending.y -= event.clientY - last.y;
    looking.current = { id: last.id, x: event.clientX, y: event.clientY };
    const { left, top } = event.currentTarget.getBoundingClientRect();
    moveKnob(lookKnobRef.current, event.clientX - left - look.x, event.clientY - top - look.y, 112);
    pending.frame ||= requestAnimationFrame(() => {
      connectionRef.current?.look(pending.x * DEGREES_PER_PIXEL, pending.y * DEGREES_PER_PIXEL);
      Object.assign(pending, { x: 0, y: 0, frame: 0 });
    });
  };
  const endLook = (event: PointerEvent) => {
    if (looking.current?.id !== event.pointerId) return;
    looking.current = null;
    setLook(undefined);
  };

  return (
    <div
      className="absolute inset-0 touch-none select-none [-webkit-touch-callout:none]"
      data-testid="touch-look"
      onContextMenu={(event) => event.preventDefault()}
      onPointerCancel={endLook}
      onPointerDown={startLook}
      onPointerMove={turnBy}
      onPointerUp={endLook}
    >
      {look && <div className="pointer-events-none absolute size-28 -translate-1/2" data-testid="touch-look-stick" style={{ left: look.x, top: look.y }}><Stick knobRef={lookKnobRef} /></div>}
      <div
        aria-label={t('exploreUe.touch.move')}
        className="absolute size-(--scene-stick) rounded-full"
        data-testid="touch-move"
        onPointerCancel={endMove}
        onPointerDown={startMove}
        onPointerMove={move}
        onPointerUp={endMove}
        role="img"
        style={{ left: 'var(--mobile-control-side)', bottom: 'var(--mobile-control-bottom)' }}
      >
        <Stick knobRef={moveKnobRef} />
      </div>
      <div className="absolute grid grid-cols-2 place-items-center gap-3" style={{ right: 'var(--mobile-action-side)', bottom: 'var(--mobile-control-bottom)' }}>
        {BUTTONS.map(([action, Icon, size]) => (
          <button
            key={action}
            aria-label={t(`exploreUe.touch.${action}`)}
            className={`${size} rounded-full transition-transform duration-100 active:scale-90`}
            onPointerCancel={() => connectionRef.current?.press(action, false)}
            onPointerDown={(event) => {
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              connectionRef.current?.press(action, true);
            }}
            onPointerUp={() => connectionRef.current?.press(action, false)}
            type="button"
          >
            <LiquidGlass backgroundColor={GLASS} blurAmount={8} className="size-full" fullWidth padding="0">
              <span className="flex aspect-square w-full items-center justify-center"><Icon aria-hidden className="size-[46%]" strokeWidth={2} /></span>
            </LiquidGlass>
          </button>
        ))}
      </div>
    </div>
  );
}
