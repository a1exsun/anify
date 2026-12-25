// src/types/save.ts

import type { SaveStoryProgress, SaveDynamicQuestState } from '../campaign-types.ts';

export type SaveItemKind = 'equipment' | 'consumable' | 'material' | 'quest' | 'other';
export type SaveEquipmentSlot = 'weapon' | 'helm' | 'armor' | 'gloves' | 'boots' | 'accessory';
export type SaveItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface SaveItemStat {
  name: string;
  value: number;
}

export interface SaveInventoryEntry {
  itemId: string;
  quantity: number;
  name: string;
  description: string;
  kind: SaveItemKind;
  slot?: SaveEquipmentSlot;
  icon?: string;
  rarity?: SaveItemRarity;
  stats?: SaveItemStat[];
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
  completedQuests: string[];     // quest IDs
  activeQuests: string[];        // quest IDs
  trackedQuestId: string | null;
}

export type SaveLanguage = 'en' | 'zh';

export interface SaveData {
  version: 5;
  userId: string;
  worldId: string;
  lastSaved: string;             // ISO timestamp
  player: SavePlayerStats;
  quests: SaveQuestState;
  inventory: SaveInventoryEntry[];
  pendingInventory?: SaveInventoryEntry[];
  visitedAreas: string[];
  flags: Record<string, boolean>;  // generic story flags
  learnedSkills?: string[];
  dynamicQuests?: SaveDynamicQuestState;
  storyProgress?: SaveStoryProgress;
  memories?: {
    unlocked: string[];
    new: string[];
  };
  statusEffects?: string[];
}
