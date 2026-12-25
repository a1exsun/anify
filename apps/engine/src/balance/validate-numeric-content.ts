import type { ActionEffect, WorldMetadata, WorldMetaQuestReward } from '../types/world-metadata.ts';
import { normalizeEquipmentStatName, numericStandards, isWithinRange } from './numeric-standards.ts';

type NumericValidationSeverity = 'error' | 'warning';

interface NumericValidationIssue {
  path: string;
  message: string;
  severity: NumericValidationSeverity;
}

export interface NumericValidationResult {
  issues: NumericValidationIssue[];
}

function pushIssue(
  issues: NumericValidationIssue[],
  path: string,
  message: string,
  severity: NumericValidationSeverity = 'error',
): void {
  issues.push({ path, message, severity });
}

function validateActionEffects(
  issues: NumericValidationIssue[],
  path: string,
  effects: ActionEffect[] | undefined,
): void {
  if (!effects) return;
  effects.forEach((effect, index) => {
    const effectPath = `${path}.effects[${index}]`;
    if (effect.type === 'damage' && !isWithinRange(effect.amount, numericStandards.ranges.action.damage)) {
      pushIssue(issues, effectPath, `Damage amount must be between ${numericStandards.ranges.action.damage.min} and ${numericStandards.ranges.action.damage.max}.`);
    }
    if (effect.type === 'heal' && !isWithinRange(effect.amount, numericStandards.ranges.action.heal)) {
      pushIssue(issues, effectPath, `Heal amount must be between ${numericStandards.ranges.action.heal.min} and ${numericStandards.ranges.action.heal.max}.`);
    }
  });
}

function validateQuestReward(
  issues: NumericValidationIssue[],
  path: string,
  reward: WorldMetaQuestReward,
): void {
  if (!Number.isInteger(reward.amount) || !isWithinRange(reward.amount, numericStandards.ranges.quest.rewardAmount)) {
    pushIssue(issues, path, `Quest reward amount must be between ${numericStandards.ranges.quest.rewardAmount.min} and ${numericStandards.ranges.quest.rewardAmount.max}.`);
  }
}

function catalogGrantTargetExists(world: WorldMetadata, targetId: string): boolean {
  return world.items.some((item) => item.id === targetId) || world.equipment.some((equipment) => equipment.id === targetId);
}

export function validateNumericWorldContent(world: WorldMetadata): NumericValidationResult {
  const issues: NumericValidationIssue[] = [];

  if (world.starterKit?.enabled) {
    if (world.starterKit.grants.length === 0) {
      pushIssue(issues, 'starterKit.grants', 'Enabled starterKit must list at least one catalog grant.');
    }

    const seenStarterItems = new Set<string>();
    world.starterKit.grants.forEach((grant, index) => {
      const path = `starterKit.grants[${index}]`;
      const normalizedId = grant.itemId.trim();
      if (!normalizedId) {
        pushIssue(issues, path, 'Starter item ids must be non-empty.');
        return;
      }
      if (seenStarterItems.has(normalizedId)) {
        pushIssue(issues, path, `Starter item "${normalizedId}" is duplicated.`);
        return;
      }
      seenStarterItems.add(normalizedId);
      if (!catalogGrantTargetExists(world, normalizedId)) {
        pushIssue(issues, path, `Starter item "${normalizedId}" is missing from the world catalog.`);
      }
      if (!Number.isInteger(grant.quantity) || grant.quantity <= 0) {
        pushIssue(issues, path, 'Starter item quantity must be a positive integer.');
      }
    });
  }

  world.equipment.forEach((equipment, index) => {
    if (!isWithinRange(equipment.level, numericStandards.ranges.player.level)) {
      pushIssue(issues, `equipment[${index}].level`, 'Equipment level is out of range.');
    }
    if ('equipped' in equipment) {
      pushIssue(
        issues,
        `equipment[${index}].equipped`,
        'Equipment ownership belongs in player inventory; world equipment cannot be pre-equipped.',
      );
    }

    equipment.stats.forEach((stat, statIndex) => {
      const normalizedName = normalizeEquipmentStatName(stat.name);
      const statPath = `equipment[${index}].stats[${statIndex}]`;
      if (!normalizedName) {
        pushIssue(issues, statPath, `Unsupported stat "${stat.name}".`);
        return;
      }
      if (!Number.isInteger(stat.value) || !isWithinRange(stat.value, numericStandards.equipment.statValue)) {
        pushIssue(issues, statPath, `Stat value for ${normalizedName} must be between ${numericStandards.equipment.statValue.min} and ${numericStandards.equipment.statValue.max}.`);
      }
    });
  });

  world.items.forEach((item, index) => {
    if (item.price !== undefined && (!Number.isInteger(item.price) || !isWithinRange(item.price, numericStandards.ranges.item.price))) {
      pushIssue(issues, `items[${index}].price`, 'Item price is out of range.');
    }
    validateActionEffects(issues, `items[${index}].useAction`, item.useAction?.effects);
  });

  world.grimoire?.forEach((ability, index) => {
    if (ability.action?.cooldownTurns !== undefined && !isWithinRange(ability.action.cooldownTurns, numericStandards.ranges.action.cooldownTurns)) {
      pushIssue(issues, `grimoire[${index}].action.cooldownTurns`, 'Cooldown turns are out of range.');
    }
    validateActionEffects(issues, `grimoire[${index}].action`, ability.action?.effects);
  });

  world.quests.forEach((quest, index) => {
    if (!isWithinRange(quest.level, numericStandards.ranges.quest.level)) {
      pushIssue(issues, `quests[${index}].level`, 'Quest level is out of range.');
    }
    quest.rewards.forEach((reward, rewardIndex) => validateQuestReward(issues, `quests[${index}].rewards[${rewardIndex}]`, reward));
  });

  world.enemies?.forEach((enemy, index) => {
    if (!isWithinRange(enemy.level, numericStandards.ranges.enemy.level)) {
      pushIssue(issues, `enemies[${index}].level`, 'Enemy level is out of range.');
    }
    if (!isWithinRange(enemy.health, numericStandards.ranges.enemy.health)) {
      pushIssue(issues, `enemies[${index}].health`, 'Enemy health is out of range.');
    }
    if (!isWithinRange(enemy.experience, numericStandards.ranges.enemy.experience)) {
      pushIssue(issues, `enemies[${index}].experience`, 'Enemy experience reward is out of range.');
    }
    if (!isWithinRange(enemy.gold, numericStandards.ranges.enemy.gold)) {
      pushIssue(issues, `enemies[${index}].gold`, 'Enemy gold reward is out of range.');
    }
  });

  return { issues };
}
