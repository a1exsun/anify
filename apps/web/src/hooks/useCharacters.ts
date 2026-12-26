import { useWorld } from '@/contexts/WorldContext';
import type { WorldMetaCharacter } from '@/types/world-metadata';

const NO_CHARACTERS: WorldMetaCharacter[] = [];

export function useCharacters() {
  const { currentWorld, getCharacter } = useWorld();
  const defaultId = currentWorld?.world.defaultCharacter;
  return {
    characters: currentWorld?.characters ?? NO_CHARACTERS,
    getCharacter,
    defaultCharacter: (defaultId && getCharacter(defaultId)) || null,
  };
}
