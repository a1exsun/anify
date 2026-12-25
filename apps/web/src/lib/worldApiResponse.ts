import type { WorldMetadata } from '../types/world-metadata.ts';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function expectWorldMetadataResponse(payload: unknown, endpoint: string): WorldMetadata {
  if (!isObject(payload)) {
    throw new Error(`${endpoint} did not return a world object`);
  }
  if (typeof payload.defaultAreaId !== 'string'
    || !Array.isArray(payload.areas)
    || !payload.areas.some((area: unknown) => isObject(area) && area.id === payload.defaultAreaId)) {
    throw new Error(`${endpoint} did not return a canonical default area`);
  }
  const affection = payload.characterAffection;
  if (!isObject(affection) || !Array.isArray(payload.characters)
    || payload.characters.some((character: unknown) => {
      if (!isObject(character) || typeof character.id !== 'string') return true;
      const status = affection[character.id];
      return !isObject(status) || !Number.isFinite(status.level) || !Number.isFinite(status.progress);
    })) {
    throw new Error(`${endpoint} did not return canonical character affection`);
  }
  return payload as unknown as WorldMetadata;
}
