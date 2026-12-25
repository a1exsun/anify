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
  title?: string;
  description: string;
  portrait?: string;
  live2d?: string;
  role: CharacterRole;
  location?: string;
  favorability: number;
  greeting?: string;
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
      title: c.title,
      description: c.description,
      portrait: c.portrait,
      live2d: c.live2d,
      role: c.role,
      location: c.location,
      favorability: c.baseFavorability,
      greeting: c.greeting,
    }));
  }, [characters]);

  const getCharacterInfo = useCallback((characterId: string): CharacterInfo | undefined => {
    const char = getCharacter(characterId);
    if (!char) return undefined;

    return {
      id: char.id,
      codexPluginId: char.codexPluginId,
      name: char.name,
      title: char.title,
      description: char.description,
      portrait: char.portrait,
      live2d: char.live2d,
      role: char.role,
      location: char.location,
      favorability: char.baseFavorability,
      greeting: char.greeting,
    };
  }, [getCharacter]);

  // 按角色类型筛选
  const getCharactersByRole = useCallback((role: CharacterRole) => {
    return characterList.filter(c => c.role === role);
  }, [characterList]);

  // 获取指定地点的角色
  const getCharactersInLocation = useCallback((locationId: string) => {
    return characterList.filter(c => c.location === locationId);
  }, [characterList]);

  // 默认角色（由世界元数据中的 defaultCharacter 指定）
  const defaultCharacter = useMemo(() => {
    if (!currentWorld?.world.defaultCharacter) return null;
    return getCharacterInfo(currentWorld.world.defaultCharacter) ?? null;
  }, [currentWorld, getCharacterInfo]);

  // 可招募的同伴
  const companions = useMemo(() => {
    return characterList.filter(c => c.role === 'companion');
  }, [characterList]);

  // 商人
  const merchants = useMemo(() => {
    return characterList.filter(c => c.role === 'merchant');
  }, [characterList]);

  return {
    characters: characterList,
    getCharacter: getCharacterInfo,
    getCharactersByRole,
    getCharactersInLocation,
    defaultCharacter,
    companions,
    merchants,
    loading: !currentWorld,
  };
}
