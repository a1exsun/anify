import { resolveWorldDefaultAreaId } from '../src/app/world/resolveWorldDefaultArea.ts';
import type { WorldMetadata } from '../src/types/world-metadata.ts';

export type WorldProjection = WorldMetadata & {
  defaultAreaId: string;
  characterAffection: Record<string, { level: number; progress: number }>;
};

export function projectWorld(world: WorldMetadata): WorldProjection {
  return {
    ...world,
    defaultAreaId: resolveWorldDefaultAreaId(world),
    characterAffection: Object.fromEntries(world.characters.map((character) => [
      character.id,
      {
        level: Math.floor(character.baseFavorability / 10) + 1,
        progress: (character.baseFavorability % 10) * 10,
      },
    ])),
  };
}
