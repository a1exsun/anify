// src/contexts/WorldContext.tsx

import * as React from 'react';
import type {
  WorldMetadata,
  WorldMetaCharacter,
} from '@/types/world-metadata';
import i18n from '@/i18n';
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
  getCharacter: (characterId: string) => WorldMetaCharacter | undefined;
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
  const latestWorldIdRef = React.useRef<string | null>(null);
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
    latestWorldIdRef.current = targetWorldId;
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

  React.useEffect(() => {
    // The names of a world come in one language. This also replaces an answer that is still on its way.
    const reload = () => {
      if (!latestWorldIdRef.current) return;
      setSnapshot((current) => ({ ...current, currentWorld: null }));
      void loadWorld(latestWorldIdRef.current).catch((error) => {
        console.error('[WorldProvider] Failed to load the world in another language:', error);
      });
    };
    i18n.on('languageChanged', reload);
    return () => i18n.off('languageChanged', reload);
  }, [loadWorld]);

  // 便捷访问器
  const getCharacter = React.useCallback(
    (characterId: string) => snapshot.currentWorld?.characters.find(c => c.id === characterId),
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
      getCharacter,
    }),
    [
      snapshot.currentWorld,
      snapshot.currentWorldId,
      snapshot.isLoading,
      snapshot.error,
      loadWorld,
      getCharacter,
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

export function useWorldCharacters() {
  const { currentWorld } = useWorld();
  return currentWorld?.characters ?? [];
}
