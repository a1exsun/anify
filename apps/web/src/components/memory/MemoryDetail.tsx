import { Calendar, Share2 } from 'lucide-react';

import { GameOverlayPanel } from '@/components/GameOverlayPanel';
import { formatDate } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { MediaBookmark } from '@/lib/media-bookmarks';
import { MemoryMedia, useMemoryTitle } from './MemoryMedia';

export function MemoryDetail({ memory, onClose }: { memory: MediaBookmark; onClose: () => void }) {
  const { t } = useAppI18n();
  const title = useMemoryTitle()(memory);

  return (
    <GameOverlayPanel title={title} onClose={onClose} widthClass="w-[90vw] max-w-[600px]">
      <div className="max-h-[70vh] space-y-4 overflow-y-auto" data-testid="memory-detail">
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-amber-400/40 bg-black/20">
          <MemoryMedia className="h-full w-full object-contain" memory={memory} />
        </div>
        <p className="whitespace-pre-wrap text-base leading-relaxed text-white/80 [overflow-wrap:anywhere]">{memory.summary}</p>
        <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-4 text-base text-white/60">
          <span className="flex items-center gap-1.5">
            <Calendar aria-hidden size={14} />
            {formatDate(memory.createdAt, { year: 'numeric', month: 'long', day: 'numeric' })}
          </span>
          {'share' in navigator && (
            <button
              aria-label={t('memory.shareAria')}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/5 text-white/60 transition-all hover:bg-white/10"
              onClick={() => void navigator.share({ title, text: memory.summary }).catch(() => undefined)}
              type="button"
            >
              <Share2 aria-hidden size={18} />
            </button>
          )}
        </div>
      </div>
    </GameOverlayPanel>
  );
}
