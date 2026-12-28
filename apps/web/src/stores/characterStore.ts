import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CharacterStore {
  /** The key of a contact; null until the player chooses. */
  activeCharacterId: string | null;
  setActiveCharacter: (key: string | null) => void;
}

export const useCharacterStore = create<CharacterStore>()(
  persist(
    (set) => ({
      activeCharacterId: null,
      setActiveCharacter: (key) => set({ activeCharacterId: key }),
    }),
    {
      name: 'anify-active-character',
    }
  )
);
