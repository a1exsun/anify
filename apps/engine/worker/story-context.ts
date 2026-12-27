import { getActiveCampaignTask, isCampaignUnlocked, tickCampaigns } from '../src/campaign-engine.ts';
import { createDefaultStoryProgress } from '../src/campaign-types.ts';
import { questSteps } from '../src/engine.ts';
import { suitableEnemies } from '../src/state-machine.ts';
import type { CoreSaveData } from '../src/types.ts';
import type { Area, Campaign, Enemy, WorldMetadata } from '@anify/module-contract';

const LOCAL_ENEMIES = 8;
/** An area with fewer enemies of its own also gets those of the world that are closest to the level of the player. */
const MIN_ENEMIES = 2;
const CAMPAIGNS = 5;
const QUESTS_NOTE = 'Active quests complete by themselves once nothing is missing. When the fiction achieves an entry of missing that has a completionFlagKey, such as a real conversation with that character for talked:<character ID>, commit that exact flag in resolution.flags, or in flagsSet when the adventure ends in that turn, and never earlier. Engine sees every other entry itself. Read this context again when save.game.quests.activeQuests changes.';

export const MAX_CHARACTER_TEXT = 400;
export const CHARACTERS_NOTE = 'The personality, description, backstory and greeting of a character are for you alone, so that you can play them. Let the player discover them in play; never quote the backstory, and never reveal what it says before the story gets there. The greeting shows how the character speaks, and they may say it when they first meet the player.';

/** How far the player is in each campaign, and the tasks that are open to them now. */
function openTasks(world: WorldMetadata, game: CoreSaveData | null) {
  // A copy, because the world may have been published again since the last commit of this save.
  const progress = structuredClone(game?.storyProgress ?? createDefaultStoryProgress());
  const campaigns = world.campaigns ?? [];
  tickCampaigns(campaigns, progress, game?.flags ?? {});
  const open = campaigns.flatMap((campaign) => {
    const task = campaign.tasks.find(({ id }) => id === progress.campaigns[campaign.id]!.currentTaskId);
    return task ? [{ campaign, task }] : [];
  });
  return { campaigns, progress, open };
}

/** What the GM needs where the player is now: whom they can meet, their own skills and how the story goes on. */
export function storyContext(world: WorldMetadata, area: Area | null, game: CoreSaveData | null) {
  const skills = (ids: string[]) => ids.map((id) => ({ id, name: world.grimoire?.find((ability) => ability.id === id)?.name ?? id }));
  const { campaigns, progress, open } = openTasks(world, game);
  const active = getActiveCampaignTask(campaigns, progress);
  const rank = ({ campaign, task }: typeof open[number]) => campaign.id === active?.campaign.id ? 0 : task.locationAreaId === area?.id ? 1 : 2;
  open.sort((left, right) => rank(left) - rank(right) || (left.campaign.order ?? Infinity) - (right.campaign.order ?? Infinity) || 0);
  return {
    enemies: nearbyEnemies(world.enemies ?? [], area?.encounterEnemyIds ?? [], game?.player.level ?? 1)
      .map(({ id, name, level, health, description, abilities }) => ({ id, name, level, health, description, skills: skills(abilities) })),
    player_skills: skills(game?.learnedSkills ?? []),
    campaigns: open.slice(0, CAMPAIGNS).map(({ campaign: { id, title, summary }, task }) => ({ id, title, summary, next_area_id: task.locationAreaId })),
    current_task: active ? {
      campaign_id: active.campaign.id, id: active.task.id, title: active.task.title, objective: active.task.objective,
      locationAreaId: active.task.locationAreaId, completionFlagKey: active.task.completionFlagKey,
    } : null,
    active_quests: game ? activeQuests(world, game) : [],
    active_quests_note: QUESTS_NOTE,
  };
}

/** The quests of the world that the player is on, with what each still needs. */
function activeQuests(world: WorldMetadata, game: CoreSaveData) {
  return world.quests.filter(({ id }) => game.quests.activeQuests.includes(id)).map((quest) => ({
    id: quest.id, name: quest.name, description: quest.description, locationAreaId: quest.location ?? null,
    objectives: quest.objectives.map(({ description }) => description),
    missing: questSteps(quest, game).filter(({ done }) => !done)
      .map(({ done: _, type, target, ...step }) => type === 'flag_set' ? { completionFlagKey: target } : { type, target, ...step }),
  }));
}

/** Only enemies that Engine lets the player fight. */
function nearbyEnemies(all: Enemy[], localIds: string[], level: number): Enemy[] {
  const enemies = suitableEnemies(all, level);
  const local = localIds.flatMap((id) => enemies.find((enemy) => enemy.id === id) ?? []).slice(0, LOCAL_ENEMIES);
  const others = enemies.filter(({ id }) => !localIds.includes(id)).sort((left, right) => Math.abs(left.level - level) - Math.abs(right.level - level));
  return [...local, ...others.slice(0, Math.max(0, MIN_ENEMIES - local.length))];
}

/** Everything the author wrote about one campaign that the player has unlocked. */
export function findCampaign(world: WorldMetadata, game: CoreSaveData | null, id: string): Campaign {
  if (!game) throw new Error('campaign_id reads only campaigns of the world the player is in. Omit world_id.');
  const { campaigns, progress } = openTasks(world, game);
  const unlocked = campaigns.filter((campaign) => progress.campaigns[campaign.id]!.completed || isCampaignUnlocked(campaign, progress));
  const campaign = unlocked.find((entry) => entry.id === id);
  if (!campaign) throw new Error(`Unknown campaign_id "${id}" in world ${world.world.id}. Available: ${unlocked.map((entry) => entry.id).join(', ') || 'none'}.`);
  return campaign;
}

/** Refuses the flag of a task that is not open yet, because it would skip the story before it. One that is already set changes nothing. */
export function refuseOtherTasks(world: WorldMetadata, game: CoreSaveData, flags: string[]): void {
  const { campaigns, open } = openTasks(world, game);
  const allowed = new Set(open.map(({ task }) => task.completionFlagKey));
  const early = campaigns.flatMap(({ tasks }) => tasks).find(({ completionFlagKey: key }) => flags.includes(key) && !allowed.has(key) && !game.flags[key]);
  if (!early) return;
  const current = open.map(({ campaign, task }) => `"${task.id}" of campaign "${campaign.id}" with the flag "${task.completionFlagKey}"`).join(', ') || 'none';
  throw new Error(`The flag "${early.completionFlagKey}" completes the task "${early.id}", which is not a current task. Current: ${current}. Leave the flag out, and commit only the flag of a current task whose objective the fiction has achieved.`);
}
