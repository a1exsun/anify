// Core engine types, kept apart from apps/engine so that Web does not depend on it.
// Refusals are the exception: Web has to word every one, so the compiler compares it with Engine's own list.

import type {
  SaveData,
  SaveStoryProgress,
  SaveDynamicQuestState,
  SaveInventoryEntry,
} from './save.ts';
import type { Refusal } from '../../../engine/src/refusal.ts';

export type { Refusal };
import type { QuestOfferPayload } from './game-protocol.ts';

// ============================================================================
// Extended Save Data (from types.ts)
// ============================================================================

/** Presentation facts emitted by Engine actions; text is never a machine protocol. */
export type BattleEvent = {
  actorId: string;
  targetId: string;
  actionId: string;
  text: string;
} & (
  | { type: 'damage'; amount: number; critical: boolean }
  | { type: 'heal'; amount: number; resource: 'hp' | 'mp' | 'sp' }
  | { type: 'evade' }
);

/** @internal Exported only for test fixtures. */
export interface BattleCombatant {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  isPlayer: boolean;
  critRate: number;
  evaRate: number;
  res: number;
  abilities: string[];
  level: number;
}

export interface BattleState {
  playerCombatant: BattleCombatant;
  enemies: BattleCombatant[];
  turn: number;
  log: string[];
  areaId: string;
  skillCooldowns: Record<string, number>;
}

type AdventurePhase = 'opening' | 'active';

export interface AdventureSession {
  sessionId: string;
  areaId: string;
  returnTownAreaId: string;
  phase: AdventurePhase;
  /**
   * The finished steps of the prologue, null in any other adventure. Engine starts a prologue at 0 with its opening
   * committed; Web binds the GM thread before play.
   */
  prologueStep: number | null;
  partyCharacterIds: string[];
  gmThreadId: string | null;
  startedAt: string;
  turnCount: number;
  choices: string[];
}

/** The published character the player took along, as it was on entering. */
export interface AdventureCompanion {
  /** The ID in the chat service, also in a world that has this person under an ID of its own. */
  id: string;
  name: string;
  description: string;
}

type EngineStateNode =
  | 'town'
  | 'adventure.ready'
  | 'adventure.await_choice'
  | 'battle.await_action';

/** @internal Exported only for test fixtures. */
export interface ResumeCheckpoint {
  revision: number;
  stateNode: EngineStateNode;
}

export interface CoreSaveData extends SaveData {
  language: 'en' | 'zh';
  currentAreaId: string;
  pendingAdventureOriginAreaId: string | null;
  equippedItems: string[];
  learnedSkills: string[];
  resumeCheckpoint: ResumeCheckpoint;
  inventory: SaveInventoryEntry[];
  battleState: BattleState | null;
  adventure: AdventureSession | null;
  companion?: AdventureCompanion;
  /** GM thread Engine reserved for the next unbound run of this save. */
  pendingGmThreadId?: string;
  dynamicQuests: SaveDynamicQuestState;
  inventorySlotLimit: number;
  characterStats: PlayerCharacterStats;
  questStatuses: Record<string, PlayerQuestStatus>;
  /** Memories the player may generate in the current adventure; a prologue unlocks them along its steps. */
  mediaUnlocked: Record<'image' | 'video', boolean>;
  storyProgress: SaveStoryProgress;
  pendingQuestOffers?: QuestOfferPayload[];
}

interface PlayerCharacterStats {
  nextLevelExperience: number;
  levelProgress: number;
  effectiveMaxHp: number;
  effectiveMaxMp: number;
  attack: number;
  defense: number;
  speed: number;
  criticalChance: number;
  evasionChance: number;
  resistance: number;
}

interface PlayerQuestStatus {
}

// ============================================================================
// Interfaces (from interfaces.ts)
// ============================================================================


interface ActionResultData extends Record<string, unknown> {
  battleEvents?: BattleEvent[];
}

export interface ActionResult {
  success: boolean;
  message: string;
  refusal?: Refusal;
  stateChanged: boolean;
  data?: ActionResultData;
}

// ============================================================================
// Account start
// ============================================================================

export type BootstrapErrorCategory =
  | 'email-not-verified'
  | 'offline'
  | 'service-unavailable'
  | 'timeout'
  | 'unauthorized'
  | 'unknown';

export type BootstrapRuntimeState =
  | { status: 'loading' }
  | { status: 'ready'; profileInitialized: boolean }
  | { status: 'degraded'; errorCategory: BootstrapErrorCategory };
