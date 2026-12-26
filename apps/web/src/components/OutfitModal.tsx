import { Check } from 'lucide-react';

import { useWorld } from '@/contexts/WorldContext';
import { useAppI18n } from '@/i18n/useAppI18n';
import { characterPortraitOptions, selectedCharacterPortrait } from '@/lib/characterPortraits';
import { useOutfitStore } from '@/stores/outfitStore';
import { GameOverlayPanel } from './GameOverlayPanel';
import { NameInitial, WorldPicture } from './ui/WorldPicture';

interface OutfitModalProps {
  characterId: string;
  onClose: () => void;
}

export function OutfitModal({ characterId, onClose }: OutfitModalProps) {
  const { t } = useAppI18n();
  const { currentWorld, isLoading, getCharacter } = useWorld();
  const selectedId = useOutfitStore((state) => state.equippedByCharacter[characterId]);
  const setEquippedOutfit = useOutfitStore((state) => state.setEquippedOutfit);
  const options = characterPortraitOptions(getCharacter(characterId), currentWorld?.outfits ?? [], t('overlay.outfit.defaultName'));
  const selected = selectedCharacterPortrait(options, selectedId);

  return (
    <GameOverlayPanel onClose={onClose} title={t('overlay.outfit.title')} widthClass="w-[95vw] max-w-[800px]">
      {isLoading ? <p className="py-12 text-center text-white/60">{t('overlay.outfit.loading')}</p> : options.length === 0 ? (
        <p className="py-12 text-center text-white/60">{t('overlay.outfit.empty')}</p>
      ) : (
        <div className="max-h-full overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-2 gap-4 pb-2 md:grid-cols-3 lg:grid-cols-4">
            {options.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-label={option.name}
                aria-pressed={selected?.id === option.id}
                className={`relative overflow-hidden rounded-xl border bg-white/5 text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-300 ${selected?.id === option.id ? 'border-amber-300' : 'border-white/20'}`}
                onClick={() => { setEquippedOutfit(characterId, option.id); onClose(); }}
              >
                <WorldPicture src={option.thumbnail} alt={option.name} className="aspect-[3/4] w-full object-contain" fallback={<NameInitial name={option.name} className="aspect-[3/4] h-auto text-5xl" />} />
                <span className="block px-2 py-3 text-base">{option.name}</span>
                {selected?.id === option.id && <Check aria-hidden className="absolute right-2 top-2 size-5 text-amber-300" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </GameOverlayPanel>
  );
}
