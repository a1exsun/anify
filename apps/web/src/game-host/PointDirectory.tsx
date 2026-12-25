import { Gamepad2, Palette } from 'lucide-react';
import { useStore } from 'zustand';

import { useAppI18n } from '@/i18n/useAppI18n';

import { dispatchPoint, hostStore, type GameHostAdapter } from './runtime.ts';
import { useVisiblePoints } from './useVisiblePoints.ts';

const KIND_ICONS = { adventure: Palette, game: Gamepad2 };

/** DOM entry to the shared directory. Pass the adapter given to GameHost, which must be mounted before this. */
export function PointDirectory({ adapter, games = true }: { adapter: GameHostAdapter | null; games?: boolean }) {
  const { t } = useAppI18n();
  const active = useStore(hostStore, (state) => state.activity !== null);
  const points = useVisiblePoints(adapter, games, active);

  if (!points?.length) return null;

  return (
    <nav
      aria-label={t('gameHost.directory')}
      className="pointer-events-auto fixed z-30 flex max-w-[11rem] flex-col gap-2"
      style={{ left: 'var(--mobile-control-side)', top: 'calc(var(--mobile-overlay-top) + 5rem)' }}
    >
      {points.map(({ kind, pointId, title }) => {
        const Icon = KIND_ICONS[kind];
        return (
          <button
            key={pointId}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-black/60 px-3 text-base text-white shadow-lg transition-colors hover:bg-black/80"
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
            <span className="truncate">{title}</span>
          </button>
        );
      })}
    </nav>
  );
}
