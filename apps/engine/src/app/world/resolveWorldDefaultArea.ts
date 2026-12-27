import type { WorldMetadata } from '@anify/module-contract';

export function resolveWorldDefaultAreaId(world: Pick<WorldMetadata, 'world' | 'areas' | 'realms'>): string {
  const realms = world.realms ?? [];
  const resolveAreaId = (candidateId: string | null | undefined): string | undefined => {
    const normalizedId = candidateId?.trim();
    return normalizedId
      ? world.areas.find((area) => area.id === normalizedId)?.id
      : undefined;
  };

  const homeRealmDefaultAreaId = resolveAreaId(
    realms.find((realm) => realm.id === world.world.id)?.defaultAreaId,
  );
  if (homeRealmDefaultAreaId) {
    return homeRealmDefaultAreaId;
  }

  for (const realm of realms) {
    if (!realm.accessible || !realm.defaultAreaId) {
      continue;
    }

    const accessibleRealmDefaultAreaId = resolveAreaId(realm.defaultAreaId);
    if (accessibleRealmDefaultAreaId) {
      return accessibleRealmDefaultAreaId;
    }
  }

  const preferredTown = world.areas.find((area) => area.type === 'town');
  if (preferredTown) {
    return preferredTown.id;
  }

  const firstArea = world.areas[0];
  if (firstArea) {
    return firstArea.id;
  }

  throw new Error(`World "${world.world.id}" has no areas configured`);
}
