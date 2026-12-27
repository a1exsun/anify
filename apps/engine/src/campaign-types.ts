// src/campaign-types.ts — Persistent story progress

import type { QuestReward, CompletionCondition } from '@anify/module-contract';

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

export function createDefaultStoryProgress(): SaveStoryProgress {
  return {
    activeCampaignId: null,
    completedCampaignIds: [],
    completedTaskIds: [],
    campaigns: {},
  };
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
  rewards: QuestReward[];
  completionConditions: CompletionCondition[];
  createdAt: string;
  completedAt?: string;
}

export interface SaveDynamicQuestState {
  /** Sparse enemy counts for each quest, accumulated only while active. */
  enemyDefeats?: Record<string, Record<string, number>>;
  quests: DynamicQuest[];
  activeQuestIds: string[];
  completedQuestIds: string[];
}
