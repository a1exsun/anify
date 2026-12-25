import { useCallback, useMemo } from 'react';

import { useWorld } from '@/contexts/WorldContext';
import type { Area, Realm, Region } from '@/types/world-metadata';

export interface LocationInfo {
  id: string;
  name: string;
  type: Area['type'];
  x: number;
  y: number;
  icon: string;
  dangerLevel: number;
  levelRange?: string;
  unlocked: boolean;
  connectedAreas: string[];
  worldId?: string;
  mapX: number;
  mapY: number;
  realmId?: string;
  regionId?: string;
  backgroundUrl?: string | null;
}

export interface Location extends LocationInfo {}

export interface RealmInfo extends Realm {
  worldId?: string;
}

export interface RegionInfo extends Region {
  worldId?: string;
  locationCount: number;
}

export function useLocations() {
  const { currentWorld, currentWorldId } = useWorld();

  const realms = useMemo<RealmInfo[]>(() => (
    (currentWorld?.realms ?? []).map((realm) => ({
      ...realm,
      fogState: realm.fogState ?? (realm.accessible ? 'clear' : 'hidden'),
      worldId: currentWorldId ?? '',
    }))
  ), [currentWorld?.realms, currentWorldId]);

  const locations = useMemo<Location[]>(() => {
    const worldId = currentWorld?.world.id ?? currentWorldId ?? undefined;
    return (currentWorld?.areas ?? []).map((area) => ({
      id: area.id,
      name: area.name,
      type: area.type,
      x: area.mapX,
      y: area.mapY,
      mapX: area.mapX,
      mapY: area.mapY,
      icon: area.icon,
      dangerLevel: area.dangerLevel,
      levelRange: area.levelRange,
      unlocked: area.unlocked,
      connectedAreas: [...area.connectedAreas],
      worldId,
      realmId: area.realmId,
      regionId: area.regionId,
      backgroundUrl: area.backgroundUrl,
    }));
  }, [currentWorld?.areas, currentWorld?.world.id, currentWorldId]);

  const regions = useMemo<RegionInfo[]>(() => (
    (currentWorld?.regions ?? []).map((region) => ({
      ...region,
      worldId: currentWorldId ?? '',
      locationCount: locations.filter(
        (location) => location.regionId === region.id && location.type === 'adventure',
      ).length,
    }))
  ), [currentWorld?.regions, currentWorldId, locations]);

  const getLocation = useCallback(
    (locationId: string) => locations.find((location) => location.id === locationId),
    [locations],
  );
  const defaultAreaId = currentWorld?.defaultAreaId;
  const defaultLocation = useMemo(
    () => locations.find((location) => location.id === defaultAreaId) ?? null,
    [defaultAreaId, locations],
  );
  const getRegionsByRealm = useCallback(
    (realmId: string) => regions.filter((region) => region.realmId === realmId),
    [regions],
  );
  const getLocationsByRegion = useCallback(
    (regionId: string) => locations.filter((location) => location.regionId === regionId),
    [locations],
  );
  const getLocationsByType = useCallback(
    (type: Area['type']) => locations.filter((location) => location.type === type),
    [locations],
  );
  const unlockedLocations = useMemo(
    () => locations.filter((location) => location.unlocked),
    [locations],
  );

  return {
    locations,
    realms,
    regions,
    unlockedLocations,
    getLocation,
    getLocationsByType,
    getRegionsByRealm,
    getLocationsByRegion,
    defaultLocation,
    loading: !currentWorld,
  };
}
