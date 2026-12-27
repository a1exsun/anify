// src/contexts/WorldContext.tsx

import * as React from 'react';
import type { Character } from '@anify/module-contract';
import { isDraftWorld } from '@anify/module-contract/trial';
import { draftSearch } from '@/explore-ue/draft';
import i18n from '@/i18n';
import { loadWorldMetadata } from '@/lib/adapters/WebDataProvider';
import type { LoadedWorld } from '@/lib/worldApiResponse';
import { ApiRequestError } from '@/lib/api-error';
import { reportGlobalRequestError } from '@/lib/reportGlobalRequestError';
import { useGlobalRequestErrorStore } from '@/stores/globalRequestErrorStore';

const WORLDS_ENDPOINT = '/api/v1/worlds';
/** Engine answers this name with the world every player starts in. */
export const HOME_WORLD = 'home';

// ============================================================================
// Types
// ============================================================================

interface WorldContextState {
  // 当前加载的世界
  currentWorld: LoadedWorld | null;
  currentWorldId: string | null;
  /** Engine has no world for players to start in. */
  noWorld: boolean;

  // 加载状态
  isLoading: boolean;
  error: Error | null;
}

interface WorldContextActions {
  // 世界管理。失败时顶部提示带「重试」，不会抛出
  loadWorld: (worldId: string) => Promise<void>;

  // 便捷访问器
  getCharacter: (characterId: string) => Character | undefined;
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
  const latestRequestRef = React.useRef(0);
  const latestWorldIdRef = React.useRef<string | null>(null);
  const [snapshot, setSnapshot] = React.useState<WorldContextState>({
    currentWorld: null,
    currentWorldId: null,
    noWorld: false,
    isLoading: false,
    error: null,
  });

  const loadWorld = React.useCallback(async (worldId: string) => {
    const targetWorldId = worldId.trim();
    if (!targetWorldId) throw new Error('World ID is required');
    const request = ++latestRequestRef.current;
    latestWorldIdRef.current = targetWorldId;
    setSnapshot((current) => ({ ...current, isLoading: true, error: null }));
    try {
      const currentWorld = await loadWorldMetadata(targetWorldId);
      // A slower response for a world the player already left must not replace the current one.
      if (request !== latestRequestRef.current) return;
      setSnapshot((current) => ({
        ...current,
        currentWorld,
        currentWorldId: currentWorld.world.id,
        noWorld: false,
        isLoading: false,
      }));
      const { notice, dismiss } = useGlobalRequestErrorStore.getState();
      if (notice?.endpoint === WORLDS_ENDPOINT) dismiss();
    } catch (cause) {
      if (request !== latestRequestRef.current) return;
      if (targetWorldId === HOME_WORLD && cause instanceof ApiRequestError && cause.status === 404) {
        setSnapshot((current) => ({ ...current, noWorld: true, isLoading: false }));
        return;
      }
      const error = cause instanceof Error ? cause : new Error(String(cause));
      setSnapshot((current) => ({ ...current, error, isLoading: false }));
      // At the link of a draft the panel of the painting already says why its world is gone.
      if (isDraftWorld(targetWorldId) && cause instanceof ApiRequestError && cause.status === 404
        && draftSearch(Object.fromEntries(new URLSearchParams(window.location.search))).world) return;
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
      noWorld: snapshot.noWorld,
      isLoading: snapshot.isLoading,
      error: snapshot.error,

      // Actions
      loadWorld,
      getCharacter,
    }),
    [
      snapshot.currentWorld,
      snapshot.currentWorldId,
      snapshot.noWorld,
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
