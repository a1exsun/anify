import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CharacterStore {
  activeCharacterId: string | null;
  setActiveCharacter: (id: string) => void;
}

export const useCharacterStore = create<CharacterStore>()(
  persist(
    (set) => ({
      activeCharacterId: null,
      setActiveCharacter: (id) => set({ activeCharacterId: id }),
    }),
    {
      name: 'anify-active-character',
    }
  )
);
