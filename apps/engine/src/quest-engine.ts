import { inventoryQuantity } from './app/actions/inventory.ts';
// src/quest-engine.ts — Pure function quest evaluation + dynamic quest management

import type { CompletionCondition, WorldMetaQuestReward } from './types/world-metadata.ts';
import type { WorldMetadata } from './types/world-metadata.ts';
import type { SavePlayerStats, SaveInventoryEntry, CoreSaveData } from './types.ts';
import { updateAreaProgress } from './narrative-types.ts';
import type { NarrativeState } from './narrative-types.ts';
import type { DynamicQuest, SaveDynamicQuestState } from './campaign-types.ts';
import { grantExperience, grantItem, grantSkill } from './app/actions/grants.ts';

/**
 * Evaluate a single completion condition against player state.
 * Optional narrative parameter enables AI-driven condition types.
 */
export function evaluateCondition(
  condition: CompletionCondition,
  player: SavePlayerStats,
  inventory: SaveInventoryEntry[],
  narrative?: NarrativeState | null,
  flags?: Record<string, boolean>,
  enemyDefeats: Record<string, number> = {},
): boolean {
  switch (condition.type) {
    case 'item_acquired': {
      const required = condition.count ?? 1;
      return inventoryQuantity(inventory, condition.target) >= required;
    }
    case 'stat_condition': {
      const statKey = condition.target as keyof SavePlayerStats;
      const statValue = player[statKey];
      if (typeof statValue !== 'number') return false;
      const op = condition.operator ?? '>=';
      const target = condition.value ?? 0;
      switch (op) {
        case '>=': return statValue >= target;
        case '<=': return statValue <= target;
        case '==': return statValue === target;
        case '>':  return statValue > target;
        default:   return false;
      }
    }
    case 'adventure_completed': {
      // Check if an adventure area has been completed in narrative state
      if (!narrative) return false;
      const progress = narrative.adventureProgress[condition.target];
      return progress?.completed ?? false;
    }
    case 'enemy_defeated': {
      return (enemyDefeats[condition.target] ?? 0) >= (condition.count ?? 1);
    }
    case 'flag_set': {
      // Check if a story flag is set
      if (flags) {
        return flags[condition.target] === true;
      }
      if (narrative) {
        return condition.target in narrative.narrativeFlags;
      }
      return false;
    }
    default:
      return false;
  }
}

/**
 * Check if all completion conditions for a dynamic quest are met.
 */
export function isQuestCompletable(
  quest: { completionConditions?: CompletionCondition[] },
  player: SavePlayerStats,
  inventory: SaveInventoryEntry[],
  narrative?: NarrativeState | null,
  flags?: Record<string, boolean>,
  enemyDefeats: Record<string, number> = {},
): boolean {
  if (!quest.completionConditions?.length) return false; // No conditions = not completable; must go on adventure
  return quest.completionConditions.every((c) => evaluateCondition(c, player, inventory, narrative, flags, enemyDefeats));
}

/**
 * Apply quest rewards to save data. Returns description of applied rewards.
 */
export function applyRewards(
  rewards: WorldMetaQuestReward[],
  save: CoreSaveData,
  world: WorldMetadata,
): string[] {
  const applied: string[] = [];

  for (const reward of rewards) {
    switch (reward.type) {
      case 'exp':
        {
          const experienceGrant = grantExperience(save, reward.amount);
          applied.push(`+${reward.amount} EXP`);
          if (experienceGrant.levelGain > 0) {
            applied.push(`Level up! Now level ${experienceGrant.newLevel}. (HP+${experienceGrant.maxHpGain}, MP+${experienceGrant.maxMpGain})`);
          }
        }
        break;
      case 'gold':
        save.player.gold += reward.amount;
        applied.push(`+${reward.amount} Gold`);
        break;
      case 'item':
        if (reward.id) {
          const result = grantItem(world, save, reward.id, reward.amount);
          if (result.success) {
            const entry = save.inventory.find((candidate) => candidate.itemId === reward.id);
            applied.push(`+${reward.amount}x ${entry?.name ?? reward.id}${result.pendingQuantity ? ` (${result.pendingQuantity} pending claim)` : ''}`);
          } else {
            applied.push(`Skipped item reward ${reward.id}: ${result.failureReason ?? result.errorCode}`);
          }
        }
        break;
      case 'equipment':
        if (reward.id) {
          const result = grantItem(world, save, reward.id, reward.amount);
          if (result.success) {
            const entry = save.inventory.find((candidate) => candidate.itemId === reward.id);
            applied.push(`+${reward.amount}x ${entry?.name ?? reward.id} (equipment)${result.pendingQuantity ? ` (${result.pendingQuantity} pending claim)` : ''}`);
          } else {
            applied.push(`Skipped equipment reward ${reward.id}: ${result.failureReason ?? result.errorCode}`);
          }
        }
        break;
      case 'skill':
        if (reward.id) {
          const result = grantSkill(world, save, reward.id);
          if (result.success && result.stateChanged) {
            const ability = world.grimoire?.find((candidate) => candidate.id === reward.id)!;
            applied.push(`Learned skill: ${ability.name}`);
          } else if (!result.success) {
            applied.push(`Skipped skill reward ${reward.id}: ${result.failureReason ?? result.errorCode}`);
          }
        }
        break;
    }
  }

  return applied;
}

// ============================================================================
// DYNAMIC QUEST MANAGEMENT
// ============================================================================

/**
 * Register a GM-created quest into the save's dynamic quest pool.
 * Does not activate it — call activateDynamicQuest() separately.
 */
export function registerDynamicQuest(
  dqState: SaveDynamicQuestState,
  quest: DynamicQuest,
): void {
  const exists = dqState.quests.find((q) => q.id === quest.id);
  if (exists) return; // Already registered
  dqState.quests.push(quest);
}

/**
 * Activate a dynamic quest (move to active list).
 */
export function activateDynamicQuest(
  dqState: SaveDynamicQuestState,
  questId: string,
): boolean {
  const quest = dqState.quests.find((q) => q.id === questId);
  if (!quest) return false;
  if (dqState.completedQuestIds.includes(questId)) return false;
  if (dqState.activeQuestIds.includes(questId)) return false;
  (dqState.enemyDefeats ??= {})[questId] = {};
  dqState.activeQuestIds.push(questId);
  return true;
}

/**
 * Complete a dynamic quest: move from active to completed, apply rewards.
 * Returns reward description lines, or null if quest was not completable.
 */
export function completeDynamicQuest(
  dqState: SaveDynamicQuestState,
  questId: string,
  save: CoreSaveData,
  world: WorldMetadata,
  narrative?: NarrativeState | null,
): string[] | null {
  if (!dqState.activeQuestIds.includes(questId)) return null;
  const quest = findDynamicQuest(dqState, questId);
  if (!quest) return null;

  if (!isQuestCompletable(quest, save.player, save.inventory, narrative, save.flags, dqState.enemyDefeats?.[questId])) {
    return null;
  }

  dqState.activeQuestIds = dqState.activeQuestIds.filter((id) => id !== questId);
  if (!dqState.completedQuestIds.includes(questId)) {
    dqState.completedQuestIds.push(questId);
  }
  quest.completedAt = new Date().toISOString();
  return applyRewards(quest.rewards, save, world);
}

/**
 * Find a dynamic quest by ID.
 */
export function findDynamicQuest(
  dqState: SaveDynamicQuestState,
  questId: string,
): DynamicQuest | undefined {
  return dqState.quests.find((q) => q.id === questId);
}

/** Record only newly defeated combatants; quest history starts when each quest activates. */
export function recordEnemyDefeats(save: CoreSaveData, enemyIds: string[]): void {
  for (const enemyId of enemyIds) {
    if (save.adventure) {
      updateAreaProgress(save.narrative, save.adventure.areaId, { defeatedEnemy: enemyId });
    }
    for (const [state, activeIds] of [
      [save.quests, save.quests.activeQuests],
      [save.dynamicQuests, save.dynamicQuests.activeQuestIds],
    ] as const) {
      for (const questId of activeIds) {
        const counts = (state.enemyDefeats ??= {})[questId] ??= {};
        counts[enemyId] = (counts[enemyId] ?? 0) + 1;
      }
    }
  }
}
