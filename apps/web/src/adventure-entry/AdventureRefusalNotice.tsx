import { X } from 'lucide-react';

import { useAppI18n } from '@/i18n/useAppI18n';
import { dismissRefusal, type RefusalReason } from './refusal-notice';

/** Why the player's last write was refused; placed by `AppNotices`. */
export function AdventureRefusalNotice({ reason }: { reason: RefusalReason }) {
  const { t } = useAppI18n();
  return (
    <div
      className="flex w-full items-start gap-3 rounded-2xl border border-amber-200/40 bg-stone-950/90 px-4 py-3 text-white shadow-xl"
      data-testid="adventure-refusal-notice"
      role="alert"
    >
      <div className="min-w-0 flex-1 text-base leading-6 [overflow-wrap:anywhere]">
        <p className="font-semibold">{t('adventureEntry.refused')}</p>
        <p className="text-white/85">{'refusal' in reason
          ? t(`engine.refusal.${reason.refusal.code}`, { ...reason.refusal, item: reason.item })
          : t(`adventureEntry.error.${reason.code}`)}</p>
      </div>
      <button
        aria-label={t('common.close')}
        className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-amber-200"
        data-testid="adventure-refusal-dismiss"
        onClick={dismissRefusal}
        type="button"
      >
        <X aria-hidden size={18} />
      </button>
    </div>
  );
}
