import { Loader2 } from 'lucide-react';

import { useAppI18n } from '@/i18n/useAppI18n';

/** Shown instead of the memories while there is nothing to list; a failed read never looks like an empty album. */
export function MemoryListState({ error, loading, onRetry }: { error: string | null; loading: boolean; onRetry: () => void }) {
  const { t } = useAppI18n();
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20" role="status">
        <Loader2 aria-label={t('common.loading')} className="h-8 w-8 animate-spin text-white/50" />
      </div>
    );
  }
  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-black/20 px-4 py-16 text-center text-base text-white/70">
      {error ? (
        <>
          <p className="[overflow-wrap:anywhere]" role="alert">{error}</p>
          <button className="min-h-11 rounded-xl border border-white/20 bg-white/10 px-5 text-white transition hover:bg-white/20" data-testid="memory-retry" onClick={onRetry} type="button">
            {t('common.retry')}
          </button>
        </>
      ) : <p data-testid="memory-empty">{t('memory.empty')}</p>}
    </div>
  );
}
