import { Link } from '@tanstack/react-router';
import { ChevronRight, Gamepad2, type LucideIcon } from 'lucide-react';

import { GlassBadge, GlassCard } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

import { CreatePage } from './CreatePage';
import { GAME_PATH, KIND_ICONS, KIND_PATHS } from './kinds';
import { Works } from './Works';

const SECTIONS: { name: 'character' | 'room' | 'game' | 'world'; to: string; Icon: LucideIcon }[] = [
  { name: 'character', to: KIND_PATHS.character, Icon: KIND_ICONS.character },
  { name: 'room', to: KIND_PATHS.room, Icon: KIND_ICONS.room },
  { name: 'game', to: GAME_PATH, Icon: Gamepad2 },
  { name: 'world', to: KIND_PATHS.world, Icon: KIND_ICONS.world },
];

export function CreateHome() {
  const { t } = useAppI18n();
  return (
    <CreatePage back="/characters" intro={t('create.intro')} title={t('create.title')}>
      {SECTIONS.map(({ name, to, Icon }) => (
        <GlassCard key={name} variant="hover">
          <Link className="flex items-center gap-4 py-2" to={to}>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white"><Icon aria-hidden size={24} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-lg font-semibold text-white">
                {t(`create.${name}.title`)}
                {name === 'game' && <GlassBadge className="px-2 py-0">{t('create.game.soon')}</GlassBadge>}
              </span>
              <span className="block text-base text-white/60">{t(`create.${name}.about`)}</span>
            </span>
            <ChevronRight aria-hidden className="shrink-0 text-white/60" size={24} />
          </Link>
        </GlassCard>
      ))}
      <Works />
    </CreatePage>
  );
}
