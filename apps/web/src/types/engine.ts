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
import type { CompletionCondition } from './world-metadata.ts';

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

/** @internal Exported only for test fixtures. */
export interface AdventureSession {
  sessionId: string;
  areaId: string;
  returnTownAreaId: string;
  phase: AdventurePhase;
  /** Engine starts Campaign 0 with its opening committed; Web binds the GM thread before play. */
  campaignZero: boolean;
  /** Campaign 0 showcase steps the GM has committed. */
  showcase: number;
  partyCharacterIds: string[];
  gmThreadId: string | null;
  startedAt: string;
  turnCount: number;
  choices: string[];
}

/** A teammate the player created; it is private to their save and never part of public world metadata. */
export interface AdventureCompanion {
  id: string;
  name: string;
  description: string;
}

interface NarrativeTranscriptEntry {
  id: string;
  channel: 'adventure' | 'battle' | 'dialogue' | 'system';
  scopeType: 'area' | 'character' | 'global';
  scopeId: string;
  text: string;
  committedAt: string;
}

interface NarrativeScopeSummary {
  scopeId: string;
  summary: string;
  updatedAt: string;
}

/** @internal Exported only for test fixtures. */
export interface NarrativeState {
  version: 2;
  userId: string;
  worldId: string;
  lastUpdated: string;
  activeCampaignPhase?: string;
  characterRelations: Record<string, unknown>;
  adventureProgress: Record<string, unknown>;
  gmMemory: string[];
  narrativeFlags: Record<string, string>;
  transcript: NarrativeTranscriptEntry[];
  areaSummaries: Record<string, NarrativeScopeSummary>;
  characterSummaries: Record<string, NarrativeScopeSummary>;
}

type EngineStateNode =
  | 'idle'
  | 'town'
  | 'adventure.ready'
  | 'adventure.await_choice'
  | 'adventure.resolving'
  | 'battle.await_action'
  | 'battle.resolving'
  | 'error_recovery';

/** @internal Exported only for test fixtures. */
export interface ResumeCheckpoint {
  revision: number;
  stateNode: EngineStateNode;
  areaId: string | null;
  updatedAt: string;
  lastCommandId?: string | null;
}

export interface CoreSaveData extends SaveData {
  language?: 'en' | 'zh';
  narrative: NarrativeState;
  currentAreaId?: string;
  pendingAdventureOriginAreaId: string | null;
  equippedItems?: string[];
  learnedSkills: string[];
  resumeCheckpoint: ResumeCheckpoint;
  inventory: SaveInventoryEntry[];
  battleState: BattleState | null;
  adventure: AdventureSession | null;
  companion?: AdventureCompanion | null;
  /** GM thread Engine reserved for the next unbound run of this save. */
  pendingGmThreadId?: string;
  dynamicQuests: SaveDynamicQuestState;
  inventorySlotLimit: number;
  characterStats: PlayerCharacterStats;
  questStatuses: Record<string, PlayerQuestStatus>;
  /** Memories the player may generate in the current adventure; Campaign 0 unlocks them along its showcase. */
  mediaUnlocked: Record<'image' | 'video', boolean>;
  storyProgress: SaveStoryProgress;
  pendingQuestOffers?: QuestOfferPayload[];
  statusEffects?: string[];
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
  completable: boolean;
  conditions: Array<CompletionCondition & { met: boolean }>;
}

// ============================================================================
// Interfaces (from interfaces.ts)
// ============================================================================

type GameSessionState = 'fresh_start' | 'resumed' | 'cleared';

interface ActionResultData extends Record<string, unknown> {
  sessionState?: GameSessionState;
  battleEvents?: BattleEvent[];
  worldLoaded?: string | null;
}

export interface ActionResult {
  success: boolean;
  message: string;
  refusal?: Refusal;
  stateChanged: boolean;
  data?: ActionResultData;
}

// ============================================================================
// Bootstrap Auth (from runtime/bootstrapAuthAndPlayerState.ts)
// ============================================================================

export type BootstrapErrorCategory =
  | 'offline'
  | 'service-unavailable'
  | 'timeout'
  | 'unauthorized'
  | 'unknown';

export type BootstrapRuntimeState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'ready'; profileInitialized: boolean }
  | { status: 'degraded'; error: Error; errorCategory: BootstrapErrorCategory }
  | { status: 'error'; error: Error; errorCategory: BootstrapErrorCategory };
