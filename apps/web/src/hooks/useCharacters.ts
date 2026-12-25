// src/hooks/useCharacters.ts

import { useMemo, useCallback } from 'react';
import { useWorld, useWorldCharacters as useWorldCharactersContext } from '@/contexts/WorldContext';
import type { CharacterRole } from '@/types/world-metadata';

// ============================================================================
// Types
// ============================================================================

export interface CharacterInfo {
  id: string;
  codexPluginId?: string;
  name: string;
  portrait?: string;
  role: CharacterRole;
  location?: string;
  favorability: number;
}

/**
 * 获取当前世界的角色列表
 */
export function useCharacters() {
  const characters = useWorldCharactersContext();
  const { getCharacter, currentWorld } = useWorld();

  const characterList: CharacterInfo[] = useMemo(() => {
    return characters.map(c => ({
      id: c.id,
      codexPluginId: c.codexPluginId,
      name: c.name,
      portrait: c.portrait,
      role: c.role,
      location: c.location,
      favorability: c.baseFavorability,
    }));
  }, [characters]);

  const getCharacterInfo = useCallback((characterId: string): CharacterInfo | undefined => {
    const char = getCharacter(characterId);
    if (!char) return undefined;

    return {
      id: char.id,
      codexPluginId: char.codexPluginId,
      name: char.name,
      portrait: char.portrait,
      role: char.role,
      location: char.location,
      favorability: char.baseFavorability,
    };
  }, [getCharacter]);

  // 默认角色（由世界元数据中的 defaultCharacter 指定）
  const defaultCharacter = useMemo(() => {
    if (!currentWorld?.world.defaultCharacter) return null;
    return getCharacterInfo(currentWorld.world.defaultCharacter) ?? null;
  }, [currentWorld, getCharacterInfo]);

  return {
    characters: characterList,
    defaultCharacter,
  };
}
