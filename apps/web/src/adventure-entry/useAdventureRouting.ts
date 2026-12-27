import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

import { HOME_WORLD, useWorld } from '@/contexts/WorldContext';
import { useSave } from '@/hooks/useSave';

const PLAYER_PATHS = ['/me', '/memories', '/cg', '/explore'];

/** Keeps each page in the reality it belongs to while the save may be in another world. */
export function useAdventureRouting(): void {
  const { pathname } = useLocation();
  const { save } = useSave();
  const { currentWorld, loadWorld } = useWorld();
  // Home always shows its own world; player pages follow the save.
  const pageWorldId = pathname === '/' ? HOME_WORLD : PLAYER_PATHS.includes(pathname) ? save?.worldId : undefined;
  useEffect(() => {
    if (!save || !currentWorld || !pageWorldId) return;
    if (pageWorldId === HOME_WORLD ? currentWorld.isHome : currentWorld.world.id === pageWorldId) return;
    void loadWorld(pageWorldId);
  }, [currentWorld, loadWorld, pageWorldId, save]);
}
