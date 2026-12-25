import { useEffect, useRef } from 'react';
import { BookmarkPlus, Check, Loader2 } from 'lucide-react';
import { InlineMarkdownText } from '@/components/ui/InlineMarkdownText';
import { MediaElapsedTime } from './MediaElapsedTime';
import { useAppI18n } from '@/i18n/useAppI18n';
import { displayMediaUrl } from '@/lib/adventure-media-display';
import { isPendingMediaTask, type AdventureMediaTask } from '@/lib/adventure-media-list';
import { cn } from '@/lib/utils';

const CANCELLED_MEDIA_ERROR = 'Generation cancelled.';

/** Loads and plays when it comes near the screen, and pauses when it leaves. */
function CardVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  // A renewed link stops the video, so it is observed anew.
  useEffect(() => {
    const video = ref.current!;
    // Browsers without scrollMargin start when the card itself is in view.
    const observer = new IntersectionObserver((entries) => {
      // The browser may refuse to play, for example to save power, and leaving the screen interrupts the start.
      if (entries.at(-1)!.isIntersecting) void video.play().catch(() => undefined);
      else video.pause();
    }, { scrollMargin: '200px' } as IntersectionObserverInit);
    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);
  return <video ref={ref} src={src} preload="none" className="h-full w-full object-cover" loop muted playsInline />;
}

export function AdventureMediaCard({ task, onSelect, onToggleSaved, saved, saving, saveDisabled, onCancel, cancelling, bubbleClassName, panelClassName }: {
  task: AdventureMediaTask;
  onSelect: () => void;
  onToggleSaved: () => void;
  saved: boolean;
  saving: boolean;
  saveDisabled: boolean;
  onCancel?: () => void;
  cancelling?: boolean;
  bubbleClassName: string;
  panelClassName: string;
}) {
  const { t } = useAppI18n();
  const Icon = saving ? Loader2 : saved ? Check : BookmarkPlus;
  const failedText = task.error === CANCELLED_MEDIA_ERROR ? t('adventure.media.cancelled') : task.error;
  return (
    <div className="flex justify-center pt-2">
      <div className={bubbleClassName}>
        {task.status === 'completed' && (
          <button
            type="button"
            onClick={onSelect}
            className="relative aspect-video w-full cursor-pointer overflow-hidden rounded-[22px] bg-black/30 transition-transform duration-200 hover:scale-[1.01]"
            aria-label={t(task.kind === 'image' ? 'adventure.media.setImageBackground' : 'adventure.media.setVideoBackground')}
          >
            {task.kind === 'image'
              ? <img loading="lazy" src={displayMediaUrl(task.url)} alt="" className="h-full w-full object-cover" />
              : <CardVideo src={displayMediaUrl(task.url)} />}
          </button>
        )}
        {task.status === 'failed' && (
          <p className="px-4 py-3 text-base text-amber-200" role="alert" data-testid="adventure-media-failed">
            {failedText || t('adventure.media.failed')}
          </p>
        )}
        {isPendingMediaTask(task) && (
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-[22px] bg-black/30" data-testid={`adventure-media-pending-${task.kind}`}>
            <div className="flex flex-col items-center gap-2">
              <span className="text-base font-medium uppercase tracking-wide text-sky-200/90" data-testid={`adventure-media-stage-${task.kind}`}>
                {t(task.status === 'running' ? 'adventure.media.stage.rendering' : 'adventure.media.stage.submitting')}
              </span>
              <span className="animate-pulse text-base text-white/80"><MediaElapsedTime startedAt={task.created_at} /></span>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={cancelling}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-base font-medium text-white transition-colors hover:bg-black/70 disabled:cursor-wait disabled:opacity-70"
                  aria-label={t('adventure.media.cancel')}
                  data-testid={`adventure-media-cancel-${task.kind}`}
                >
                  {cancelling && <Loader2 size={13} className="animate-spin" />}
                  <span>{t('adventure.media.cancel')}</span>
                </button>
              )}
            </div>
          </div>
        )}
        <div className={panelClassName}>
          <p className="whitespace-pre-wrap leading-6 text-white/90"><InlineMarkdownText text={task.summary} /></p>
        </div>
        {task.status === 'completed' && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onToggleSaved}
              disabled={saveDisabled}
              className={cn(
                'mt-2 inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-1.5 text-base font-medium backdrop-blur-md transition-colors',
                saved ? 'bg-emerald-500/80 text-white' : 'bg-black/55 text-white hover:bg-black/70',
                saveDisabled && 'opacity-80 cursor-wait',
              )}
              aria-pressed={saved}
              title={saved ? t('memory.deleteAria') : undefined}
              data-testid="adventure-media-bookmark"
            >
              <Icon size={14} className={saving ? 'animate-spin' : undefined} />
              <span>{saved ? t('memory.savedToMemories') : t('memory.saveToMemories')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
