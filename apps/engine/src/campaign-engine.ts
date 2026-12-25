// src/campaign-engine.ts — Story campaign progression driven by save.storyProgress + GM flags

import type {
  CampaignMeta,
  CampaignTaskMeta,
  SaveStoryCampaignProgress,
  SaveStoryProgress,
} from './campaign-types.ts';

interface CampaignTickResult {
  completed: string[];
  activated: string[];
  completedTasks: string[];
}

interface ActiveCampaignTaskContext {
  campaign: CampaignMeta;
  task: CampaignTaskMeta;
}

function getCampaignOrder(campaign: CampaignMeta): number {
  return campaign.order ?? Number.MAX_SAFE_INTEGER;
}

function getSortedCampaigns(allCampaigns: CampaignMeta[]): CampaignMeta[] {
  return [...allCampaigns].sort((left, right) => getCampaignOrder(left) - getCampaignOrder(right));
}

function arraysEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function ensureCampaignProgress(
  progress: SaveStoryProgress,
  campaign: CampaignMeta,
): SaveStoryCampaignProgress {
  progress.campaigns[campaign.id] ??= {
    campaignId: campaign.id,
    completed: false,
    completedTaskIds: [],
    currentTaskId: null,
  };
  return progress.campaigns[campaign.id]!;
}

function isCampaignUnlocked(campaign: CampaignMeta, progress: SaveStoryProgress): boolean {
  const prerequisites = campaign.prerequisiteCampaignIds ?? [];
  return prerequisites.every((campaignId) => progress.completedCampaignIds.includes(campaignId));
}

function isTaskCompleted(
  task: CampaignTaskMeta,
  campaignProgress: SaveStoryCampaignProgress,
  flags: Record<string, boolean>,
): boolean {
  return campaignProgress.completedTaskIds.includes(task.id) || flags[task.completionFlagKey] === true;
}

function areTaskPrerequisitesMet(task: CampaignTaskMeta, campaignProgress: SaveStoryCampaignProgress): boolean {
  const prerequisites = task.prerequisiteTaskIds ?? [];
  return prerequisites.every((taskId) => campaignProgress.completedTaskIds.includes(taskId));
}

function resolveCurrentTask(
  campaign: CampaignMeta,
  campaignProgress: SaveStoryCampaignProgress,
): CampaignTaskMeta | null {
  for (const task of campaign.tasks) {
    if (campaignProgress.completedTaskIds.includes(task.id)) continue;
    if (!areTaskPrerequisitesMet(task, campaignProgress)) continue;
    return task;
  }

  return null;
}

function selectActiveCampaign(
  campaigns: CampaignMeta[],
  progress: SaveStoryProgress,
): string | null {
  const currentActive = progress.activeCampaignId
    ? campaigns.find((campaign) => campaign.id === progress.activeCampaignId) ?? null
    : null;
  if (currentActive) {
    const currentProgress = progress.campaigns[currentActive.id];
    if (currentProgress && !currentProgress.completed && currentProgress.currentTaskId && isCampaignUnlocked(currentActive, progress)) {
      return currentActive.id;
    }
  }

  for (const campaign of campaigns) {
    if (!isCampaignUnlocked(campaign, progress)) continue;
    const campaignProgress = progress.campaigns[campaign.id];
    if (!campaignProgress || campaignProgress.completed) continue;
    if (!campaignProgress.currentTaskId) continue;
    return campaign.id;
  }

  return null;
}

export function getCampaignTaskByFlag(
  campaigns: CampaignMeta[],
  flagKey: string,
): ActiveCampaignTaskContext | null {
  for (const campaign of campaigns) {
    const task = campaign.tasks.find((candidate) => candidate.completionFlagKey === flagKey);
    if (task) {
      return { campaign, task };
    }
  }
  return null;
}

export function tickCampaigns(
  allCampaigns: CampaignMeta[],
  progress: SaveStoryProgress,
  flags: Record<string, boolean>,
): CampaignTickResult {
  const campaigns = getSortedCampaigns(allCampaigns);
  const previouslyCompletedCampaigns = new Set(progress.completedCampaignIds);
  const previouslyCompletedTasks = new Set(progress.completedTaskIds);
  const previousActiveCampaignId = progress.activeCampaignId;
  const now = new Date().toISOString();
  const resolvedCompletedCampaignIds: string[] = [];

  for (const campaign of campaigns) {
    const campaignProgress = ensureCampaignProgress(progress, campaign);
    const completedTaskIds: string[] = [];

    for (const task of campaign.tasks) {
      if (isTaskCompleted(task, campaignProgress, flags)) {
        completedTaskIds.push(task.id);
      }
    }

    let advanced = false;
    if (!arraysEqual(campaignProgress.completedTaskIds, completedTaskIds)) {
      campaignProgress.completedTaskIds = completedTaskIds;
      advanced = true;
    }

    const currentTask = (campaign.prerequisiteCampaignIds ?? []).every((campaignId) => resolvedCompletedCampaignIds.includes(campaignId))
      ? resolveCurrentTask(campaign, campaignProgress)
      : null;
    if (campaignProgress.currentTaskId !== (currentTask?.id ?? null)) {
      campaignProgress.currentTaskId = currentTask?.id ?? null;
      advanced = true;
    }

    const isCompleted = campaign.tasks.length > 0 && completedTaskIds.length === campaign.tasks.length;
    if (campaignProgress.completed !== isCompleted) {
      campaignProgress.completed = isCompleted;
      advanced = true;
    }
    if (isCompleted) {
      campaignProgress.completedAt ??= new Date().toISOString();
      resolvedCompletedCampaignIds.push(campaign.id);
    } else {
      delete campaignProgress.completedAt;
    }
    if (advanced) {
      campaignProgress.lastAdvancedAt = now;
    }
  }

  const completedCampaignIds = campaigns
    .filter((campaign) => progress.campaigns[campaign.id]?.completed)
    .map((campaign) => campaign.id);
  progress.completedCampaignIds = completedCampaignIds;

  const completedTaskIds = campaigns.flatMap((campaign) =>
    campaign.tasks
      .filter((task) => progress.campaigns[campaign.id]?.completedTaskIds.includes(task.id))
      .map((task) => task.id),
  );
  progress.completedTaskIds = completedTaskIds;

  progress.activeCampaignId = selectActiveCampaign(campaigns, progress);

  const completed = completedCampaignIds.filter((campaignId) => !previouslyCompletedCampaigns.has(campaignId));
  const completedTasks = completedTaskIds.filter((taskId) => !previouslyCompletedTasks.has(taskId));
  const activated = progress.activeCampaignId && progress.activeCampaignId !== previousActiveCampaignId
    ? [progress.activeCampaignId]
    : [];

  return { completed, activated, completedTasks };
}

export function getActiveCampaignTask(
  campaigns: CampaignMeta[],
  progress: SaveStoryProgress,
): ActiveCampaignTaskContext | null {
  if (!progress.activeCampaignId) return null;

  const campaign = campaigns.find((candidate) => candidate.id === progress.activeCampaignId);
  if (!campaign) return null;

  const currentTaskId = progress.campaigns[campaign.id]?.currentTaskId;
  if (!currentTaskId) return null;

  const task = campaign.tasks.find((candidate) => candidate.id === currentTaskId);
  return task ? { campaign, task } : null;
}

export function getAreaStoryTaskContext(
  campaigns: CampaignMeta[],
  progress: SaveStoryProgress,
  areaId: string,
): ActiveCampaignTaskContext | null {
  const active = getActiveCampaignTask(campaigns, progress);
  if (!active) return null;
  return active.task.locationAreaId === areaId ? active : null;
}

export function getActiveCampaignName(
  allCampaigns: CampaignMeta[],
  progress: SaveStoryProgress,
): string | undefined {
  return getActiveCampaignTask(allCampaigns, progress)?.campaign.title;
}
