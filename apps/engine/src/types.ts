// src/types.ts — Extended save data and re-exports for core engine

import type {
  SaveData,
  SavePlayerStats,
  SaveInventoryEntry,
  SaveLanguage,
} from './types/save.ts';
import type { SaveStoryProgress, SaveDynamicQuestState } from './campaign-types.ts';
import { createDefaultStoryProgress } from './campaign-types.ts';
import type { NarrativeState } from './narrative-types.ts';
import type {
  CompletionCondition,
  WorldMetadata,
  QuestReward,
} from '@anify/module-contract';
import { grantItem, learnSkillsOfLevel } from './app/actions/grants.ts';
import { numericStandards } from './balance/numeric-standards.ts';

// Re-export for convenience
export type { SavePlayerStats, SaveInventoryEntry, SaveLanguage };

export interface QuestOfferPayload {
  id: string;
  name: string;
  description: string;
  category?: 'main' | 'side';
  giver?: string;
  location?: string;
  campaignId?: string;
  objectives?: Array<{ id: string; description: string } | string>;
  rewards?: QuestReward[];
  completionConditions: CompletionCondition[];
}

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

/**
 * Battle participant snapshot (for both player and enemies).
 */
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
 * Persistent battle state (survives across requests).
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
type AdventurePhase = 'opening' | 'active';

export interface AdventureSession {
  sessionId: string;
  areaId: string;
  returnTownAreaId: string;
  phase: AdventurePhase;
  /** How many steps of the prologue are done, or null in any other adventure. */
  prologueStep: number | null;
  partyCharacterIds: string[];
  gmThreadId: string | null;
  startedAt: string;
  turnCount: number;
  choices: string[];
}

export type EngineStateNode =
  | 'town'
  | 'adventure.ready'
  | 'adventure.await_choice'
  | 'battle.await_action';

interface ResumeCheckpoint {
  revision: number;
  stateNode: EngineStateNode;
}

interface GmRelationChange {
  characterId: string;
  favorability?: number;
  summary?: string;
  event?: string;
}

interface GmRewardGrant {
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

export interface AdventureResolution {
  type: 'adventure';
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
}

export interface PlayerCompanion {
  id: string;
  name: string;
  description: string;
}

/**
 * Extended SaveData with fields the core engine needs.
 */
export interface CoreSaveData extends SaveData {
  /** The published character whom the player took into this world, by its character ID and in the language of the save. */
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
  pendingQuestOffers: QuestOfferPayload[];
}

type StartupContractWorld = Pick<WorldMetadata, 'starterKit' | 'equipment' | 'items' | 'grimoire'>;

function applyStarterKitToFreshSave(save: CoreSaveData, world: StartupContractWorld): void {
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
  const defaults = numericStandards.playerDefaults;
  const save: CoreSaveData = {
    version: 5,
    worldId,
    language,
    player: {
      ...defaults,
    },
    quests: {
      completedQuests: [],
      activeQuests: [],
    },
    dynamicQuests: {
      quests: [],
      activeQuestIds: [],
      completedQuestIds: [],
    },
    storyProgress: createDefaultStoryProgress(),
    pendingQuestOffers: [],
    inventory: [],
    visitedAreas: [defaultAreaId],
    flags: {},
    narrative: {
      characterRelations: {},
      adventureProgress: {},
    },
    currentAreaId: defaultAreaId,
    pendingAdventureOriginAreaId: null,
    equippedItems: [],
    learnedSkills: [],
    resumeCheckpoint: {
      revision: 0,
      stateNode: 'town',
    },
    battleState: null,
    adventure: null,
  };

  if (world) {
    applyStarterKitToFreshSave(save, world);
    learnSkillsOfLevel(world, save);
  }

  return save;
}
