import { useWorld } from '@/contexts/WorldContext';
import type { Character } from '@anify/module-contract';

const NO_CHARACTERS: Character[] = [];

export function useCharacters() {
  const { currentWorld, getCharacter } = useWorld();
  const defaultId = currentWorld?.world.defaultCharacter;
  return {
    characters: currentWorld?.characters ?? NO_CHARACTERS,
    getCharacter,
    defaultCharacter: (defaultId && getCharacter(defaultId)) || null,
  };
}
