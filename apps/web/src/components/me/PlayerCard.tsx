import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { useGameData } from '@/contexts/GameDataContext';
import { usePlayerAvatar } from '@/hooks/usePlayerAvatar';
import { useAppI18n } from '@/i18n/useAppI18n';

/** Who the player is: the picture, the name and the level. */
export function PlayerCard() {
  const { t } = useAppI18n();
  const { character } = useGameData();
  const avatarUrl = usePlayerAvatar();
  return (
    <div className="flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10 backdrop-blur-xl">
      <PlayerAvatar src={avatarUrl} size="md" />
      <div className="flex-1">
        <div className="text-lg font-semibold text-white">{character?.name || t('me.adventurer')}</div>
        <div className="flex items-center gap-4 text-base text-white/60">
          <span>{t('common.levelPrefix')}{character?.level || 1}</span>
          <span>•</span>
          <span>{t('me.adventurer')}</span>
        </div>
      </div>
    </div>
  );
}
