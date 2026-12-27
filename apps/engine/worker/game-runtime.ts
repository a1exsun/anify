import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import { GameEngine } from '../src/engine.ts';
import type { ActionResult, DataProvider, StateStorage } from '../src/interfaces.ts';
import type { CoreSaveData, AdventureResolution, PlayerCompanion, SaveLanguage } from '../src/types.ts';

import {
  createCanonicalSaveRecord,
  type CanonicalPlayerProfile,
  type CanonicalSaveRecord,
} from './canonical-save.ts';
import { StateConflict } from './operation-store.ts';
import { stampTurnEntry, openingTurnEntry } from './turn-entry.ts';
import type { WorldMetadata } from '@anify/module-contract';

class MemoryStateStorage implements StateStorage {
  private current: CoreSaveData | null;

  constructor(current: CoreSaveData | null) {
    this.current = current;
  }

  load(): CoreSaveData | null {
    return this.current;
  }

  save(data: CoreSaveData): void {
    this.current = data;
  }
}

/** Refuse to play a companion adventure whose saved location a republished world no longer contains. */
export function assertFitsWorld(game: CoreSaveData, world: WorldMetadata): void {
  const typeOf = (areaId: string) => world.areas.find((area) => area.id === areaId)?.type;
  const origin = game.adventure?.returnTownAreaId ?? game.pendingAdventureOriginAreaId;
  const fits = origin
    ? typeOf(game.currentAreaId) === 'adventure' && typeOf(origin) === 'town'
    : typeOf(game.currentAreaId) === 'town';
  if (!fits) {
    throw new StateConflict('world_revision_conflict', 'The republished world no longer contains this save\'s location. The save is unchanged and the player can leave the adventure.');
  }
}

async function hydrateEngine(
  provider: DataProvider,
  game: CoreSaveData | null,
  worldId: string,
  language: SaveLanguage,
  companion?: PlayerCompanion,
): Promise<{ engine: GameEngine; storage: MemoryStateStorage }> {
  const storage = new MemoryStateStorage(game);
  const engine = new GameEngine(provider, storage);
  await engine.loadWorld(worldId, language, companion, !companion);
  if (game?.companion) assertFitsWorld(game, engine.getWorld()!);
  return { engine, storage };
}

function loadedGame(storage: MemoryStateStorage): CoreSaveData {
  const game = storage.load();
  if (!game) throw new Error('Engine did not produce canonical game state.');
  return game;
}

// Engine commits the written opening of the prologue itself; log it like a GM-committed opening.
function recordPrologueOpening(record: CanonicalSaveRecord): void {
  const adventure = record.game.adventure;
  if (!adventure || adventure.prologueStep === null) return;
  const narrative = record.game.narrative.adventureProgress[adventure.areaId]!.lastNarrative;
  record.turn_log = [
    ...record.turn_log,
    stampTurnEntry(openingTurnEntry(record, narrative, adventure.choices)),
  ].slice(-200);
}

export async function initializeCanonicalGame(input: {
  provider: DataProvider;
  uid: string;
  worldId: string;
  language: SaveLanguage;
  profile: Omit<CanonicalPlayerProfile, 'isInitialized'>;
  companion?: PlayerCompanion;
}): Promise<CanonicalSaveRecord> {
  const { storage } = await hydrateEngine(
    input.provider,
    null,
    input.worldId,
    input.language,
    input.companion,
  );
  const record = createCanonicalSaveRecord({
    uid: input.uid,
    profile: input.profile,
    game: loadedGame(storage),
  });
  recordPrologueOpening(record);
  return record;
}

export async function dispatchCanonicalGameAction(input: {
  worldData: KVNamespace;
  record: CanonicalSaveRecord;
  command: string;
}): Promise<ActionResult> {
  const language = input.record.game.language;
  const { engine, storage } = await hydrateEngine(
    new KvDataProvider(input.worldData),
    input.record.game,
    input.record.game.worldId,
    language,
  );
  const result = engine.dispatch(input.command);
  input.record.game = loadedGame(storage);
  input.record.updated_at = new Date().toISOString();
  return result;
}

export async function startCanonicalAdventure(input: {
  provider: DataProvider;
  record: CanonicalSaveRecord;
  areaId: string;
  gmThreadId: string | null;
}): Promise<ActionResult> {
  const { engine, storage } = await hydrateEngine(
    input.provider,
    input.record.game,
    input.record.game.worldId,
    input.record.game.language,
  );
  const result = engine.startAdventure(input.areaId, input.gmThreadId);
  if (!result.success) return result;

  input.record.game = loadedGame(storage);
  recordPrologueOpening(input.record);
  input.record.updated_at = new Date().toISOString();
  return result;
}

export async function applyCanonicalGmResolution(input: {
  worldData: KVNamespace;
  record: CanonicalSaveRecord;
  resolution: AdventureResolution;
}): Promise<ActionResult> {
  const { engine, storage } = await hydrateEngine(
    new KvDataProvider(input.worldData),
    input.record.game,
    input.record.game.worldId,
    input.record.game.language,
  );
  const resolutionResult = engine.applyGmResolution(input.resolution);
  if (!resolutionResult.success) return resolutionResult;

  input.record.game = loadedGame(storage);
  input.record.updated_at = new Date().toISOString();
  return resolutionResult;
}
