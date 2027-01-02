import { DoorOpen, Gamepad2, Hammer } from 'lucide-react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { GAME_DOCK_PANEL_SIZE_CLASS } from '@/components/panels/panelSize';
import { WorldPicture } from '@/components/ui/WorldPicture';
import { useAppI18n } from '@/i18n/useAppI18n';

import { BUILD_ROOM_POINT } from './bridge.ts';

export interface Place {
  pointId: string;
  title: string;
  picture?: string;
}

/** The games of the computer and of a cabinet, or the rooms behind a door. */
export function PlacesPanel({ kind, places, onChoose, onClose }: {
  kind: 'games' | 'rooms';
  places: Place[];
  onChoose: (pointId: string) => void;
  onClose: () => void;
}) {
  const { t } = useAppI18n();
  return (
    <GameOverlayPanel onClose={onClose} title={t(`exploreUe.places.${kind}`)} widthClass={GAME_DOCK_PANEL_SIZE_CLASS}>
      {places.length === 0 && <p className="py-8 text-center text-base text-white/80">{t('exploreUe.places.empty')}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid={`explore-${kind}`}>
        {places.map(({ pointId, title, picture }) => {
          const Icon = pointId === BUILD_ROOM_POINT ? Hammer : kind === 'games' ? Gamepad2 : DoorOpen;
          return (
            <button
              key={pointId}
              className="flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-white/10 text-left text-white transition hover:border-white/35 hover:bg-white/20 active:scale-[0.98]"
              onClick={() => onChoose(pointId)}
              type="button"
            >
              <span className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white/5">
                <WorldPicture alt="" className="size-full object-cover" crossOrigin="anonymous" fallback={<Icon aria-hidden className="size-10 text-white/75" strokeWidth={1.5} />} loading="lazy" src={picture} />
              </span>
              <span className="px-3 py-2.5 text-base font-medium leading-5 wrap-anywhere">{title}</span>
            </button>
          );
        })}
      </div>
    </GameOverlayPanel>
  );
}
