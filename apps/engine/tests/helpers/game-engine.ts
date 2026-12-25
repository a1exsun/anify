import assert from 'node:assert/strict';
import { GameEngine } from '../../src/engine.ts';
import type { StateStorage } from '../../src/interfaces.ts';
import type { AdventureResolution, CoreSaveData } from '../../src/types.ts';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

export class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null { return this.value; }
  save(data: CoreSaveData): void { this.value = structuredClone(data); }
}

export function area(id: string, type: 'town' | 'adventure', connectedAreas: string[] = [], extra: Partial<WorldMetadata['areas'][number]> = {}) {
  return { id, name: id, type, mapX: 0, mapY: 0, icon: type, dangerLevel: 1, connectedAreas, unlocked: true, ...extra };
}

export const consumable = (id: string, extra: Partial<WorldMetadata['items'][number]> = {}): WorldMetadata['items'][number] =>
  ({ id, name: id, type: 'consumable', rarity: 'common', icon: id, description: id, stackable: true, maxStack: 99, price: 1, ...extra });

/** A town next to one adventure, `road`; a test passes only the content it is about. */
export function gameWorld(content: Partial<WorldMetadata> = {}): WorldMetadata {
  return {
    world: { id: 'test-world', name: 'Test World', description: 'A test world.', version: '1', type: 'sandbox', available: true },
    areas: [area('town', 'town', ['road']), area('road', 'adventure', ['town'])],
    characters: [], equipment: [], items: [], quests: [],
    ...content,
  };
}

/** Pass the storage of an earlier engine to continue its save. */
export async function createEngine(world = gameWorld(), { storage = new MemoryStateStorage(), language = 'en' as 'en' | 'zh' } = {}): Promise<GameEngine> {
  const engine = new GameEngine({ loadWorld: async () => structuredClone(world) }, storage);
  assert.equal((await engine.loadWorld(world.world.id, language)).success, true);
  return engine;
}

/** Commit a GM turn at the current revision of the save. */
export function resolveTurn(engine: GameEngine, resolution: Partial<AdventureResolution> = {}) {
  return engine.applyGmResolution({
    type: 'adventure', revision: engine.getSave()!.resumeCheckpoint.revision,
    narrative: 'The story moves on.', choices: ['A', 'B', 'C'], ...resolution,
  });
}

export function startBattle(engine: GameEngine, enemyId: string): void {
  const result = resolveTurn(engine, { choices: [], battle: { enemyId } });
  assert.equal(result.success, true, result.message);
}

export function withRandom<T>(value: number, callback: () => T): T {
  const original = Math.random;
  Math.random = () => value;
  try { return callback(); } finally { Math.random = original; }
}
