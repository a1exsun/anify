import { CharacterPortrait } from '@/components/ui/CharacterPortrait';
import { NameInitial } from '@/components/ui/WorldPicture';
import { usePublishedCharacters } from '@/hooks/useContacts';
import { useAppI18n } from '@/i18n/useAppI18n';
import type { AdventureCompanion } from '@/types/engine';

/** The character whom the player took along. */
export function AdventureCompanionBadge({ companion }: { companion: AdventureCompanion }) {
  const { t } = useAppI18n();
  const { data: published } = usePublishedCharacters(true);
  const card = published?.find(({ id }) => id === companion.id);
  const initial = <NameInitial className="aspect-square" name={companion.name} />;
  return (
    <section
      aria-label={t('adventureEntry.teammate')}
      className="flex items-center gap-3 rounded-2xl border border-white/15 bg-black/45 px-3 py-2 text-white backdrop-blur-md"
      data-testid="adventure-companion"
    >
      <span aria-hidden className="w-10 shrink-0 overflow-hidden rounded-full border border-emerald-300/55 bg-emerald-300/20">
        {card?.portrait ? <CharacterPortrait alt="" face={card.face} fallback={initial} figure={card.figure} show="head" src={card.portrait} /> : initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-semibold">{companion.name}</span>
        <span className="block truncate text-base text-white/70">{companion.description}</span>
      </span>
    </section>
  );
}
