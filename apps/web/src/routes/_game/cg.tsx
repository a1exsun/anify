import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';

import { GlassContainer } from '@/components/ui/glass-card';
import { CGGallery } from '@/components/memory/CGGallery';
import { MemoryListState } from '@/components/memory/MemoryListState';
import { useMediaBookmarks } from '@/hooks/useMediaBookmarks';
import { useAppI18n } from '@/i18n/useAppI18n';

export const Route = createFileRoute('/_game/cg')({
  component: CgPage,
});

function CgPage() {
  const { t } = useAppI18n();
  const { items, loading, error, retry } = useMediaBookmarks();

  return (
    <GlassContainer>
      {/* Top bar: back (left) | count (right), no title */}
      <header className="mb-6 flex items-center justify-between gap-4">
        <Link
          to="/memories"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white"
          aria-label={t('common.back')}
        >
          <ArrowLeft aria-hidden className="text-white" size={20} />
        </Link>
        {items && <span className="text-base text-white/70" data-testid="memory-count">{t('memory.count', { total: items.length })}</span>}
      </header>
      {items?.length ? <CGGallery memories={items} /> : <MemoryListState error={error} loading={loading} onRetry={retry} />}
    </GlassContainer>
  );
}
