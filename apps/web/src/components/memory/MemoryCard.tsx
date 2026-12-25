import { Film, Trash2 } from 'lucide-react';

import { GlassCard, GlassBadge } from '@/components/ui/glass-card';
import { formatDate } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { MediaBookmark } from '@/lib/media-bookmarks';
import { MemoryMedia, useMemoryTitle } from './MemoryMedia';

interface MemoryCardProps {
  memory: MediaBookmark;
  disabled: boolean;
  onOpen: () => void;
  onRemove: () => void;
}

export function MemoryCard({ memory, disabled, onOpen, onRemove }: MemoryCardProps) {
  const { t } = useAppI18n();
  const title = useMemoryTitle()(memory);

  return (
    <GlassCard className="relative border border-amber-400/30 transition-all" data-testid={`memory-${memory.taskId}`} variant="hover">
      <button aria-label={title} className="relative mb-4 block aspect-video w-full cursor-pointer overflow-hidden rounded-xl bg-black/30" onClick={onOpen} type="button">
        <MemoryMedia className="h-full w-full object-cover" memory={memory} />
        {memory.kind === 'video' && (
          <span className="absolute bottom-2 left-2">
            <GlassBadge variant="default"><Film aria-hidden size={12} /></GlassBadge>
          </span>
        )}
      </button>

      <div className="mb-2 flex items-start justify-between gap-2">
        <h3 className="line-clamp-2 min-w-0 flex-1 text-base font-semibold text-white">{memory.summary || title}</h3>
        <button
          aria-label={t('memory.deleteAria')}
          className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white/60 transition-all hover:bg-rose-500/20 hover:text-rose-400 disabled:cursor-wait disabled:opacity-40"
          data-testid="memory-delete"
          disabled={disabled}
          onClick={() => { if (window.confirm(t('memory.confirmDelete'))) onRemove(); }}
          type="button"
        >
          <Trash2 aria-hidden size={18} />
        </button>
      </div>
      <p className="text-right text-base text-white/50">{formatDate(memory.createdAt)}</p>
    </GlassCard>
  );
}
