import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

import { useWorld } from '@/contexts/WorldContext';
import { useSave } from '@/hooks/useSave';

const HOME_WORLD_ID = 'anthromyth';
const PLAYER_PATHS = ['/me', '/memories', '/cg', '/explore'];

/** Keeps each page in the reality it belongs to while the save may be in another world. */
export function useAdventureRouting(): void {
  const { pathname } = useLocation();
  const { save } = useSave();
  const { currentWorldId, loadWorld } = useWorld();
  // Home always shows its own world; player pages follow the save.
  const pageWorldId = pathname === '/' ? HOME_WORLD_ID : PLAYER_PATHS.includes(pathname) ? save?.worldId : undefined;
  useEffect(() => {
    if (!save || !currentWorldId || !pageWorldId || currentWorldId === pageWorldId) return;
    void loadWorld(pageWorldId).catch((error) => {
      console.error('[useAdventureRouting] Failed to load the page world:', error);
    });
  }, [currentWorldId, loadWorld, pageWorldId, save]);
}
