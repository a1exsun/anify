import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import { GameEngine } from '../src/engine.ts';
import { listScreens } from '../src/screens/index.ts';
import type { ActionResult, DataProvider, StateStorage } from '../src/interfaces.ts';
import type { CoreSaveData, AdventureResolution, PlayerCompanion, SaveLanguage } from '../src/types.ts';

import {
  createCanonicalSaveRecord,
  type CanonicalPlayerProfile,
  type CanonicalSaveRecord,
} from './canonical-save.ts';
import { StateConflict } from './operation-store.ts';
import { normalizeAndValidateTurnEntry, openingTurnEntry } from './turn-entry.ts';
import type { WorldMetadata } from '../src/types/world-metadata.ts';

/** The one world that holds every player's reality save. */
export const REALITY_WORLD_ID = 'anthromyth';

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

const PLAYER_COMMANDS = new Set(
  listScreens().flatMap((screen) => (
    screen.actions.map((action) => `${screen.name}.${action}`)
  )),
);

function isPlayerCommand(command: string): boolean {
  const commandName = command.trim().split(/\s+/, 1)[0] ?? '';
  return PLAYER_COMMANDS.has(commandName);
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
): Promise<{ engine: GameEngine; storage: MemoryStateStorage; loadResult: ActionResult }> {
  const storage = new MemoryStateStorage(game);
  const engine = new GameEngine(provider, storage);
  const loadResult = await engine.loadWorld(worldId, language, companion, worldId === REALITY_WORLD_ID && !companion);
  if (game?.companion) assertFitsWorld(game, engine.getWorld()!);
  return { engine, storage, loadResult };
}

function loadedGame(storage: MemoryStateStorage): CoreSaveData {
  const game = storage.load();
  if (!game) throw new Error('Engine did not produce canonical game state.');
  return game;
}

// Engine commits Campaign 0's pre-authored opening itself; log it like a GM-committed opening.
function recordCampaignZeroOpening(record: CanonicalSaveRecord): void {
  const adventure = record.game.adventure;
  if (!adventure?.campaignZero) return;
  const narrative = record.game.narrative.adventureProgress[adventure.areaId]!.lastNarrative;
  record.turn_log = [
    ...record.turn_log,
    normalizeAndValidateTurnEntry(openingTurnEntry(record, narrative, adventure.choices)),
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
  recordCampaignZeroOpening(record);
  return record;
}

export async function dispatchCanonicalGameAction(input: {
  worldData: KVNamespace;
  record: CanonicalSaveRecord;
  command: string;
}): Promise<ActionResult> {
  if (!isPlayerCommand(input.command)) {
    return {
      success: false,
      message: 'This command is not available to players.',
      stateChanged: false,
      data: { errorCode: 'E_PERMISSION_DENIED' },
    };
  }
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
  recordCampaignZeroOpening(input.record);
  input.record.updated_at = new Date().toISOString();
  return result;
}

/** Reload the save's own world; another world never replaces an existing save. */
export async function loadCanonicalWorld(input: {
  worldData: KVNamespace;
  record: CanonicalSaveRecord;
  language: SaveLanguage;
}): Promise<ActionResult> {
  const { storage, loadResult } = await hydrateEngine(
    new KvDataProvider(input.worldData),
    input.record.game,
    input.record.game.worldId,
    input.language,
  );
  input.record.game = loadedGame(storage);
  input.record.updated_at = new Date().toISOString();
  return loadResult;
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
