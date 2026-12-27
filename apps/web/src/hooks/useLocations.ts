import { useMemo } from 'react';

import { useWorld } from '@/contexts/WorldContext';
import type { Area, Realm } from '@anify/module-contract';

interface LocationInfo {
  id: string;
  name: string;
  type: Area['type'];
  unlocked: boolean;
  connectedAreas: string[];
  mapX: number;
  mapY: number;
  regionId?: string | null;
}

export interface Location extends LocationInfo {}

export function useLocations() {
  const { currentWorld } = useWorld();

  const realms = useMemo<Realm[]>(() => (
    (currentWorld?.realms ?? []).map((realm) => ({
      ...realm,
      fogState: realm.fogState ?? (realm.accessible ? 'clear' : 'hidden'),
    }))
  ), [currentWorld?.realms]);

  const locations = useMemo<Location[]>(() => (
    (currentWorld?.areas ?? []).map((area) => ({
      id: area.id,
      name: area.name,
      type: area.type,
      mapX: area.mapX,
      mapY: area.mapY,
      unlocked: area.unlocked,
      connectedAreas: [...area.connectedAreas],
      regionId: area.regionId,
    }))
  ), [currentWorld?.areas]);

  const regions = useMemo(() => currentWorld?.regions ?? [], [currentWorld?.regions]);

  return { locations, realms, regions };
}
