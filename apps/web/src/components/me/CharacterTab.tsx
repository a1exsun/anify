import { GlassCard, GlassProgressBar } from '@/components/ui/glass-card';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { useGameData } from '@/contexts/GameDataContext';
import { usePlayerAvatar } from '@/hooks/usePlayerAvatar';
import { useAppI18n } from '@/i18n/useAppI18n';

const STAT_KEYS: string[] = ['atk', 'def', 'spd', 'crit', 'eva', 'res'];

const STAT_COLORS: Record<string, string> = {
  atk: 'text-red-400',
  def: 'text-blue-400',
  res: 'text-cyan-400',
  spd: 'text-yellow-400',
  crit: 'text-orange-400',
  eva: 'text-emerald-400',
};

export function CharacterTab() {
  const { t } = useAppI18n();
  const { character } = useGameData();
  const playerAvatarUrl = usePlayerAvatar();

  if (!character) {
    return (
      <div className="flex items-center justify-center h-40 text-white/50">
        {t('me.characterTab.noData')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Character Header */}
      <GlassCard variant="glow" size="md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <PlayerAvatar src={playerAvatarUrl} size="lg" />
          <div className="flex-1">
            <h2 className="text-xl font-bold text-white">{character.name}</h2>
            <p className="text-white/60 text-base">{t('me.characterTab.level', { level: character.level })}</p>
            <div className="mt-2">
              <div className="flex items-center justify-between text-base text-white/50 mb-1">
                <span>{t('me.characterTab.exp')}</span>
                <span>{character.experience} / {character.maxExperience}</span>
              </div>
              <GlassProgressBar
                value={character.experience}
                max={character.maxExperience}
                variant="exp"
                size="sm"
                showLabel={false}
              />
            </div>
          </div>
        </div>
      </GlassCard>

      {/* HP/MP Bars */}
      <GlassCard variant="default" size="sm">
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between text-base mb-1">
              <span className="text-red-400 font-medium">{t('status.hp')}</span>
              <span className="text-white/70">{character.hp} / {character.maxHp}</span>
            </div>
            <GlassProgressBar
              value={character.hp}
              max={character.maxHp}
              variant="hp"
              size="md"
              showLabel={false}
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-base mb-1">
              <span className="text-blue-400 font-medium">{t('status.mp')}</span>
              <span className="text-white/70">{character.mp} / {character.maxMp}</span>
            </div>
            <GlassProgressBar
              value={character.mp}
              max={character.maxMp}
              variant="mp"
              size="md"
              showLabel={false}
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-base mb-1">
              <span className="text-green-400 font-medium">{t('status.sp')}</span>
              <span className="text-white/70">{character.sp} / {character.maxSp}</span>
            </div>
            <GlassProgressBar
              value={character.sp}
              max={character.maxSp}
              variant="sp"
              size="md"
              showLabel={false}
            />
          </div>
        </div>
      </GlassCard>

      {/* Stats Grid */}
      <GlassCard variant="default" size="sm">
        <h3 className="text-base font-medium text-white/80 mb-3">{t('me.characterTab.statsTitle')}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
          {Object.entries(character.stats).map(([stat, value]) => (
            <div
              key={stat}
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-center"
            >
              <div className={`text-base font-bold sm:text-lg ${STAT_COLORS[stat] || 'text-white'}`}>
                {value}
              </div>
              <div className="text-base text-white/50">
                {STAT_KEYS.includes(stat) ? t(`me.characterTab.stat.${stat}`) : t('me.characterTab.stat.unknown', { stat: stat.toUpperCase() })}
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
