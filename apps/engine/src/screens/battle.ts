import { inventoryQuantity, removeInventory } from '../app/actions/inventory.ts';
// src/screens/battle.ts — Battle screen: start, show, attack, skill, item, flee

import type { BattleEvent } from '../types.ts';
import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext, PlayerCommandResult } from '../interfaces.ts';
import type { Ability } from '../types/world-metadata.ts';
import { settleAdventure } from '../app/adventure/adventure-session.ts';
import {
  playerAttack,
  enemyTurn,
  isBattleOver,
  calculateRewards,
  tickCooldowns,
} from '../combat-engine.ts';
import {
  executePlayerAction,
  previewPlayerAction,
} from '../app/actions/player-action-service.ts';
import { byLanguage } from '../i18n.ts';
import { recordEnemyDefeats } from '../quest-engine.ts';

class BattleScreenFSM extends ScreenFSM {
  readonly name = 'battle';
  readonly description = 'Combat system: fight enemies';
  readonly actions = ['show', 'attack', 'skill', 'item', 'flee'];
  readonly webRoute = '/battle';

  protected readonly actionMap: Record<string, string> = {
    show: 'handleShow',
    attack: 'handleAttack',
    skill: 'handleSkill',
    item: 'handleItem',
    flee: 'handleFlee',
  };

  handleShow(ctx: GameContext): ActionResult {
    return showBattle(ctx);
  }

  handleAttack(ctx: GameContext, args: string[]): ActionResult {
    return attack(ctx, args[0]);
  }

  handleSkill(ctx: GameContext, args: string[]): ActionResult {
    return useSkill(ctx, args[0], args[1]);
  }

  handleItem(ctx: GameContext, args: string[]): ActionResult {
    return useBattleItem(ctx, args[0], args[1]);
  }

  handleFlee(ctx: GameContext): ActionResult {
    return flee(ctx);
  }

}

export const battleScreen = new BattleScreenFSM();

// ============================================================================
// BATTLE FSM - Turn Flow Template
// ============================================================================

type ActionResultData = {
  errorCode: string | null;
  failureReason: string | null;
  resolvedTargeting: { target: string; targetIds: string[] } | null;
  appliedEffects: unknown[];
  battleEvents: BattleEvent[];
} | null;

function syncPlayerHp(ctx: GameContext): void {
  const { save } = ctx;
  if (save.battleState) {
    save.player.hp = save.battleState.playerCombatant.hp;
  }
}

function handleVictory(
  ctx: GameContext,
  allLog: string[],
  actionData: ActionResultData,
): PlayerCommandResult {
  const { world, save } = ctx;
  const battle = save.battleState!;
  const enemies = world.enemies ?? [];
  const rewardLog = calculateRewards(battle, enemies, save, world);
  allLog.push('', byLanguage(save.language, { en: 'Victory!', zh: '战斗胜利！' }), ...rewardLog);
  save.player.hp = battle.playerCombatant.hp;
  save.battleState = null;
  return {
    success: true,
    message: allLog.join('\n'),
    stateChanged: true,
    data: { ...(actionData ?? {}) },
  };
}

function handleDefeat(
  ctx: GameContext,
  allLog: string[],
  actionData: ActionResultData,
): PlayerCommandResult {
  const settlement = settleDefeat(ctx);
  allLog.push('', byLanguage(ctx.save.language, { en: 'You died...', zh: '你死亡了...' }), settlement.message);
  return {
    success: true,
    message: allLog.join('\n'),
    stateChanged: true,
    data: {
      ...(actionData ?? {}),
      defeat: true,
      autoResolved: true,
      returnAreaId: settlement.returnAreaId,
    },
  };
}

function executeTurnFlow(
  ctx: GameContext,
  grimoire: Ability[],
  playerActionFn: () => { logs: string[]; events: BattleEvent[]; data: ActionResultData },
): PlayerCommandResult {
  const { save } = ctx;
  const battle = save.battleState!;

  const livingEnemies = new Set(battle.enemies.filter((enemy) => enemy.hp > 0));
  const recordNewDefeats = () => {
    const defeated = [...livingEnemies].filter((enemy) => enemy.hp <= 0);
    recordEnemyDefeats(save, defeated.map((enemy) => enemy.id));
    for (const enemy of defeated) livingEnemies.delete(enemy);
  };
  const { logs: actionLogs, events, data } = playerActionFn();
  recordNewDefeats();
  const actionData = { errorCode: null, failureReason: null, resolvedTargeting: null, appliedEffects: [], ...data, battleEvents: events };
  const allLog: string[] = [...actionLogs];
  battle.log.push(...actionLogs);

  // Victory check
  let outcome = isBattleOver(battle);
  if (outcome === 'victory') {
    return handleVictory(ctx, allLog, actionData);
  }

  // Enemy turn
  const enemyResult = enemyTurn(battle, grimoire, save.language);
  recordNewDefeats();
  allLog.push(...enemyResult.logs);
  actionData.battleEvents.push(...enemyResult.events);

  // Defeat check
  outcome = isBattleOver(battle);
  if (outcome === 'defeat') {
    return handleDefeat(ctx, allLog, actionData);
  }

  // Cooldown tick
  tickCooldowns(battle);

  // HP sync at single exit point
  syncPlayerHp(ctx);

  return {
    success: true,
    message: allLog.join('\n'),
    stateChanged: true,
    data: { ...(actionData ?? {}) },
  };
}

// ============================================================================
// HELPERS
// ============================================================================

function resolvePlayerAbilities(battle: NonNullable<GameContext['save']['battleState']>, grimoire: Ability[]): Ability[] {
  return battle.playerCombatant.abilities
    .map((id) => grimoire.find((entry) => entry.id === id))
    .filter((entry): entry is Ability => !!entry && entry.type === 'active');
}

function resolveAbilityByRef(
  skillRef: string,
  battle: NonNullable<GameContext['save']['battleState']>,
  grimoire: Ability[],
): Ability | undefined {
  const numRef = parseInt(skillRef, 10);
  if (!Number.isNaN(numRef) && numRef > 0) {
    const abilities = resolvePlayerAbilities(battle, grimoire);
    return abilities[numRef - 1];
  }
  return grimoire.find((entry) => entry.id === skillRef);
}

function targetLabel(target: string | undefined): string {
  switch (target) {
    case 'self': return 'self';
    case 'enemy_single': return 'enemy_single';
    case 'enemy_all': return 'enemy_all';
    case 'none': return 'none';
    default: return String(target ?? 'none');
  }
}

function resolveConsumableItem(
  ctx: GameContext,
  entry: GameContext['save']['inventory'][number],
): {
  id: string;
  name: string;
  action: NonNullable<GameContext['world']['items'][number]['useAction']> | undefined;
} | null {
  const item = ctx.world.items.find((candidate) => candidate.id === entry.itemId);
  if (!item || item.type !== 'consumable') return null;
  return {
    id: item.id,
    name: item.name,
    action: item.useAction,
  };
}

function showBattle(ctx: GameContext): ActionResult {
  const { save, world } = ctx;

  if (!save.battleState) {
    return { success: false, message: 'Not in battle.', stateChanged: false };
  }

  const battle = save.battleState;
  const player = battle.playerCombatant;
  const grimoire = world.grimoire ?? [];
  const defaultEnemyTarget = battle.enemies.find((entry) => entry.hp > 0)?.id;

  const lines = [
    `=== Battle (Turn ${battle.turn}) ===`,
    `You (Lv.${player.level}): HP ${player.hp}/${player.maxHp}  MP ${save.player.mp}/${save.player.maxMp}  SP ${save.player.sp}/${save.player.maxSp}`,
    `  ATK: ${player.attack}  DEF: ${player.defense}  SPD: ${player.speed}`,
    '',
    'Enemies:',
  ];

  for (const enemy of battle.enemies) {
    const status = enemy.hp <= 0 ? '[DEFEATED]' : `${enemy.hp}/${enemy.maxHp} HP`;
    lines.push(`  ${enemy.name} (Lv.${enemy.level}) — ${status}`);
  }

  const skillStatuses = battle.playerCombatant.abilities
    .map((skillId) => {
      const ability = grimoire.find((entry) => entry.id === skillId);
      if (!ability?.action) return null;

      const preview = previewPlayerAction({
        ctx,
        battle,
        actionId: ability.id,
        actionName: ability.name,
        action: ability.action,
        targetId: defaultEnemyTarget,
        cooldownKey: ability.id,
      });
      return {
        id: ability.id,
        name: ability.name,
        target: ability.action.target ?? 'none',
        available: preview.success,
        errorCode: preview.errorCode ?? null,
        failureReason: preview.failureReason ?? null,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => !!entry);

  if (skillStatuses.length > 0) {
    lines.push('', 'Skills:');
    skillStatuses.forEach((entry, index) => {
      const statusText = entry.available ? 'available' : `blocked: ${entry.failureReason ?? entry.errorCode ?? 'unknown'}`;
      lines.push(`  [${index + 1}] ${entry.name} [${targetLabel(entry.target)}] — ${statusText}`);
    });
  }

  const itemStatuses = save.inventory
    .filter((entry, index, entries) => entries.findIndex((candidate) => candidate.itemId === entry.itemId) === index)
    .map((entry) => {
      const consumable = resolveConsumableItem(ctx, entry);
      if (!consumable) return null;

      if (!consumable.action) {
        return {
          id: consumable.id,
          name: consumable.name,
          quantity: inventoryQuantity(save.inventory, entry.itemId),
          target: 'none',
          available: false,
          errorCode: 'E_INVALID_STATE',
          failureReason: `${consumable.name} has no canonical battle action.`,
        };
      }

      const preview = previewPlayerAction({
        ctx,
        battle,
        actionId: consumable.id,
        actionName: consumable.name,
        action: consumable.action,
        targetId: defaultEnemyTarget,
      });
      return {
        id: consumable.id,
        name: consumable.name,
        quantity: inventoryQuantity(save.inventory, entry.itemId),
        target: consumable.action.target ?? 'none',
        available: preview.success,
        errorCode: preview.errorCode ?? null,
        failureReason: preview.failureReason ?? null,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => !!entry);

  if (itemStatuses.length > 0) {
    lines.push('', 'Items:');
    itemStatuses.forEach((entry) => {
      const statusText = entry.available ? 'available' : `blocked: ${entry.failureReason ?? entry.errorCode ?? 'unknown'}`;
      lines.push(`  ${entry.name} x${entry.quantity} [${targetLabel(entry.target)}] — ${statusText}`);
    });
  }

  if (battle.log.length > 0) {
    const recentLog = battle.log.slice(-5);
    lines.push('', 'Recent log:');
    for (const entry of recentLog) {
      lines.push(`  ${entry}`);
    }
  }

  lines.push('', 'Actions: attack [target] | skill <id|number> [target] | item <itemId> [target] | flee');

  return {
    success: true,
    message: lines.join('\n'),
    stateChanged: false,
    data: {
      errorCode: null,
      failureReason: null,
      resolvedTargeting: null,
      appliedEffects: [],
      skills: skillStatuses,
      items: itemStatuses,
    },
  };
}

function attack(ctx: GameContext, targetId: string | undefined): PlayerCommandResult {
  const { world, save } = ctx;

  if (!save.battleState) {
    return { success: false, refusal: { code: 'notInBattle' }, message: 'Not in battle.', stateChanged: false };
  }

  const battle = save.battleState;
  const grimoire = world.grimoire ?? [];

  const effectiveTarget = targetId ?? battle.enemies.find((e) => e.hp > 0)?.id;
  if (!effectiveTarget) {
    return { success: false, refusal: { code: 'noTarget' }, message: 'No enemies to attack.', stateChanged: false };
  }
  const target = battle.enemies.find((enemy) => enemy.id === effectiveTarget || enemy.name === effectiveTarget);
  if (!target || target.hp <= 0) {
    return {
      success: false,
      refusal: { code: 'targetGone' },
      message: target ? `${target.name} is already defeated.` : `Target "${effectiveTarget}" not found.`,
      stateChanged: false,
      data: { errorCode: target ? 'E_TARGET_INVALID' : 'E_TARGET_NOT_FOUND' },
    };
  }

  return executeTurnFlow(ctx, grimoire, () => {
    const result = playerAttack(battle, effectiveTarget, save.language);
    return { ...result, data: null };
  });
}

function useSkill(ctx: GameContext, skillRef: string | undefined, targetId: string | undefined): PlayerCommandResult {
  const { world, save } = ctx;

  if (!save.battleState) {
    return { success: false, refusal: { code: 'notInBattle' }, message: 'Not in battle.', stateChanged: false };
  }

  if (!skillRef) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: battle.skill <skillId|number> [targetId]', stateChanged: false };
  }

  const battle = save.battleState;
  const grimoire = world.grimoire ?? [];
  const ability = resolveAbilityByRef(skillRef, battle, grimoire);

  if (!ability) {
    return {
      success: false,
      refusal: { code: 'notUsable' },
      message: `Skill "${skillRef}" not found.`,
      stateChanged: false,
    };
  }

  if (!battle.playerCombatant.abilities.includes(ability.id)) {
    return {
      success: false,
      refusal: { code: 'notUsable' },
      message: `You have not learned "${ability.name}".`,
      stateChanged: false,
      data: {
        errorCode: 'E_INVALID_STATE',
        failureReason: `Skill "${ability.id}" not learned.`,
        resolvedTargeting: null,
        appliedEffects: [],
      },
    };
  }

  if (ability.type !== 'active') {
    return {
      success: false,
      refusal: { code: 'notUsable' },
      message: `"${ability.name}" is not an active skill.`,
      stateChanged: false,
      data: {
        errorCode: 'E_INVALID_STATE',
        failureReason: `Skill "${ability.id}" is not active.`,
        resolvedTargeting: null,
        appliedEffects: [],
      },
    };
  }

  const actionResult = executePlayerAction({
    ctx,
    battle,
    actionId: ability.id,
    actionName: ability.name,
    action: ability.action,
    targetId,
    cooldownKey: ability.id,
  });

  if (!actionResult.success) {
    return {
      success: false,
      refusal: actionResult.refusal,
      message: actionResult.failureReason ?? `Failed to use ${ability.name}.`,
      stateChanged: false,
      data: {
        errorCode: actionResult.errorCode,
        failureReason: actionResult.failureReason,
        resolvedTargeting: actionResult.resolvedTargeting,
        appliedEffects: actionResult.appliedEffects,
        battleEvents: actionResult.battleEvents,
      },
    };
  }

  return executeTurnFlow(ctx, grimoire, () => ({
    logs: [...actionResult.logs],
    events: actionResult.battleEvents,
    data: {
      errorCode: null,
      failureReason: null,
      resolvedTargeting: actionResult.resolvedTargeting,
      appliedEffects: actionResult.appliedEffects,
      battleEvents: actionResult.battleEvents,
    },
  }));
}

function useBattleItem(ctx: GameContext, itemId: string | undefined, targetId: string | undefined): PlayerCommandResult {
  const { world, save } = ctx;

  if (!save.battleState) {
    return { success: false, refusal: { code: 'notInBattle' }, message: 'Not in battle.', stateChanged: false };
  }

  if (!itemId) {
    return { success: false, refusal: { code: 'invalidCommand' }, message: 'Usage: battle.item <itemId> [targetId]', stateChanged: false };
  }

  const battle = save.battleState;
  const grimoire = world.grimoire ?? [];

  const entry = save.inventory.find((invEntry) => invEntry.itemId === itemId);
  if (!entry || entry.quantity <= 0) {
    return { success: false, refusal: { code: 'notInInventory', itemId }, message: `You don't have "${itemId}" in inventory.`, stateChanged: false };
  }

  const consumable = resolveConsumableItem(ctx, entry);
  if (!consumable) {
    return { success: false, refusal: { code: 'notUsable' }, message: `Catalog item "${itemId}" is not consumable.`, stateChanged: false };
  }
  if (!consumable.action) {
    return {
      success: false,
      refusal: { code: 'notUsable' },
      message: `${consumable.name} has no canonical battle action.`,
      stateChanged: false,
      data: {
        errorCode: 'E_INVALID_STATE',
        failureReason: `${consumable.name} has no canonical battle action.`,
        resolvedTargeting: null,
        appliedEffects: [],
      },
    };
  }

  const actionResult = executePlayerAction({
    ctx,
    battle,
    actionId: consumable.id,
    actionName: consumable.name,
    action: consumable.action,
    targetId,
  });
  if (!actionResult.success) {
    return {
      success: false,
      refusal: actionResult.refusal,
      message: actionResult.failureReason ?? `${consumable.name} cannot be used in battle.`,
      stateChanged: false,
      data: {
        errorCode: actionResult.errorCode,
        failureReason: actionResult.failureReason,
        resolvedTargeting: actionResult.resolvedTargeting,
        appliedEffects: actionResult.appliedEffects,
        battleEvents: actionResult.battleEvents,
      },
    };
  }

  removeInventory(save, itemId, 1);

  const actionLogs = [byLanguage(save.language, { en: `You used ${consumable.name}.`, zh: `你使用了${consumable.name}。` }), ...actionResult.logs];

  const actionData: ActionResultData = {
    errorCode: null,
    failureReason: null,
    resolvedTargeting: actionResult.resolvedTargeting,
    appliedEffects: actionResult.appliedEffects,
    battleEvents: actionResult.battleEvents,
  };

  return executeTurnFlow(ctx, grimoire, () => ({
    logs: actionLogs,
    events: actionResult.battleEvents,
    data: actionData,
  }));
}

function flee(ctx: GameContext): PlayerCommandResult {
  const { save, world } = ctx;

  if (!save.battleState) {
    return { success: false, refusal: { code: 'notInBattle' }, message: 'Not in battle.', stateChanged: false };
  }

  const grimoire = world.grimoire ?? [];

  if (Math.random() < 0.6) {
    save.player.hp = save.battleState.playerCombatant.hp;
    save.battleState = null;
    return { success: true, message: byLanguage(save.language, { en: 'You fled from battle!', zh: '你逃离了战斗！' }), stateChanged: true, data: { battleEvents: [] } };
  }

  const battle = save.battleState;
  const log = [byLanguage(save.language, { en: 'Failed to flee!', zh: '逃跑失败！' })];
  const livingEnemies = battle.enemies.filter((enemy) => enemy.hp > 0);
  const enemyResult = enemyTurn(battle, grimoire, save.language);
  recordEnemyDefeats(save, livingEnemies.filter((enemy) => enemy.hp <= 0).map((enemy) => enemy.id));
  log.push(...enemyResult.logs);

  const outcome = isBattleOver(battle);
  if (outcome === 'defeat') {
    const settlement = settleDefeat(ctx);
    log.push('', byLanguage(ctx.save.language, { en: 'You died...', zh: '你死亡了...' }), settlement.message);
    return {
      success: true,
      message: log.join('\n'),
      stateChanged: true,
      data: {
        battleEvents: enemyResult.events,
        defeat: true,
        autoResolved: true,
        returnAreaId: settlement.returnAreaId,
      },
    };
  }

  save.player.hp = battle.playerCombatant.hp;

  return { success: true, message: log.join('\n'), stateChanged: true, data: { battleEvents: enemyResult.events } };
}

function settleDefeat(ctx: GameContext): { message: string; returnAreaId: string } {
  const { save, world } = ctx;
  const settlement = settleAdventure(world, save, 'death');
  if (typeof settlement === 'string') {
    throw new Error(settlement);
  }
  const returnAreaId = settlement.destinationAreaId;
  const returnArea = world.areas.find((area) => area.id === returnAreaId);
  const returnAreaName = returnArea?.name ?? returnAreaId;

  return {
    message: byLanguage(save.language, { en: `Returned to ${returnAreaName} after death: HP ${save.player.hp}/${save.player.maxHp}, lost ${settlement.lostGold} gold and all items.`, zh: `死亡后返回${returnAreaName}：生命 ${save.player.hp}/${save.player.maxHp}，损失 ${settlement.lostGold} 金币和全部物品。` }),
    returnAreaId,
  };
}
