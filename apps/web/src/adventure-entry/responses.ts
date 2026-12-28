import type { WorldSummary } from '@anify/module-contract';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseWorlds(value: unknown): WorldSummary[] {
  if (!Array.isArray(value) || value.some((world) => (
    !isRecord(world) || typeof world.id !== 'string' || !world.id
    || typeof world.name !== 'string' || typeof world.description !== 'string'
  ))) throw new Error('Engine returned an invalid world list.');
  return (value as WorldSummary[]).filter((world) => world.available);
}
