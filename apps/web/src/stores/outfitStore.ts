import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface OutfitStore {
  equippedByCharacter: Record<string, string>;
  setEquippedOutfit: (characterId: string, outfitId: string) => void;
  getEquippedOutfitId: (characterId: string) => string | undefined;
}

/** Device-local portrait preferences; available images come from world metadata. */
export const useOutfitStore = create<OutfitStore>()(
  persist(
    (set, get) => ({
      equippedByCharacter: {},
      setEquippedOutfit: (characterId, outfitId) => set((state) => {
        const next = { ...state.equippedByCharacter };
        if (outfitId) next[characterId] = outfitId;
        else delete next[characterId];
        return { equippedByCharacter: next };
      }),
      getEquippedOutfitId: (characterId) => get().equippedByCharacter[characterId],
    }),
    { name: 'anify-equipped-outfit', partialize: (state) => ({ equippedByCharacter: state.equippedByCharacter }) },
  ),
);
