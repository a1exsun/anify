// src/campaign-types.ts — Story campaign metadata and persistent story progress

import type { WorldMetaQuestReward, CompletionCondition } from './types/world-metadata.ts';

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

export interface CampaignMeta {
  id: string;
  title: string;
  summary: string;
  worldview: string;
  presetStory: string;
  presetCharacters: CampaignCharacterMeta[];
  prerequisiteCampaignIds?: string[];
  order?: number;
  tasks: CampaignTaskMeta[];
}

export interface CampaignsFile {
  campaigns: CampaignMeta[];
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
  rewards: WorldMetaQuestReward[];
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
  trackedQuestId: string | null;
}
