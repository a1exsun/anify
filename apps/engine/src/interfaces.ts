import type { SaveLanguage } from './types/save.ts';
// src/interfaces.ts — Core abstractions for the game engine

import type { WorldMetadata, WorldSummary } from './types/world-metadata.ts';
import type { CoreSaveData, BattleEvent } from './types.ts';
import type { CampaignMeta } from './campaign-types.ts';

/**
 * Data loading abstraction.
 * All environments fetch world data from the API (backed by KV).
 */
export interface DataProvider {
  loadWorld(worldId: string, language?: SaveLanguage): Promise<WorldMetadata>;
  listWorlds(): Promise<string[]>;
  /** Lightweight fetch: only reads world.json for summary data. */
  loadWorldMeta(worldId: string, language?: SaveLanguage): Promise<WorldSummary>;
  /** Optional heavy payload fetch for story campaign/task metadata. */
  loadCampaigns?(worldId: string, language?: SaveLanguage): Promise<CampaignMeta[]>;
}

/**
 * State persistence abstraction.
 * Implementations can persist to local files, browser state, or remote stores.
 */
export interface StateStorage {
  load(): CoreSaveData | null;
  save(data: CoreSaveData): void;
}

/**
 * Every engine operation returns this.
 * UI layers can render the message directly or adapt it into toasts and panels.
 */
export interface ActionResult {
  success: boolean;
  message: string;
  stateChanged: boolean;
  data?: {
    errorCode?: string | null;
    failureReason?: string | null;
    resolvedTargeting?: {
      target: string;
      targetIds: string[];
    } | null;
    appliedEffects?: unknown[];
    battleEvents?: BattleEvent[];
    [key: string]: unknown;
  };
}

/**
 * Context passed to every Screen's execute method.
 */
export interface GameContext {
  world: WorldMetadata;
  save: CoreSaveData;
  worldId: string;
  campaigns: CampaignMeta[];
}
