import { useEffect, useRef } from "react";
import { Check } from "lucide-react";

import { useGameData } from "@/contexts/GameDataContext";
import { useContacts } from "@/hooks/useContacts";
import { useAppI18n } from "@/i18n/useAppI18n";
import type { Contact } from "@/lib/contacts";
import { useCharacterStore } from "@/stores/characterStore";

import { GameOverlayPanel } from "./GameOverlayPanel";
import { CharacterPortrait } from "./ui/CharacterPortrait";
import { NameInitial, WorldPicture } from "./ui/WorldPicture";

interface CharacterCardProps {
  contact: Contact;
  isSelected: boolean;
  onSelect: (key: string) => void;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

function CharacterCard({
  contact,
  isSelected,
  onSelect,
  cardRef,
}: CharacterCardProps) {
  const { t } = useAppI18n();
  const { name, portrait, figure, face, person } = contact;
  const initial = <NameInitial name={name} className="text-5xl" />;
  return (
    <div
      ref={cardRef}
      data-ui-feedback="glass"
      className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-2xl border-2 bg-black/10 transition-all duration-200 active:scale-[0.97] ${
        isSelected
          ? "border-pink-400/80 shadow-[0_0_14px_rgba(244,114,182,0.5)]"
          : "border-pink-300/30"
      }`}
      onClick={() => onSelect(contact.key)}
    >
      {/* Half-body portrait */}
      <div className="h-full w-full transition-all duration-500 ease-out group-hover:scale-105 group-hover:brightness-110">
        <div className="h-full w-full" style={{ animation: "card-breathing 4s ease-in-out infinite" }}>
          {portrait && figure
            ? <CharacterPortrait alt={name} className="min-h-full w-full" face={face} fallback={initial} figure={figure} src={portrait} />
            : <WorldPicture alt={name} className="h-full w-full object-cover object-top" fallback={initial} src={portrait} />}
        </div>
      </div>

      {contact.draftId && (
        <span className="absolute left-2 top-2 rounded-full border border-amber-300/40 bg-amber-500/60 px-2 text-base text-white">{t("overlay.contacts.draft")}</span>
      )}

      {/* Selected checkmark */}
      {isSelected && (
        <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 shadow-[0_0_8px_rgba(244,114,182,0.8)]">
          <Check size={14} className="text-white" strokeWidth={3} />
        </div>
      )}

      {/* Bottom gradient info area */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3">
        {/* Affinity bar */}
        {person && (
          <div
            className="mb-2 h-1 overflow-hidden rounded-full bg-white/20"
            style={{
              boxShadow: "inset 0 0 4px rgba(244,114,182,0.3)",
            }}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-400 to-pink-500"
              style={{
                width: `${person.baseFavorability}%`,
                boxShadow: "0 0 6px rgba(244,114,182,0.6)",
              }}
            />
          </div>
        )}

        {/* Name */}
        <span
          className="block break-words font-semibold text-white"
          style={{
            fontFamily: "Georgia, serif",
            textShadow: "0 1px 4px rgba(0,0,0,0.8)",
          }}
        >
          {name}
        </span>
        {contact.author && <span className="block truncate text-base leading-6 text-white/80">{t("overlay.contacts.author", { name: contact.author })}</span>}
        {contact.offline && <span className="block text-base leading-6 text-white/80">{t("home.offline")}</span>}
      </div>
    </div>
  );
}

interface ContactsModalProps {
  /** Whether nobody can talk to the chosen draft any more, which brought the player here. */
  draftGone: boolean;
  onClose: () => void;
}

export function ContactsModal({ draftGone, onClose }: ContactsModalProps) {
  const { t } = useAppI18n();
  const { world, published, drafts, failed } = useContacts();
  const { contact } = useGameData();
  const setActiveCharacter = useCharacterStore((state) => state.setActiveCharacter);
  const activeCardRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const groups = [
    { title: t("overlay.contacts.world"), contacts: world },
    { title: t("overlay.contacts.published"), contacts: published },
    { title: t("overlay.contacts.drafts"), contacts: drafts },
  ].filter(({ contacts }) => contacts.length > 0);
  const activeShown = groups.some(({ contacts }) => contacts.some(({ key }) => key === contact?.key));

  // Scroll to the active character once, because the groups arrive one after another.
  useEffect(() => {
    if (activeShown && activeCardRef.current && scrollContainerRef.current) {
      requestAnimationFrame(() => {
        const container = scrollContainerRef.current;
        const card = activeCardRef.current;
        if (container && card) {
          const cardTop = card.offsetTop;
          const cardHeight = card.offsetHeight;
          const containerHeight = container.offsetHeight;
          container.scrollTop = cardTop - (containerHeight - cardHeight) / 2;
        }
      });
    }
  }, [activeShown]);

  const handleSelectContact = (key: string) => {
    setActiveCharacter(key);
    onClose();
  };

  return (
    <GameOverlayPanel
      onClose={onClose}
      title={t("overlay.contacts.title")}
      widthClass="w-[95vw] max-w-[800px]"
    >
      {/* Contacts grid */}
      <div ref={scrollContainerRef} className="max-h-full overflow-y-auto overscroll-contain">
        {draftGone && <p className="mb-4 rounded-xl border border-amber-300/40 bg-amber-500/25 p-3 text-base text-white" role="alert">{t("overlay.contacts.draftGone")}</p>}
        {groups.map(({ title, contacts }) => (
          <section key={title} className="pb-4">
            <h2 className="mb-2 text-base font-semibold text-white/80">{title}</h2>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {contacts.map((candidate) => (
                <CharacterCard
                  key={candidate.key}
                  contact={candidate}
                  isSelected={contact?.key === candidate.key}
                  onSelect={handleSelectContact}
                  cardRef={contact?.key === candidate.key ? activeCardRef : undefined}
                />
              ))}
            </div>
          </section>
        ))}
        {failed && <p className="pb-2 text-base text-white/70" role="status">{t("overlay.contacts.failed")}</p>}
      </div>
    </GameOverlayPanel>
  );
}
