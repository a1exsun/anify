import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAppI18n } from '@/i18n/useAppI18n';

import type { Connection } from './connection';
import { PROVIDERS } from './providers';

/** Who answers while the player creates. Leads to its settings. */
export function ConnectionLink({ connection }: { connection?: Connection }) {
  const { t } = useAppI18n();
  return (
    <Link className="min-w-0 shrink-0" search={{ section: 'connection' }} to="/settings">
      <LiquidGlass padding="10px 10px 10px 14px">
        <span className="flex max-w-40 items-center gap-2 text-base leading-6 text-white">
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${connection ? 'bg-emerald-400' : 'bg-amber-300'}`} />
          <span className="truncate">{!connection ? t('create.noConnection') : connection.kind === 'key' ? PROVIDERS[connection.provider].name : new URL(connection.baseUrl).host}</span>
          <ChevronRight aria-hidden className="shrink-0 text-white/60" size={18} />
        </span>
      </LiquidGlass>
    </Link>
  );
}
