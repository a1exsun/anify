import { Gamepad2, Palette } from 'lucide-react';

import { useAppI18n } from '@/i18n/useAppI18n';

import { dispatchPoint, type GameHostAdapter } from './runtime.ts';
import { useHostActive } from './useTable.ts';
import { useVisiblePoints } from './useVisiblePoints.ts';

const KIND_ICONS = { adventure: Palette, game: Gamepad2 };

/** DOM entry to the shared directory. Pass the adapter given to GameHost, which must be mounted before this. */
export function PointDirectory({ adapter, games = true }: { adapter: GameHostAdapter | null; games?: boolean }) {
  const { t } = useAppI18n();
  const active = useHostActive();
  const points = useVisiblePoints(adapter, games, active);

  if (!points?.length) return null;

  return (
    // Ends before the diagnostics button (150px in English) and above the music button and the stick; on a phone on its side, before the music button.
    // The lowest 2.5rem fade out: entries when the list goes on, otherwise only its own padding.
    <nav
      aria-label={t('gameHost.directory')}
      className="pointer-events-auto fixed z-30 flex max-h-[calc(100dvh-var(--mobile-overlay-top)-9.75rem-var(--mobile-control-bottom)-var(--scene-stick))] max-w-[min(20rem,calc(100vw-var(--mobile-control-side)-var(--mobile-safe-right)-170px))] flex-col gap-2 overflow-y-auto pb-10 mask-b-from-[calc(100%-2.5rem)] overscroll-contain [@media_(orientation:landscape)_and_(max-height:500px)]:max-h-[calc(100dvh-var(--mobile-overlay-top)-5.5rem-var(--mobile-control-bottom)-var(--scene-stick))] [@media_(orientation:landscape)_and_(max-height:500px)]:max-w-[11rem]"
      style={{ left: 'var(--mobile-control-side)', top: 'calc(var(--mobile-overlay-top) + 5rem)' }}
    >
      {points.map(({ kind, pointId, title }) => {
        const Icon = KIND_ICONS[kind];
        return (
          <button
            key={pointId}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-white/20 bg-black/45 px-3 py-1 text-left text-base leading-5 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/60"
            data-point-kind={kind}
            data-testid={`explore-point-${pointId}`}
            onClick={(event) => {
              // Safari does not focus a clicked button, which would leave nothing to return to.
              event.currentTarget.focus();
              // GameHost already presents every failure.
              dispatchPoint(pointId).catch(() => undefined);
            }}
            type="button"
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span className="min-w-0 text-balance wrap-anywhere">{title}</span>
          </button>
        );
      })}
    </nav>
  );
}
