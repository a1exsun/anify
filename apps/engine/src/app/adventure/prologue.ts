import type { Prologue, PrologueEffects, WorldMetadata } from '@anify/module-contract';
import type { AdventureResolution, AdventureSession, CoreSaveData } from '../../types.ts';

/** What the GM is told about the step that the current player turn plays. */
export interface PrologueStep {
  step: number;
  of: number;
  story: string;
  hint?: string;
  effects: PrologueEffects;
}

/** The prologue that the save is playing, or null in any other adventure. */
export function runningPrologue(world: WorldMetadata, adventure: AdventureSession | null): Prologue | null {
  return adventure?.prologueStep == null ? null : world.world.prologue ?? null;
}

export function currentPrologueStep({ steps }: Prologue, save: CoreSaveData): PrologueStep {
  // A world published again with fewer steps still reaches its end, which is always the last one.
  const index = Math.min(save.adventure!.prologueStep!, steps.length - 1);
  const { story, hint, effects: { quest, ...effects } = {} } = steps[index]!;
  // A replay does not offer a quest again, so the hint to accept it would lead nowhere.
  const known = quest && [...save.pendingQuestOffers, ...save.dynamicQuests.quests].some(({ id }) => id === quest.id);
  return {
    step: index + 1,
    of: steps.length,
    story,
    ...(hint && !known ? { hint } : {}),
    effects: { ...effects, ...(quest && !known ? { quest } : {}) },
  };
}

/** What a step grants or starts, in the form in which the GM commits it in any other adventure. */
export function prologueResolution({ items, gold, quest, battle, end }: PrologueEffects): Partial<AdventureResolution> {
  return { items, gold, questOffers: quest && [quest], battle, adventureEnd: end && { reason: 'completed' } };
}

/** The memory that the player may keep now. The last one that was unlocked wins. */
function unlockedMemory(world: WorldMetadata | undefined, adventure: AdventureSession, kind: 'image' | 'video'): string | undefined {
  return world?.world.prologue?.steps.slice(0, adventure.prologueStep ?? 0)
    .flatMap(({ effects }) => effects?.memory?.kind === kind ? effects.memory.asset : []).at(-1);
}

/** A prologue unlocks each memory with its step. Other adventures never lock them. */
export function adventureMediaUnlocked(world: WorldMetadata | undefined, adventure: AdventureSession, kind: 'image' | 'video'): boolean {
  return adventure.prologueStep === null || unlockedMemory(world, adventure, kind) !== undefined;
}

/** The fixed file that stands in for a render in a prologue. */
export function prologueAsset(prologue: Prologue, world: WorldMetadata, save: CoreSaveData, kind: 'image' | 'video', illustrated: boolean): string {
  if (illustrated) {
    const { picture } = currentPrologueStep(prologue, save).effects;
    if (!picture) throw new Error('This step of the prologue has no illustration. Commit the turn without one.');
    return picture;
  }
  const asset = unlockedMemory(world, save.adventure!, kind);
  if (!asset) throw new Error(`The prologue unlocks the ${kind === 'video' ? 'video' : 'album'} memory once the story guides the player to it.`);
  return asset;
}

/** The fixed file that a debug run shows in an ordinary adventure, so that no render is paid for. */
export function debugAsset({ world: { prologue, coverImage } }: WorldMetadata, kind: 'image' | 'video', illustrated: boolean): string {
  const effects = prologue?.steps.map((step) => step.effects) ?? [];
  const memory = effects.find((effect) => effect?.memory?.kind === kind)?.memory?.asset;
  if (kind === 'video') {
    if (!memory) throw new Error('This world has no prepared video for debug runs. Add a video memory to its prologue.');
    return memory;
  }
  const picture = effects.find((effect) => effect?.picture)?.picture ?? prologue?.pictures?.[0]?.image;
  const asset = (illustrated ? picture : memory ?? picture) ?? coverImage;
  if (!asset) throw new Error('This world has no prepared picture for debug runs. Give it a cover image.');
  return asset;
}
