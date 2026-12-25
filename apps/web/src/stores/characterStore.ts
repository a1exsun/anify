import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CharacterStore {
  activeCharacterId: string | null;
  setActiveCharacter: (id: string) => void;
  clearActiveCharacter: () => void;
}

export const useCharacterStore = create<CharacterStore>()(
  persist(
    (set) => ({
      activeCharacterId: null,
      setActiveCharacter: (id) => set({ activeCharacterId: id }),
      clearActiveCharacter: () => set({ activeCharacterId: null }),
    }),
    {
      name: 'anify-active-character',
    }
  )
);
