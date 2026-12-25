// Save data types — inlined from anify-engine

// ============================================================================
// Story Campaign & Dynamic Quest Types (from campaign-types.ts)
// ============================================================================

export interface CampaignCharacterMeta {
  id?: string;
  name: string;
  summary: string;
  role?: string;
}

export interface CampaignTaskMeta {
  id: string;
  title: string;
  objective: string;
  locationAreaId: string;
  completionFlagKey: string;
  prerequisiteTaskIds?: string[];
  gmGuidance?: string;
}

export interface SaveStoryCampaignProgress {
  campaignId: string;
  completed: boolean;
  completedTaskIds: string[];
  currentTaskId: string | null;
  lastAdvancedAt?: string;
  completedAt?: string;
}

export interface SaveStoryProgress {
  activeCampaignId: string | null;
  completedCampaignIds: string[];
  completedTaskIds: string[];
  campaigns: Record<string, SaveStoryCampaignProgress>;
}

export interface DynamicQuestObjective {
  id: string;
  description: string;
}

export interface DynamicQuest {
  id: string;
  name: string;
  description: string;
  category: 'main' | 'side';
  giver?: string;
  location?: string;
  campaignId?: string;
  objectives: DynamicQuestObjective[];
  rewards: import('./world-metadata.ts').WorldMetaQuestReward[];
  completionConditions: import('./world-metadata.ts').CompletionCondition[];
  createdAt: string;
  completedAt?: string;
}

export interface SaveDynamicQuestState {
  /** Sparse enemy counts for each quest, accumulated only while active. */
  enemyDefeats?: Record<string, Record<string, number>>;
  quests: DynamicQuest[];
  activeQuestIds: string[];
  completedQuestIds: string[];
  trackedQuestId: string | null;
}

// ============================================================================
// Core Save Types (from types/save.ts)
// ============================================================================

export interface SaveInventoryEntry {
  itemId: string;
  name: string;
  description: string;
  kind: SaveInventoryKind;
  quantity: number;
  slot?: SaveEquipmentSlot;
  icon?: string;
  rarity?: SaveItemRarity;
  stats?: SaveItemStat[];
}

export type SaveEquipmentSlot =
  | 'weapon'
  | 'helm'
  | 'armor'
  | 'gloves'
  | 'boots'
  | 'accessory';

export type SaveInventoryKind =
  | 'equipment'
  | 'consumable'
  | 'material'
  | 'quest'
  | 'other';

export type SaveItemRarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary';

export interface SaveItemStat {
  name: string;
  value: number;
}

export interface SavePlayerStats {
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  sp: number;
  maxSp: number;
  gold: number;
  gem: number;
}

export interface SaveQuestState {
  /** Sparse enemy counts for each quest, accumulated only while active. */
  enemyDefeats?: Record<string, Record<string, number>>;
  completedQuests: string[];
  activeQuests: string[];
  trackedQuestId: string | null;
}

export type SaveLanguage = 'en' | 'zh';

export interface SaveData {
  version: 1 | 2 | 3 | 4 | 5;
  userId: string;
  worldId: string;
  lastSaved: string;
  player: SavePlayerStats;
  quests: SaveQuestState;
  inventory: SaveInventoryEntry[];
  pendingInventory?: SaveInventoryEntry[];
  visitedAreas: string[];
  flags: Record<string, boolean>;
  learnedSkills?: string[];
  dynamicQuests?: SaveDynamicQuestState;
  storyProgress?: SaveStoryProgress;
  memories?: {
    unlocked: string[];
    new: string[];
  };
  statusEffects?: string[];
}
