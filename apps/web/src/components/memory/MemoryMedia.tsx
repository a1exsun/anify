import { ImageOff } from 'lucide-react';

import { useAppI18n } from '@/i18n/useAppI18n';
import { displayMediaUrl } from '@/lib/adventure-media-display';
import type { MediaBookmark } from '@/lib/media-bookmarks';
import { resolveAssetUrl } from '@/lib/resolveAssetUrl';

/** The first line names a memory; a bookmark whose task is gone has no summary. */
export function useMemoryTitle() {
  const { t } = useAppI18n();
  return (memory: MediaBookmark) => memory.summary.trim().split('\n')[0] || t('memory.untitled');
}

export function MemoryMedia({ memory, className }: { memory: MediaBookmark; className: string }) {
  const { t } = useAppI18n();
  const title = useMemoryTitle()(memory);
  if (!memory.url) {
    return (
      <span className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center text-base text-white/70" data-testid="memory-missing">
        <ImageOff aria-hidden size={28} />
        {t('memory.missingFile')}
      </span>
    );
  }
  const src = resolveAssetUrl(displayMediaUrl(memory.url));
  return memory.kind === 'video'
    ? <video aria-label={title} autoPlay className={className} loop muted playsInline src={src} />
    : <img alt={title} className={className} src={src} />;
}
