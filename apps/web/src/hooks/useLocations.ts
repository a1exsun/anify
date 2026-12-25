import { useMemo } from 'react';

import { useWorld } from '@/contexts/WorldContext';
import type { Area, Realm } from '@/types/world-metadata';

interface LocationInfo {
  id: string;
  name: string;
  type: Area['type'];
  unlocked: boolean;
  connectedAreas: string[];
  worldId?: string;
  mapX: number;
  mapY: number;
  regionId?: string;
}

export interface Location extends LocationInfo {}

export function useLocations() {
  const { currentWorld, currentWorldId } = useWorld();

  const realms = useMemo<Realm[]>(() => (
    (currentWorld?.realms ?? []).map((realm) => ({
      ...realm,
      fogState: realm.fogState ?? (realm.accessible ? 'clear' : 'hidden'),
    }))
  ), [currentWorld?.realms]);

  const locations = useMemo<Location[]>(() => {
    const worldId = currentWorld?.world.id ?? currentWorldId ?? undefined;
    return (currentWorld?.areas ?? []).map((area) => ({
      id: area.id,
      name: area.name,
      type: area.type,
      mapX: area.mapX,
      mapY: area.mapY,
      unlocked: area.unlocked,
      connectedAreas: [...area.connectedAreas],
      worldId,
      regionId: area.regionId,
    }));
  }, [currentWorld?.areas, currentWorld?.world.id, currentWorldId]);

  const regions = useMemo(() => currentWorld?.regions ?? [], [currentWorld?.regions]);

  return { locations, realms, regions };
}
