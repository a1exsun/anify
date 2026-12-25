import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';

import { useAppI18n } from '@/i18n/useAppI18n';
import type { MediaBookmark } from '@/lib/media-bookmarks';
import { MemoryMedia, useMemoryTitle } from './MemoryMedia';

/** Media-only display: tiles show no text until hovered, and a click opens the lightbox. */
export function CGGallery({ memories }: { memories: MediaBookmark[] }) {
  const { t } = useAppI18n();
  const titleOf = useMemoryTitle();
  // Keep only the ID: the lightbox follows renewed links and closes when the memory leaves the list.
  const [openId, setOpenId] = useState<string | null>(null);
  const open = memories.find(({ taskId }) => taskId === openId);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {memories.map((memory, index) => (
          <motion.button
            key={memory.taskId}
            aria-label={titleOf(memory)}
            type="button"
            data-testid={`cg-${memory.taskId}`}
            data-ui-feedback="glass"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              duration: 0.25,
              delay: index * 0.03,
              ease: [0.25, 0.46, 0.45, 0.94],
            }}
            onClick={() => setOpenId(memory.taskId)}
            className="group relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-xl border border-violet-500/25 bg-black/40 shadow-lg shadow-violet-950/20 outline-none transition-all duration-300 hover:scale-[1.02] hover:border-violet-400/50 hover:shadow-violet-500/15 focus-visible:ring-2 focus-visible:ring-violet-400/60"
          >
            <div className="absolute inset-0">
              <MemoryMedia className="h-full w-full object-cover transition duration-300 group-hover:scale-105" memory={memory} />
            </div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              <p className="line-clamp-1 text-center text-base font-medium text-white drop-shadow-md">{titleOf(memory)}</p>
            </div>
          </motion.button>
        ))}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-sm"
            data-testid="cg-lightbox"
            onClick={() => setOpenId(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative flex max-h-[90vh] max-w-[95vw] flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setOpenId(null)}
                className="absolute -top-12 right-0 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
                aria-label={t('common.close')}
              >
                <X className="h-5 w-5" />
              </button>
              <div className="overflow-hidden rounded-xl border border-violet-500/30 shadow-2xl shadow-violet-950/40">
                <MemoryMedia className="max-h-[80vh] w-auto max-w-full object-contain" memory={open} />
              </div>
              <p className="mt-3 max-w-md truncate text-center text-base text-white/80">{titleOf(open)}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
