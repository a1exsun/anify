import type { GameContext } from '../../interfaces.ts';
import type { BattleCombatant, BattleState, BattleEvent } from '../../types.ts';
import type {
  ActionEffect,
  ActionRule,
} from '@anify/module-contract';
import { byLanguage } from '../../i18n.ts';
import { resourceMax } from '../../character-stats.ts';
import { numericStandards } from '../../balance/numeric-standards.ts';
import type { Refusal } from '../../refusal.ts';

type PlayerActionErrorCode =
  | 'E_INVALID_STATE'
  | 'E_NOT_IN_BATTLE'
  | 'E_ARG_REQUIRED'
  | 'E_TARGET_NOT_FOUND'
  | 'E_TARGET_INVALID'
  | 'E_COOLDOWN_ACTIVE'
  | 'E_RESOURCE_NOT_ENOUGH'
  | 'E_CONDITION_NOT_MET';

interface AppliedActionEffect {
  type: ActionEffect['type'];
  targetId?: string;
  resource?: 'hp' | 'mp' | 'sp';
  before?: number;
  after?: number;
  amount?: number;
  flag?: string;
  value?: boolean;
}

interface PlayerActionResolvedTargeting {
  target: ActionRule['target'];
  targetIds: string[];
}

interface PlayerActionReport {
  errorCode?: PlayerActionErrorCode;
  failureReason?: string;
  logs: string[];
  resolvedTargeting: PlayerActionResolvedTargeting;
  appliedEffects: AppliedActionEffect[];
  battleEvents: BattleEvent[];
}

export type PlayerActionResult = PlayerActionReport & ({ success: true } | { success: false; refusal: Refusal });

interface PlayerActionRequest {
  ctx: GameContext;
  battle: BattleState | null;
  actionId: string;
  actionName: string;
  action: ActionRule | undefined;
  targetId?: string;
  cooldownKey?: string;
}

interface ValidationFailure {
  errorCode: PlayerActionErrorCode;
  failureReason: string;
  refusal: Refusal;
}

interface ResolvedTargets {
  ids: string[];
  enemies: BattleCombatant[];
}

function isNegativeResourceDelta(
  effect: ActionEffect,
): effect is Extract<ActionEffect, { type: 'resource_delta' }> {
  return effect.type === 'resource_delta' && effect.amount < 0;
}

function resolveTargets(
  battle: BattleState | null,
  action: ActionRule,
  targetId: string | undefined,
  conditions: ActionRule['conditions'],
): ResolvedTargets | ValidationFailure {
  if (action.target === 'none' || action.target === 'self') {
    return { ids: [], enemies: [] };
  }

  if (!battle) {
    return { errorCode: 'E_NOT_IN_BATTLE', failureReason: 'This action requires an active battle.', refusal: { code: 'notInBattle' } };
  }

  if (action.target === 'enemy_all') {
    const enemies = battle.enemies.filter((entry) => entry.hp > 0);
    if (enemies.length === 0) {
      return { errorCode: 'E_TARGET_INVALID', failureReason: 'No valid enemy targets.', refusal: { code: 'noTarget' } };
    }
    return { ids: enemies.map((entry) => entry.id), enemies };
  }

  const targetRequired = conditions.some((entry) => entry.type === 'target_required');
  if (!targetId && targetRequired) {
    return { errorCode: 'E_ARG_REQUIRED', failureReason: 'This action requires a target.', refusal: { code: 'targetRequired' } };
  }

  const resolvedTargetId = targetId ?? battle.enemies.find((entry) => entry.hp > 0)?.id;
  if (!resolvedTargetId) {
    return { errorCode: 'E_TARGET_INVALID', failureReason: 'No valid enemy targets.', refusal: { code: 'noTarget' } };
  }

  const target = battle.enemies.find((enemy) => enemy.id === resolvedTargetId || enemy.name === resolvedTargetId);
  if (!target) {
    return { errorCode: 'E_TARGET_NOT_FOUND', failureReason: `Target "${resolvedTargetId}" not found.`, refusal: { code: 'targetGone' } };
  }

  return { ids: [target.id], enemies: [target] };
}

function getPlayerResource(ctx: GameContext, resource: 'hp' | 'mp' | 'sp'): number {
  return ctx.save.player[resource];
}

function setPlayerResource(ctx: GameContext, battle: BattleState | null, resource: 'hp' | 'mp' | 'sp', value: number): void {
  // A battle keeps the health that the player could have at its start.
  const max = battle && resource === 'hp' ? battle.playerCombatant.maxHp : resourceMax(ctx.save, resource);
  const next = Math.max(0, Math.min(value, max));
  ctx.save.player[resource] = next;

  if (!battle) return;
  if (resource === 'hp') {
    battle.playerCombatant.hp = next;
  }
}

function evaluateCondition(
  ctx: GameContext,
  battle: BattleState | null,
  condition: ActionRule['conditions'][number],
  resolved: ResolvedTargets,
  cooldownKey: string | undefined,
): ValidationFailure | null {
  switch (condition.type) {
    case 'in_battle':
      if (!battle) return { errorCode: 'E_NOT_IN_BATTLE', failureReason: 'This action can only be used in battle.', refusal: { code: 'notInBattle' } };
      return null;
    case 'in_field':
      if (battle) return { errorCode: 'E_INVALID_STATE', failureReason: 'This action can only be used outside battle.', refusal: { code: 'outsideBattleOnly' } };
      return null;
    case 'flag_required': {
      const expected = condition.expected ?? true;
      if (ctx.save.flags[condition.flag] !== expected) {
        return { errorCode: 'E_CONDITION_NOT_MET', failureReason: `Required flag "${condition.flag}" is not satisfied.`, refusal: { code: 'conditionNotMet' } };
      }
      return null;
    }
    case 'stat_compare': {
      const { stat } = condition;
      const current = stat === 'maxHp' ? resourceMax(ctx.save, 'hp') : stat === 'maxMp' ? resourceMax(ctx.save, 'mp') : ctx.save.player[stat];
      const target = condition.value;
      const ok = condition.operator === '>='
        ? current >= target
        : condition.operator === '<='
          ? current <= target
          : condition.operator === '=='
            ? current === target
            : current > target;
      if (!ok) {
        return { errorCode: 'E_CONDITION_NOT_MET', failureReason: `Condition failed for stat "${condition.stat}".`, refusal: { code: 'conditionNotMet' } };
      }
      return null;
    }
    case 'target_required':
      if (resolved.ids.length === 0) {
        return { errorCode: 'E_ARG_REQUIRED', failureReason: 'This action requires a target.', refusal: { code: 'targetRequired' } };
      }
      return null;
    case 'target_alive':
      if (resolved.enemies.some((entry) => entry.hp <= 0)) {
        return { errorCode: 'E_TARGET_INVALID', failureReason: 'Target is not alive.', refusal: { code: 'targetGone' } };
      }
      return null;
    case 'cooldown_ready': {
      if (!battle) return { errorCode: 'E_NOT_IN_BATTLE', failureReason: 'Cooldown can only be checked in battle.', refusal: { code: 'notInBattle' } };
      if (!cooldownKey) return { errorCode: 'E_INVALID_STATE', failureReason: 'Cooldown key is missing.', refusal: { code: 'notUsable' } };
      const cd = battle.skillCooldowns[cooldownKey] ?? 0;
      if (cd > 0) return { errorCode: 'E_COOLDOWN_ACTIVE', failureReason: `Action is on cooldown (${cd} turns remaining).`, refusal: { code: 'onCooldown', turns: cd } };
      return null;
    }
    case 'resource_enough': {
      const have = getPlayerResource(ctx, condition.resource);
      if (have < condition.amount) {
        return {
          errorCode: 'E_RESOURCE_NOT_ENOUGH',
          failureReason: `Not enough ${condition.resource.toUpperCase()}. Need ${condition.amount}, have ${have}.`,
          refusal: { code: `${condition.resource}TooLow`, need: condition.amount, have },
        };
      }
      return null;
    }
    default:
      return null;
  }
}

function computeDamage(attacker: BattleCombatant, defender: BattleCombatant, effect: Extract<ActionEffect, { type: 'damage' }>): number {
  let damage = effect.amount;
  if (effect.includeAttackScaling) {
    damage += Math.floor(attacker.attack * 0.35);
  }

  if (effect.damageType === 'physical') {
    damage -= Math.floor(defender.defense * 0.25);
  } else {
    damage -= Math.floor(defender.defense * 0.1);
    damage = Math.floor(damage * (1 - defender.res));
  }

  // +/-10% variance
  const variance = Math.max(1, Math.floor(Math.abs(damage) * numericStandards.formulas.actionDamageVariance));
  damage = damage - variance + Math.floor(Math.random() * (variance * 2 + 1));

  if (Math.random() < attacker.critRate) {
    damage = Math.floor(damage * numericStandards.formulas.critMultiplier);
  }

  return Math.max(1, damage);
}

function applyResourceDelta(
  ctx: GameContext,
  battle: BattleState | null,
  resource: 'hp' | 'mp' | 'sp',
  amount: number,
): { before: number; after: number } {
  const before = getPlayerResource(ctx, resource);
  setPlayerResource(ctx, battle, resource, before + amount);
  return { before, after: getPlayerResource(ctx, resource) };
}

function buildFailureResult(
  action: ActionRule,
  failure: ValidationFailure,
): PlayerActionResult {
  return {
    success: false,
    errorCode: failure.errorCode,
    failureReason: failure.failureReason,
    refusal: failure.refusal,
    logs: [failure.failureReason],
    resolvedTargeting: { target: action.target, targetIds: [] },
    appliedEffects: [],
    battleEvents: [],
  };
}

function validateAndResolve(request: PlayerActionRequest): { action: ActionRule; resolved: ResolvedTargets } | PlayerActionResult {
  if (!request.action) {
    return buildFailureResult(
      { target: 'none', conditions: [], effects: [] },
      { errorCode: 'E_INVALID_STATE', failureReason: `${request.actionName} has no action rules configured.`, refusal: { code: 'notUsable' } },
    );
  }

  const action = request.action;
  const resolvedTargets = resolveTargets(request.battle, action, request.targetId, action.conditions);
  if ('errorCode' in resolvedTargets) {
    return buildFailureResult(action, resolvedTargets);
  }

  for (const condition of action.conditions) {
    const failure = evaluateCondition(request.ctx, request.battle, condition, resolvedTargets, request.cooldownKey);
    if (failure) {
      return buildFailureResult(action, failure);
    }
  }

  return { action, resolved: resolvedTargets };
}

export function previewPlayerAction(request: PlayerActionRequest): PlayerActionResult {
  const validated = validateAndResolve(request);
  if ('success' in validated) return validated;

  return {
    success: true,
    logs: [],
    resolvedTargeting: { target: validated.action.target, targetIds: validated.resolved.ids },
    appliedEffects: [],
    battleEvents: [],
  };
}

export function executePlayerAction(request: PlayerActionRequest): PlayerActionResult {
  const validated = validateAndResolve(request);
  if ('success' in validated) return validated;

  const { action, resolved } = validated;
  const { ctx, battle } = request;
  const appliedEffects: AppliedActionEffect[] = [];
  const logs: string[] = [];
  const battleEvents: BattleEvent[] = [];

  for (const cost of action.effects) {
    if (!isNegativeResourceDelta(cost)) continue;
    const result = applyResourceDelta(ctx, battle, cost.resource, cost.amount);
    appliedEffects.push({
      type: 'resource_delta',
      resource: cost.resource,
      before: result.before,
      after: result.after,
      amount: cost.amount,
    });
  }

  for (const effect of action.effects) {
    if (effect.type === 'resource_delta' && effect.amount < 0) continue;
    switch (effect.type) {
      case 'damage': {
        if (!battle) break;
        for (const enemy of resolved.enemies) {
          if (enemy.hp <= 0) continue;
          if (Math.random() < enemy.evaRate) {
            logs.push(byLanguage(ctx.save.language, { en: `${request.actionName} → ${enemy.name} evaded!`, zh: `${enemy.name}闪避了${request.actionName}！` }));
            battleEvents.push({ type: "evade", actorId: battle.playerCombatant.id, targetId: enemy.id, actionId: request.actionId, text: logs.at(-1)! });
            continue;
          }
          const damage = computeDamage(battle.playerCombatant, enemy, effect);
          const before = enemy.hp;
          enemy.hp = Math.max(0, enemy.hp - damage);
          appliedEffects.push({
            type: 'damage',
            targetId: enemy.id,
            before,
            after: enemy.hp,
            amount: damage,
          });
          logs.push(byLanguage(ctx.save.language, { en: `${request.actionName} → ${enemy.name} for ${damage} damage. (${enemy.hp}/${enemy.maxHp} HP)`, zh: `${request.actionName}对${enemy.name}造成 ${damage} 点伤害。（生命 ${enemy.hp}/${enemy.maxHp}）` }));
          battleEvents.push({ type: "damage", actorId: battle.playerCombatant.id, targetId: enemy.id, actionId: request.actionId, amount: damage, critical: false, text: logs.at(-1)! });
          if (enemy.hp <= 0) logs.push(byLanguage(ctx.save.language, { en: `${enemy.name} is defeated!`, zh: `${enemy.name}被击败了！` }));
        }
        break;
      }
      case 'heal': {
        const resource = effect.resource ?? 'hp';
        const result = applyResourceDelta(ctx, battle, resource, effect.amount);
        appliedEffects.push({
          type: 'heal',
          resource,
          before: result.before,
          after: result.after,
          amount: result.after - result.before,
        });
        logs.push(byLanguage(ctx.save.language, { en: `${request.actionName} restored ${result.after - result.before} ${resource.toUpperCase()}.`, zh: `${request.actionName}恢复了 ${result.after - result.before} 点${{hp:"生命",mp:"法力",sp:"体力"}[resource]}。` }));
        if (battle) battleEvents.push({ type: "heal", actorId: battle.playerCombatant.id, targetId: battle.playerCombatant.id, actionId: request.actionId, amount: result.after - result.before, resource, text: logs.at(-1)! });
        break;
      }
      case 'resource_delta': {
        const result = applyResourceDelta(ctx, battle, effect.resource, effect.amount);
        appliedEffects.push({
          type: 'resource_delta',
          resource: effect.resource,
          before: result.before,
          after: result.after,
          amount: effect.amount,
        });
        logs.push(`${effect.resource.toUpperCase()}: ${result.before} -> ${result.after}`);
        break;
      }
      case 'set_flag': {
        ctx.save.flags[effect.flag] = effect.value;
        appliedEffects.push({
          type: 'set_flag',
          flag: effect.flag,
          value: effect.value,
        });
        logs.push(`Flag updated: ${effect.flag}=${effect.value}`);
        break;
      }
    }
  }

  if (action.cooldownTurns && action.cooldownTurns > 0 && battle && request.cooldownKey) {
    battle.skillCooldowns[request.cooldownKey] = action.cooldownTurns;
  }

  return {
    success: true,
    logs,
    resolvedTargeting: { target: action.target, targetIds: resolved.ids },
    appliedEffects,
    battleEvents,
  };
}
