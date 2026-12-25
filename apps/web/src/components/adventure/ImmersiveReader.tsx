import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useAppI18n } from '@/i18n/useAppI18n';

export function ImmersiveReader({ narrative, onExit, children }: {
  narrative: string;
  onExit: () => void;
  children: ReactNode;
}) {
  const { t } = useAppI18n();
  const paragraphs = narrative.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const [index, setIndex] = useState(0);
  return (
    <div className="fixed z-[5] flex flex-col items-center" style={{ bottom: 'calc(1rem + var(--mobile-safe-bottom))', left: 0, right: 0 }}>
      {paragraphs[index] && (
        <div className="w-full max-w-2xl px-4 pointer-events-none" style={{ maxWidth: '36rem' }}>
          <p className="whitespace-pre-wrap text-left leading-5 text-white [text-shadow:0_2px_4px_rgba(0,0,0,0.9)]" style={{ textAlign: 'justify' }}>
            {paragraphs[index]}
          </p>
        </div>
      )}
      <div className="mt-3 w-full max-w-2xl px-4" style={{ maxWidth: '36rem' }}>
        <div className="flex justify-end gap-2">
          {index > 0 && (
            <button type="button" onClick={() => setIndex((current) => current - 1)} aria-label={t('adventure.page.previousParagraph')}
              className="flex items-center gap-1 rounded-full bg-black/40 px-4 py-1.5 text-base text-white/70 backdrop-blur-sm transition-colors hover:bg-black/60 hover:text-white">
              <ChevronUp size={14} />{t('adventure.page.previousParagraph')}
            </button>
          )}
          {index < paragraphs.length - 1 && (
            <button type="button" onClick={() => setIndex((current) => current + 1)} aria-label={t('adventure.page.nextParagraph')}
              className="flex items-center gap-1 rounded-full bg-black/40 px-4 py-1.5 text-base text-white/70 backdrop-blur-sm transition-colors hover:bg-black/60 hover:text-white">
              {t('adventure.page.nextParagraph')}<ChevronDown size={14} />
            </button>
          )}
          <button type="button" onClick={onExit} aria-label={t('adventure.page.returnToChat')}
            className="flex items-center gap-1 rounded-full bg-white/15 px-4 py-1.5 text-base text-white backdrop-blur-sm transition-colors hover:bg-white/25">
            {t('adventure.page.returnToChat')}
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
