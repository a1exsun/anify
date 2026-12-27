import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

import { LiquidGlass } from '@/components/ui/liquid-glass';
import { useAppI18n } from '@/i18n/useAppI18n';

/** Who answers while the player creates. Leads to its settings. */
export function ConnectionLink({ name }: { name?: string }) {
  const { t } = useAppI18n();
  return (
    <Link className="min-w-0 shrink-0" to="/settings">
      <LiquidGlass padding="10px 10px 10px 14px">
        <span className="flex max-w-40 items-center gap-2 text-base leading-6 text-white">
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${name ? 'bg-emerald-400' : 'bg-amber-300'}`} />
          <span className="truncate">{name ?? t('create.noConnection')}</span>
          <ChevronRight aria-hidden className="shrink-0 text-white/60" size={18} />
        </span>
      </LiquidGlass>
    </Link>
  );
}
