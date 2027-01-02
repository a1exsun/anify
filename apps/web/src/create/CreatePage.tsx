import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';

import { GlassContainer } from '@/components/ui/glass-card';
import { useAppI18n } from '@/i18n/useAppI18n';

/** A page under the Dock that is about creating: the way back, the title and an introduction. */
export function CreatePage({ title, intro, back, aside, children }: {
  title: string;
  intro?: string;
  back: LinkProps['to'];
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useAppI18n();
  return (
    <GlassContainer>
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <Link aria-label={t(back === '/create' ? 'create.back' : 'create.toCharacters')} className="-ml-3 flex size-11 shrink-0 items-center justify-center" to={back}><ChevronLeft aria-hidden className="text-white" size={24} /></Link>
            <h1 className="text-xl font-semibold text-white">{title}</h1>
          </div>
          {aside}
        </div>
        {intro && <p className="text-base leading-6 text-white/75">{intro}</p>}
        {children}
      </div>
    </GlassContainer>
  );
}
