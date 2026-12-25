import { useMemo, useState } from 'react';

import { GlassCard, GlassBadge } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';
import { cn } from '@/lib/utils';
import { useSave } from '@/hooks/useSave';
import { useCurrentWorld } from '@/contexts/WorldContext';
import type { Ability } from '@/types/world-metadata';

export function GrimoireTab() {
  const { t } = useAppI18n();
  const { save } = useSave();
  const currentWorld = useCurrentWorld();

  const learnedSkills = useMemo(
    () => (currentWorld?.grimoire ?? [])
      .filter((ability) => save?.learnedSkills.includes(ability.id))
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN')),
    [currentWorld?.grimoire, save?.learnedSkills],
  );
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);

  const selectedSkill: Ability | null = useMemo(() => {
    if (learnedSkills.length === 0) return null;
    if (!selectedSkillId) return learnedSkills[0] ?? null;
    return learnedSkills.find((entry) => entry.id === selectedSkillId) ?? learnedSkills[0] ?? null;
  }, [learnedSkills, selectedSkillId]);

  if (learnedSkills.length === 0) {
    return (
      <GlassCard className="py-8 text-center">
        <div className="mb-2 text-3xl">📖</div>
        <p className="text-base text-white/60">{t('me.grimoire.selectHint')}</p>
        <p className="mt-2 text-base text-white/40">{t('me.grimoire.emptyHintSecondary')}</p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <GlassCard size="sm" className="py-2 text-center">
          <div className="text-lg font-bold text-amber-400">{learnedSkills.length}</div>
          <div className="text-base text-white/60">{t('me.grimoire.stats.unlocked')}</div>
        </GlassCard>
        <GlassCard size="sm" className="py-2 text-center">
          <div className="text-lg font-bold text-white">{learnedSkills.length}</div>
          <div className="text-base text-white/60">{t('me.grimoire.stats.mastered')}</div>
        </GlassCard>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {learnedSkills.map((skill) => (
          <button
            key={skill.id}
            onClick={() => setSelectedSkillId(skill.id)}
            className={cn(
              'rounded-xl border bg-white/5 p-3 text-left backdrop-blur-xl transition-all',
              selectedSkill?.id === skill.id
                ? 'border-amber-400/60 bg-amber-500/15'
                : 'border-white/10 hover:bg-white/10',
            )}
            type="button"
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="text-lg">✦</div>
              <GlassBadge className="border-amber-500/30 bg-amber-500/20 px-1.5 py-0 text-base text-amber-300">
                {t('me.grimoire.badge.learned')}
              </GlassBadge>
            </div>
            <div className="truncate text-base font-medium text-white">{skill.name}</div>
            <div className="mt-1 line-clamp-2 text-base text-white/45">
              {skill.description || t('me.grimoire.noDescription')}
            </div>
          </button>
        ))}
      </div>

      {selectedSkill ? (
        <GlassCard variant="glow" size="sm" className="border-amber-500/30 bg-amber-500/10">
          <div className="mb-3 flex items-start gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-white/20 bg-black/30 text-2xl">
              ✦
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-bold text-white">{selectedSkill.name}</h3>
              <div className="mt-1 flex items-center gap-2">
                <GlassBadge className="border-amber-500/30 bg-amber-500/20 text-base text-amber-300">
                  {t('me.grimoire.badge.masteredSpell')}
                </GlassBadge>
                <span className="text-base text-white/40">{selectedSkill.id}</span>
              </div>
            </div>
          </div>

          <p className="text-base text-white/70">{selectedSkill.description || t('me.grimoire.detailNoDescription')}</p>
        </GlassCard>
      ) : null}
    </div>
  );
}
