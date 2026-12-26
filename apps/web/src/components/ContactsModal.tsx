import { useEffect, useRef } from "react";
import { Check } from "lucide-react";

import { useCharacters } from "@/hooks/useCharacters";
import type { WorldMetaCharacter } from "@/types/world-metadata";
import { useAppI18n } from "@/i18n/useAppI18n";
import { useCharacterStore } from "@/stores/characterStore";

import { GameOverlayPanel } from "./GameOverlayPanel";
import { NameInitial, WorldPicture } from "./ui/WorldPicture";

interface CharacterCardProps {
  character: WorldMetaCharacter;
  isSelected: boolean;
  onSelect: (id: string) => void;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

function CharacterCard({
  character,
  isSelected,
  onSelect,
  cardRef,
}: CharacterCardProps) {
  return (
    <div
      ref={cardRef}
      data-ui-feedback="glass"
      className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-2xl border-2 bg-black/10 transition-all duration-200 active:scale-[0.97] ${
        isSelected
          ? "border-pink-400/80 shadow-[0_0_14px_rgba(244,114,182,0.5)]"
          : "border-pink-300/30"
      }`}
      onClick={() => onSelect(character.id)}
    >
      {/* Half-body portrait */}
      <WorldPicture
        src={character.portrait}
        alt={character.name}
        className="h-full w-full object-cover object-top transition-all duration-500 ease-out group-hover:scale-105 group-hover:brightness-110"
        style={{
          animation: "card-breathing 4s ease-in-out infinite",
        }}
        fallback={<NameInitial name={character.name} className="text-5xl" />}
      />

      {/* Selected checkmark */}
      {isSelected && (
        <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 shadow-[0_0_8px_rgba(244,114,182,0.8)]">
          <Check size={14} className="text-white" strokeWidth={3} />
        </div>
      )}

      {/* Bottom gradient info area */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3">
        {/* Affinity bar */}
        <div
          className="mb-2 h-1 overflow-hidden rounded-full bg-white/20"
          style={{
            boxShadow: "inset 0 0 4px rgba(244,114,182,0.3)",
          }}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-pink-400 to-pink-500"
            style={{
              width: `${character.baseFavorability}%`,
              boxShadow: "0 0 6px rgba(244,114,182,0.6)",
            }}
          />
        </div>

        {/* Name */}
        <span
          className="block break-words font-semibold text-white"
          style={{
            fontFamily: "Georgia, serif",
            textShadow: "0 1px 4px rgba(0,0,0,0.8)",
          }}
        >
          {character.name}
        </span>
      </div>
    </div>
  );
}

interface ContactsModalProps {
  onClose: () => void;
}

export function ContactsModal({ onClose }: ContactsModalProps) {
  const { t } = useAppI18n();
  const { characters: worldCharacters } = useCharacters();
  const characters = worldCharacters.filter((character) => !!character.codexPluginId);
  const { activeCharacterId, setActiveCharacter } = useCharacterStore();
  const activeCardRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Scroll to active character on mount
  useEffect(() => {
    if (characters.length > 0 && activeCardRef.current && scrollContainerRef.current) {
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
  }, [characters.length]);

  const handleSelectContact = (characterId: string) => {
    setActiveCharacter(characterId);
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
        <div className="grid grid-cols-2 gap-4 pb-2 md:grid-cols-3 lg:grid-cols-4">
          {characters.map((character) => (
            <CharacterCard
              key={character.id}
              character={character}
              isSelected={activeCharacterId === character.id}
              onSelect={handleSelectContact}
              cardRef={activeCharacterId === character.id ? activeCardRef : undefined}
            />
          ))}
        </div>
      </div>
    </GameOverlayPanel>
  );
}
