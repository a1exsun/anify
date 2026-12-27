import { resolveWorldDefaultAreaId } from '../src/app/world/resolveWorldDefaultArea.ts';
import type { Prologue, WorldMetadata } from '@anify/module-contract';

export type WorldProjection = Omit<WorldMetadata, 'world' | 'campaigns'> & {
  /** Only the pictures of the prologue. Its guide and steps would tell the player the whole story. */
  world: Omit<WorldMetadata['world'], 'prologue'> & { prologue?: { pictures: NonNullable<Prologue['pictures']> } };
  defaultAreaId: string;
  characterAffection: Record<string, { level: number; progress: number }>;
};

export function projectWorld(world: WorldMetadata): WorldProjection {
  const { campaigns: _campaigns, ...open } = world;
  const { prologue, ...shown } = world.world;
  return {
    ...open,
    world: { ...shown, ...(prologue ? { prologue: { pictures: prologue.pictures ?? [] } } : {}) },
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
