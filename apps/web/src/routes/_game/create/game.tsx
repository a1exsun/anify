import { createFileRoute } from '@tanstack/react-router';
import { Gamepad2 } from 'lucide-react';

import { GlassCard } from '@/components/ui/glass-card';
import { CreatePage } from '@/create/CreatePage';
import { useAppI18n } from '@/i18n/useAppI18n';

export const Route = createFileRoute('/_game/create/game')({
  component: CreateGamePage,
});

function CreateGamePage() {
  const { t } = useAppI18n();
  return (
    <CreatePage back="/create" title={t('create.game.title')}>
      <GlassCard className="flex flex-col items-center gap-3 py-12 text-center">
        <Gamepad2 aria-hidden className="size-12 text-white/70" strokeWidth={1.5} />
        <p className="text-lg font-semibold text-white">{t('create.game.coming')}</p>
      </GlassCard>
    </CreatePage>
  );
}
