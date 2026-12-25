import { useCallback } from "react";

import type { CharacterInfo } from "@/hooks/useCharacters";
import { useCharacters } from "@/hooks/useCharacters";

export function useAllCharacters() {
  const { characters } = useCharacters();

  const getCharacter = useCallback(
    (id: string): CharacterInfo | undefined => characters.find((c) => c.id === id),
    [characters]
  );

  return { characters, getCharacter };
}
