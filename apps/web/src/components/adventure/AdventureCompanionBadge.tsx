import { useAppI18n } from '@/i18n/useAppI18n';
import type { AdventureCompanion } from '@/types/engine';

/** The player's private teammate, whom the GM voices because it has no character plugin of its own. */
export function AdventureCompanionBadge({ companion }: { companion: AdventureCompanion }) {
  const { t } = useAppI18n();
  return (
    <section
      aria-label={t('adventureEntry.teammate')}
      className="flex items-center gap-3 rounded-2xl border border-white/15 bg-black/45 px-3 py-2 text-white backdrop-blur-md"
      data-testid="adventure-companion"
    >
      <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-300/55 bg-emerald-300/20 text-base font-semibold">
        {[...companion.name][0]}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-semibold">{companion.name}</span>
        <span className="block truncate text-base text-white/70">{companion.description}</span>
      </span>
    </section>
  );
}
