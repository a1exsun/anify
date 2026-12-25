// src/contexts/WorldContext.tsx

import * as React from 'react';
import type {
  WorldMetadata,
  Area,
  WorldMetaCharacter,
  WorldMetaQuest,
  SceneConfig,
  Item,
} from '@/types/world-metadata';
import { WebDataProvider } from '@/lib/adapters/WebDataProvider';

// ============================================================================
// Types
// ============================================================================

interface WorldContextState {
  // 当前加载的世界
  currentWorld: WorldMetadata | null;
  currentWorldId: string | null;

  // 加载状态
  isLoading: boolean;
  error: Error | null;
}

interface WorldContextActions {
  // 世界管理
  loadWorld: (worldId: string, forceRefresh?: boolean) => Promise<void>;

  // 便捷访问器
  getArea: (areaId: string) => Area | undefined;
  getCharacter: (characterId: string) => WorldMetaCharacter | undefined;
  getQuest: (questId: string) => WorldMetaQuest | undefined;
  getScene: (sceneId: string) => SceneConfig | undefined;
}

type WorldContextType = WorldContextState & WorldContextActions;

// ============================================================================
// Context
// ============================================================================

const WorldContext = React.createContext<WorldContextType | null>(null);

// ============================================================================
// Provider
// ============================================================================

export function WorldProvider({ children }: { children: React.ReactNode }) {
  const providerRef = React.useRef(new WebDataProvider());
  const latestRequestRef = React.useRef(0);
  const [snapshot, setSnapshot] = React.useState<WorldContextState>({
    currentWorld: null,
    currentWorldId: null,
    isLoading: false,
    error: null,
  });

  const loadWorld = React.useCallback(async (worldId: string, forceRefresh?: boolean) => {
    const targetWorldId = worldId.trim();
    if (!targetWorldId) throw new Error('World ID is required');
    const request = ++latestRequestRef.current;
    setSnapshot((current) => ({ ...current, isLoading: true, error: null }));
    try {
      const currentWorld = await providerRef.current.loadWorld(targetWorldId, { skipCache: forceRefresh });
      // A slower response for a world the player already left must not replace the current one.
      if (request !== latestRequestRef.current) return;
      setSnapshot((current) => ({
        ...current,
        currentWorld,
        currentWorldId: targetWorldId,
        isLoading: false,
      }));
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      if (request === latestRequestRef.current) {
        setSnapshot((current) => ({ ...current, error, isLoading: false }));
      }
      throw error;
    }
  }, []);

  // 便捷访问器
  const getArea = React.useCallback(
    (areaId: string) => snapshot.currentWorld?.areas.find(a => a.id === areaId),
    [snapshot.currentWorld]
  );

  const getCharacter = React.useCallback(
    (characterId: string) => snapshot.currentWorld?.characters.find(c => c.id === characterId),
    [snapshot.currentWorld]
  );

  const getQuest = React.useCallback(
    (questId: string) => snapshot.currentWorld?.quests.find(q => q.id === questId),
    [snapshot.currentWorld]
  );

  const getScene = React.useCallback(
    (sceneId: string) => snapshot.currentWorld?.scenes[sceneId],
    [snapshot.currentWorld]
  );

  const value = React.useMemo<WorldContextType>(
    () => ({
      // State
      currentWorld: snapshot.currentWorld,
      currentWorldId: snapshot.currentWorldId,
      isLoading: snapshot.isLoading,
      error: snapshot.error,

      // Actions
      loadWorld,
      getArea,
      getCharacter,
      getQuest,
      getScene,
    }),
    [
      snapshot.currentWorld,
      snapshot.currentWorldId,
      snapshot.isLoading,
      snapshot.error,
      loadWorld,
      getArea,
      getCharacter,
      getQuest,
      getScene,
    ]
  );

  return (
    <WorldContext.Provider value={value}>
      {children}
    </WorldContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================

export function useWorld() {
  const context = React.useContext(WorldContext);
  if (!context) {
    throw new Error('useWorld must be used within a WorldProvider');
  }
  return context;
}

// ============================================================================
// Selector Hooks (Performance Optimization)
// ============================================================================

export function useCurrentWorld() {
  const { currentWorld } = useWorld();
  return currentWorld;
}

export function useWorldAreas() {
  const { currentWorld } = useWorld();
  return currentWorld?.areas ?? [];
}

export function useWorldCharacters() {
  const { currentWorld } = useWorld();
  return currentWorld?.characters ?? [];
}

export function useWorldEquipment() {
  const { currentWorld } = useWorld();
  return currentWorld?.equipment ?? [];
}

export function useWorldItems(): Item[] {
  const { currentWorld } = useWorld();
  return currentWorld?.items ?? [];
}
