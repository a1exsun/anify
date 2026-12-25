// src/types.ts — Extended save data and re-exports for core engine

import type {
  SaveData,
  SavePlayerStats,
  SaveInventoryEntry,
  SaveQuestState,
  SaveLanguage,
} from './types/save.ts';
import type { SaveStoryProgress, SaveDynamicQuestState } from './campaign-types.ts';
import { createDefaultStoryProgress } from './campaign-types.ts';
import type { NarrativeState } from './narrative-types.ts';
import type {
  CompletionCondition,
  WorldMetadata,
  WorldMetaQuestReward,
} from './types/world-metadata.ts';
import { grantItem } from './app/actions/grants.ts';
import { numericStandards } from './balance/numeric-standards.ts';

// Re-export for convenience
export type { SaveData, SavePlayerStats, SaveInventoryEntry, SaveQuestState, SaveLanguage };
export type { SaveStoryProgress, SaveDynamicQuestState };

export interface QuestOfferPayload {
  id: string;
  name: string;
  description: string;
  category?: 'main' | 'side';
  giver?: string;
  location?: string;
  campaignId?: string;
  objectives?: Array<{ id: string; description: string } | string>;
  rewards?: WorldMetaQuestReward[];
  completionConditions: CompletionCondition[];
}

/**
 * Battle participant snapshot (for both player and enemies).
 */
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

export interface BattleTurnResult {
  logs: string[];
  events: BattleEvent[];
}

export interface BattleCombatant {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  isPlayer: boolean;
  critRate: number;       // 0~1 critical hit chance
  evaRate: number;        // 0~1 evasion chance
  res: number;            // 0~1 magic resistance
  abilities: string[];    // available ability IDs
  level: number;          // for level suppression calculation
}

/**
 * Persistent battle state (survives across CLI invocations).
 */
export interface BattleState {
  playerCombatant: BattleCombatant;
  enemies: BattleCombatant[];
  turn: number;
  log: string[];
  areaId: string;
  skillCooldowns: Record<string, number>;  // skillId → remaining cooldown turns
}

/**
 * Active adventure session state.
 */
export type AdventurePhase = 'opening' | 'active';

export interface AdventureSession {
  sessionId: string;
  areaId: string;
  returnTownAreaId: string;
  phase: AdventurePhase;
  /** Campaign 0 runs its fixed story and requires an Anify feature on every GM-committed turn. */
  campaignZero: boolean;
  /** Campaign 0 showcase steps the GM has committed so far, in CAMPAIGN_ZERO_SHOWCASE order. */
  showcase: number;
  partyCharacterIds: string[];
  gmThreadId: string | null;
  startedAt: string;
  turnCount: number;
  choices: string[];
}

export type EngineStateNode =
  | 'idle'
  | 'town'
  | 'adventure.ready'
  | 'adventure.await_choice'
  | 'adventure.resolving'
  | 'battle.await_action'
  | 'battle.resolving'
  | 'error_recovery';

export interface ResumeCheckpoint {
  revision: number;
  stateNode: EngineStateNode;
  areaId: string | null;
  updatedAt: string;
  lastCommandId?: string | null;
}

export interface GmRelationChange {
  characterId: string;
  favorability?: number;
  summary?: string;
  event?: string;
}

export interface GmRewardGrant {
  itemId: string;
  quantity: number;
  name?: string;
  description?: string;
  icon?: string;
}

export interface AdventureRuleDelta {
  player: {
    hp?: number;
    mp?: number;
    exp?: number;
    gold?: number;
  };
  inventory: Array<{ itemId: string; quantity: number }>;
  flags: string[];
}

/** A Campaign 0 showcase step: a fixed door illustration, then the video and album memories. */
export type CampaignZeroShowcaseStep = 'illustration' | 'video' | 'image';

export interface AdventureResolution {
  type: 'adventure';
  revision: number;
  narrative: string;
  choices: string[];
  ruleDelta?: AdventureRuleDelta;
  flags?: string[];
  items?: GmRewardGrant[];
  questOffers?: QuestOfferPayload[];
  relationChanges?: GmRelationChange[];
  battle?: { enemyId: string } | null;
  adventureEnd?: {
    reason: 'completed' | 'death';
    destinationAreaId?: string;
    flagsSet?: string[];
  } | null;
  gold?: number;
  /** Campaign 0 only: the showcase step this turn completes. */
  showcase?: CampaignZeroShowcaseStep;
}

export interface BattleResolution {
  type: 'battle';
  revision: number;
  narrative: string;
  playerHpAfter: number;
  enemyHpAfter: Array<{ enemyId: string; hp: number }>;
  rewards?: GmRewardGrant[];
  statusEffects?: string[];
  battleEnd?: {
    outcome: 'victory' | 'defeat' | 'fled';
  } | null;
}

export type GmResolution = AdventureResolution | BattleResolution;

export interface PlayerCompanion {
  id: string;
  name: string;
  description: string;
}

/**
 * Extended SaveData with fields the core engine needs.
 */
export interface CoreSaveData extends SaveData {
  /** The player's own companion in a companion adventure; world metadata never contains it. */
  companion?: PlayerCompanion;
  narrative: NarrativeState;
  language: SaveLanguage;
  currentAreaId: string;
  pendingAdventureOriginAreaId: string | null;
  /** GM thread the client must use for the next unbound run, so a late first call is traceable to this save. */
  pendingGmThreadId?: string;
  equippedItems: string[];
  learnedSkills: string[];
  resumeCheckpoint: ResumeCheckpoint;
  battleState: BattleState | null;
  adventure: AdventureSession | null;
  dynamicQuests: SaveDynamicQuestState;
  storyProgress: SaveStoryProgress;
  pendingQuestOffers?: QuestOfferPayload[];
  statusEffects?: string[];
}

type StartupContractWorld = Pick<WorldMetadata, 'starterKit' | 'equipment' | 'items'>;

export function applyStarterKitToFreshSave(save: CoreSaveData, world: StartupContractWorld): void {
  if (!world.starterKit?.enabled) return;
  for (const grant of world.starterKit.grants) {
    grantItem(world, save, grant.itemId, grant.quantity);
  }
}

/**
 * Create a fresh save for a new game.
 */
export function createDefaultSave(
  worldId: string,
  defaultAreaId: string,
  language: 'en' | 'zh',
  world?: StartupContractWorld,
): CoreSaveData {
  const now = new Date().toISOString();
  const defaults = numericStandards.playerDefaults;
  const save: CoreSaveData = {
    version: 5,
    userId: 'player',
    worldId,
    lastSaved: now,
    language,
    player: {
      ...defaults,
    },
    quests: {
      completedQuests: [],
      activeQuests: [],
      trackedQuestId: null,
    },
    dynamicQuests: {
      quests: [],
      activeQuestIds: [],
      completedQuestIds: [],
      trackedQuestId: null,
    },
    storyProgress: createDefaultStoryProgress(),
    pendingQuestOffers: [],
    statusEffects: [],
    inventory: [],
    visitedAreas: [defaultAreaId],
    flags: {},
    narrative: {
      version: 2,
      userId: 'player',
      worldId,
      lastUpdated: now,
      characterRelations: {},
      adventureProgress: {},
      gmMemory: [],
      narrativeFlags: {},
      transcript: [],
      areaSummaries: {},
      characterSummaries: {},
    },
    currentAreaId: defaultAreaId,
    pendingAdventureOriginAreaId: null,
    equippedItems: [],
    learnedSkills: [],
    resumeCheckpoint: {
      revision: 0,
      stateNode: 'town',
      areaId: defaultAreaId,
      updatedAt: now,
      lastCommandId: 'bootstrap',
    },
    battleState: null,
    adventure: null,
  };

  if (world) {
    applyStarterKitToFreshSave(save, world);
  }

  return save;
}
