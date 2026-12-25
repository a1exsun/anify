import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Images } from 'lucide-react';

import { GlassContainer, GlassGrid } from '@/components/ui/glass-card';
import { MemoryCard } from '@/components/memory/MemoryCard';
import { MemoryDetail } from '@/components/memory/MemoryDetail';
import { MemoryListState } from '@/components/memory/MemoryListState';
import { useMediaBookmarks } from '@/hooks/useMediaBookmarks';
import { useAppI18n } from '@/i18n/useAppI18n';

export const Route = createFileRoute('/_game/memories')({
  component: MemoriesPage,
});

function MemoriesPage() {
  const { t } = useAppI18n();
  const { items, loading, error, retry, pendingTaskId, setSaved } = useMediaBookmarks();
  // Keep only the ID: the detail follows renewed links and closes when the memory leaves the list.
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items?.find(({ taskId }) => taskId === openId);

  return (
    <GlassContainer>
      {/* CG Gallery: full width, icon + label, glass style */}
      <Link
        to="/cg"
        className="mb-6 flex w-full items-center gap-4 rounded-xl border border-white/10 bg-white/5 py-3.5 pl-4 pr-5 backdrop-blur-xl transition hover:border-violet-500/30 hover:bg-violet-950/20 md:gap-5 md:py-4 md:pl-5"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-violet-950/40 text-violet-300 md:h-11 md:w-11">
          <Images className="h-5 w-5 md:h-6 md:w-6" />
        </div>
        <span className="flex-1 text-left text-base font-medium text-white/90">{t('memory.cg')}</span>
        {items && <span className="text-base text-white/60" data-testid="memory-count">{t('memory.count', { total: items.length })}</span>}
        <span aria-hidden className="text-white/40">→</span>
      </Link>

      {items?.length ? (
        <GlassGrid cols={3}>
          {items.map((memory) => (
            <MemoryCard
              key={memory.taskId}
              disabled={pendingTaskId !== null}
              memory={memory}
              onOpen={() => setOpenId(memory.taskId)}
              onRemove={() => void setSaved(memory, false)}
            />
          ))}
        </GlassGrid>
      ) : <MemoryListState error={error} loading={loading} onRetry={retry} />}

      {open && <MemoryDetail memory={open} onClose={() => setOpenId(null)} />}
    </GlassContainer>
  );
}
