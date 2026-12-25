import type { AdventureCompanion } from '../types/engine.ts';
import type { WorldSummary } from '../types/world-metadata.ts';

export interface CompanionsState {
  companions: AdventureCompanion[];
  active: { worldId: string; companionId: string } | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCompanion(value: unknown): value is AdventureCompanion {
  return isRecord(value) && typeof value.id === 'string' && !!value.id
    && typeof value.name === 'string' && typeof value.description === 'string';
}

export function parseWorlds(value: unknown): WorldSummary[] {
  if (!Array.isArray(value) || value.some((world) => (
    !isRecord(world) || typeof world.id !== 'string' || !world.id
    || typeof world.name !== 'string' || typeof world.description !== 'string'
  ))) throw new Error('Engine returned an invalid world list.');
  return (value as WorldSummary[]).filter((world) => world.available);
}

export function parseCompanions(value: unknown): CompanionsState {
  if (!isRecord(value) || !Array.isArray(value.companions) || !value.companions.every(isCompanion)) {
    throw new Error('Engine returned an invalid companion list.');
  }
  const { active } = value;
  if (active !== null && (
    !isRecord(active) || typeof active.worldId !== 'string' || typeof active.companionId !== 'string'
  )) throw new Error('Engine returned an invalid active adventure.');
  return {
    companions: value.companions,
    active: active ? { worldId: active.worldId as string, companionId: active.companionId as string } : null,
  };
}

export function parseCompanion(value: unknown): AdventureCompanion {
  if (!isRecord(value) || !isCompanion(value.companion)) {
    throw new Error('Engine returned an invalid companion.');
  }
  return value.companion;
}
