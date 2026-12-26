// src/contexts/WorldContext.tsx

import * as React from 'react';
import type {
  WorldMetadata,
  WorldMetaCharacter,
} from '@/types/world-metadata';
import i18n from '@/i18n';
import { WebDataProvider } from '@/lib/adapters/WebDataProvider';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';

const WORLDS_ENDPOINT = '/api/v1/worlds';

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
  // 世界管理。失败时顶部提示带「重试」，不会抛出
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
      const { notice, dismiss } = useGlobalRequestErrorStore.getState();
      if (notice?.endpoint === WORLDS_ENDPOINT) dismiss();
    } catch (cause) {
      if (request !== latestRequestRef.current) return;
      const error = cause instanceof Error ? cause : new Error(String(cause));
      setSnapshot((current) => ({ ...current, error, isLoading: false }));
      // The page may have asked for another world by the time the player presses the button.
      reportGlobalRequestError(error, { endpoint: WORLDS_ENDPOINT, retry: () => loadWorld(latestWorldIdRef.current!) });
    }
  }, []);

  React.useEffect(() => {
    // The names of a world come in one language. This also replaces an answer that is still on its way.
    const reload = () => {
      if (!latestWorldIdRef.current) return;
      setSnapshot((current) => ({ ...current, currentWorld: null }));
      void loadWorld(latestWorldIdRef.current);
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
