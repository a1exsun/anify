// src/combat-engine.ts — Turn-based combat resolution with equipment + skills

import type { Enemy, Ability, WorldMetadata, ActionEffect } from './types/world-metadata.ts';
import type { BattleState, BattleCombatant, CoreSaveData, BattleTurnResult } from './types.ts';
import type { SaveInventoryEntry, SaveItemStat, SaveLanguage } from './types/save.ts';
import { byLanguage } from './i18n.ts';
import { grantExperience, grantItem } from './app/actions/grants.ts';
import { normalizeEquipmentStatName, numericStandards } from './balance/numeric-standards.ts';

// ============================================================================
// EQUIPMENT STAT CALCULATION
// ============================================================================

export interface EquippedStats {
  atk: number;
  def: number;
  spd: number;
  critRate: number;   // 0~1
  evaRate: number;    // 0~1
  bonusHp: number;
  bonusMp: number;
  res: number;        // 0~1
}

function applyItemStat(result: EquippedStats, stat: SaveItemStat): void {
  switch (normalizeEquipmentStatName(stat.name) ?? stat.name) {
    case 'ATK': result.atk += stat.value; break;
    case 'DEF': result.def += stat.value; break;
    case 'SPD': result.spd += stat.value; break;
    case 'CRIT': result.critRate += stat.value / 100; break;
    case 'EVA': result.evaRate += stat.value / 100; break;
    case 'HP': result.bonusHp += stat.value; break;
    case 'MP': result.bonusMp += stat.value; break;
    case 'RES': result.res += stat.value / 100; break;
  }
}

/**
 * Calculate total stat bonuses from equipped items.
 */
export function calcEquippedStats(equippedItemIds: string[], inventory: SaveInventoryEntry[]): EquippedStats {
  const result: EquippedStats = { atk: 0, def: 0, spd: 0, critRate: 0, evaRate: 0, bonusHp: 0, bonusMp: 0, res: 0 };

  for (const itemId of equippedItemIds) {
    const eq = inventory.find((entry) => entry.itemId === itemId && entry.kind === 'equipment');
    if (!eq?.stats?.length) continue;

    for (const stat of eq.stats) {
      applyItemStat(result, stat);
    }
  }

  return result;
}

// ============================================================================
// LEVEL SUPPRESSION
// ============================================================================

interface LevelMultipliers {
  playerMult: number;
  enemyMult: number;
}

function getLevelMultipliers(playerLevel: number, enemyLevel: number): LevelMultipliers {
  const gap = enemyLevel - playerLevel;
  const suppression = numericStandards.formulas.levelSuppression;
  if (gap >= suppression.severeGap) return { playerMult: suppression.playerSevereMultiplier, enemyMult: suppression.enemySevereMultiplier };
  if (gap >= suppression.majorGap) return { playerMult: suppression.playerMajorMultiplier, enemyMult: suppression.enemyMajorMultiplier };
  if (gap <= -suppression.majorGap) return { playerMult: suppression.playerOverlevelMultiplier, enemyMult: suppression.enemyOverlevelMultiplier };
  return { playerMult: 1.0, enemyMult: 1.0 };
}

// ============================================================================
// BATTLE INITIALIZATION
// ============================================================================

/**
 * Initialize a battle from an enemy definition and player save.
 */
export function initBattle(
  enemy: Enemy,
  save: CoreSaveData,
  areaId: string,
): BattleState {
  const p = save.player;
  const eqStats = calcEquippedStats(save.equippedItems ?? [], save.inventory);

  const playerAttack = numericStandards.formulas.playerAttackBase + p.level * numericStandards.formulas.playerAttackPerLevel + eqStats.atk;
  const playerDefense = numericStandards.formulas.playerDefenseBase + p.level * numericStandards.formulas.playerDefensePerLevel + eqStats.def;
  const playerSpeed = numericStandards.formulas.playerSpeedBase + p.level * numericStandards.formulas.playerSpeedPerLevel + eqStats.spd;
  const playerMaxHp = p.maxHp + eqStats.bonusHp;
  const playerHp = Math.min(p.hp, playerMaxHp);

  const playerCombatant: BattleCombatant = {
    id: 'player',
    name: byLanguage(save.language, { en: 'Player', zh: '玩家' }),
    hp: playerHp,
    maxHp: playerMaxHp,
    attack: playerAttack,
    defense: playerDefense,
    speed: playerSpeed,
    isPlayer: true,
    critRate: eqStats.critRate,
    evaRate: eqStats.evaRate,
    res: eqStats.res,
    abilities: [...(save.learnedSkills ?? [])],
    level: p.level,
  };

  const enemyCombatant: BattleCombatant = {
    id: enemy.id,
    name: enemy.name,
    hp: enemy.health,
    maxHp: enemy.health,
    attack: enemy.attributes.strength ?? 10,
    defense: enemy.attributes.agility ?? 5,
    speed: enemy.attributes.agility ?? 5,
    isPlayer: false,
    critRate: 0,
    evaRate: 0,
    res: 0,
    abilities: [...enemy.abilities],
    level: enemy.level,
  };

  return {
    playerCombatant,
    enemies: [enemyCombatant],
    turn: 1,
    log: [byLanguage(save.language, { en: `Battle started! ${enemy.name} (Lv.${enemy.level}) appeared!`, zh: `战斗开始！${enemy.name}（等级 ${enemy.level}）出现了！` })],
    areaId,
    skillCooldowns: {},
  };
}

// ============================================================================
// DAMAGE CALCULATION
// ============================================================================

interface DamageResult {
  damage: number;
  crit: boolean;
  evaded: boolean;
}

/**
 * Calculate damage with crit, evasion, and randomness.
 * isPlayerAttacking determines which level multiplier side to use.
 */
function calculateDamage(
  attacker: BattleCombatant,
  defender: BattleCombatant,
  isPlayerAttacking: boolean,
): DamageResult {
  // Evasion check
  if (Math.random() < defender.evaRate) {
    return { damage: 0, crit: false, evaded: true };
  }

  const baseDamage = Math.max(1, attacker.attack - Math.floor(defender.defense * 0.5));

  // Level suppression
  const playerLevel = isPlayerAttacking ? attacker.level : defender.level;
  const enemyLevel = isPlayerAttacking ? defender.level : attacker.level;
  const mult = getLevelMultipliers(playerLevel, enemyLevel);
  const levelMult = isPlayerAttacking ? mult.playerMult : mult.enemyMult;

  let damage = Math.floor(baseDamage * levelMult);

  // Variance ±20%
  const variance = Math.floor(damage * numericStandards.formulas.basicDamageVariance);
  damage = damage - variance + Math.floor(Math.random() * (variance * 2 + 1));

  // Critical hit
  let crit = false;
  if (Math.random() < attacker.critRate) {
    damage = Math.floor(damage * numericStandards.formulas.critMultiplier);
    crit = true;
  }

  return { damage: Math.max(1, damage), crit, evaded: false };
}

function calculateSkillDamage(
  attacker: BattleCombatant,
  defender: BattleCombatant,
  effect: Extract<ActionEffect, { type: 'damage' }>,
  isPlayerAttacking: boolean,
): DamageResult {
  if (Math.random() < defender.evaRate) {
    return { damage: 0, crit: false, evaded: true };
  }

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

  // Level suppression
  const playerLevel = isPlayerAttacking ? attacker.level : defender.level;
  const enemyLevel = isPlayerAttacking ? defender.level : attacker.level;
  const mult = getLevelMultipliers(playerLevel, enemyLevel);
  const levelMult = isPlayerAttacking ? mult.playerMult : mult.enemyMult;
  damage = Math.floor(damage * levelMult);

  // Variance ±20%
  const variance = Math.floor(damage * numericStandards.formulas.basicDamageVariance);
  damage = damage - variance + Math.floor(Math.random() * (variance * 2 + 1));

  // Critical hit
  let crit = false;
  if (Math.random() < attacker.critRate) {
    damage = Math.floor(damage * numericStandards.formulas.critMultiplier);
    crit = true;
  }

  return { damage: Math.max(1, damage), crit, evaded: false };
}

// ============================================================================
// PLAYER ACTIONS
// ============================================================================

/**
 * Resolve a target by id or display name.
 */
function resolveTarget(enemies: BattleCombatant[], targetId: string): BattleCombatant | undefined {
  return enemies.find((e) => e.id === targetId || e.name === targetId);
}

/**
 * Player attacks a specific enemy (basic attack).
 */
export function playerAttack(battle: BattleState, targetId: string, language: SaveLanguage): BattleTurnResult {
  const log: string[] = [];
  const events: BattleTurnResult["events"] = [];
  const target = resolveTarget(battle.enemies, targetId);

  if (!target) {
    log.push(byLanguage(language, { en: `Target "${targetId}" not found.`, zh: `未找到目标“${targetId}”。` }));
    return { logs: log, events };
  }

  if (target.hp <= 0) {
    log.push(byLanguage(language, { en: `${target.name} is already defeated.`, zh: `${target.name}已被击败。` }));
    return { logs: log, events };
  }

  const result = calculateDamage(battle.playerCombatant, target, true);

  if (result.evaded) {
    log.push(byLanguage(language, { en: `You attack ${target.name} — evaded!`, zh: `你攻击${target.name}，但被闪避了！` }));
    events.push({ type: "evade", actorId: battle.playerCombatant.id, targetId: target.id, actionId: "attack", text: log.at(-1)! });
  } else {
    target.hp = Math.max(0, target.hp - result.damage);
    const critText = result.crit ? byLanguage(language, { en: ' Critical hit!', zh: ' 暴击！' }) : '';
    log.push(byLanguage(language, { en: `You attack ${target.name} for ${result.damage} damage!${critText} (${target.hp}/${target.maxHp} HP)`, zh: `你攻击${target.name}，造成 ${result.damage} 点伤害！${critText}（生命 ${target.hp}/${target.maxHp}）` }));
    events.push({ type: "damage", actorId: battle.playerCombatant.id, targetId: target.id, actionId: "attack", amount: result.damage, critical: result.crit, text: log.at(-1)! });
  }

  if (target.hp <= 0) {
    log.push(byLanguage(language, { en: `${target.name} is defeated!`, zh: `${target.name}被击败了！` }));
  }

  return { logs: log, events };
}


// ============================================================================
// ENEMY TURN
// ============================================================================

/**
 * All living enemies take their turns (with skill selection).
 */
export function enemyTurn(battle: BattleState, grimoire: Ability[], language: SaveLanguage): BattleTurnResult {
  const log: string[] = [];
  const events: BattleTurnResult["events"] = [];

  for (const enemy of battle.enemies) {
    if (enemy.hp <= 0) continue;

    // Try to use a skill (50% chance if available)
    const availableAbilities = enemy.abilities
      .map((id) => grimoire.find((a) => a.id === id))
      .filter((a): a is Ability => !!a && a.type === 'active' && !!a.action)
      .filter((a) => {
        const cd = battle.skillCooldowns[`${enemy.id}:${a.id}`];
        return !cd || cd <= 0;
      });

    if (availableAbilities.length > 0 && Math.random() < 0.5) {
      const ability = availableAbilities[Math.floor(Math.random() * availableAbilities.length)];

      // Set cooldown (prefixed with enemy ID to avoid collision)
      if (ability.action?.cooldownTurns && ability.action.cooldownTurns > 0) {
        battle.skillCooldowns[`${enemy.id}:${ability.id}`] = ability.action.cooldownTurns;
      }

      const healEffect = ability.action?.effects.find((entry) => entry.type === 'heal');
      if (healEffect && healEffect.resource !== 'mp' && healEffect.resource !== 'sp') {
        const before = enemy.hp;
        enemy.hp = Math.min(enemy.hp + healEffect.amount, enemy.maxHp);
        log.push(byLanguage(language, { en: `${enemy.name} uses ${ability.name}! Recovered ${enemy.hp - before} HP. (${enemy.hp}/${enemy.maxHp} HP)`, zh: `${enemy.name}使用${ability.name}，恢复 ${enemy.hp - before} 点生命。（生命 ${enemy.hp}/${enemy.maxHp}）` }));
        events.push({ type: "heal", actorId: enemy.id, targetId: enemy.id, actionId: ability.id, resource: "hp", amount: enemy.hp - before, text: log.at(-1)! });
        continue;
      }

      const damageEffect = ability.action?.effects.find((entry): entry is Extract<ActionEffect, { type: 'damage' }> => (
        entry.type === 'damage'
      ));
      if (damageEffect) {
        const result = calculateSkillDamage(enemy, battle.playerCombatant, damageEffect, false);
        if (result.evaded) {
          log.push(byLanguage(language, { en: `${enemy.name} uses ${ability.name} — you evaded!`, zh: `${enemy.name}使用${ability.name}，你闪避了！` }));
          events.push({ type: "evade", actorId: enemy.id, targetId: battle.playerCombatant.id, actionId: ability.id, text: log.at(-1)! });
        } else {
          battle.playerCombatant.hp = Math.max(0, battle.playerCombatant.hp - result.damage);
          const critText = result.crit ? byLanguage(language, { en: ' Critical!', zh: ' 暴击！' }) : '';
          log.push(byLanguage(language, { en: `${enemy.name} uses ${ability.name} for ${result.damage} damage!${critText} (${battle.playerCombatant.hp}/${battle.playerCombatant.maxHp} HP)`, zh: `${enemy.name}使用${ability.name}，对你造成 ${result.damage} 点伤害！${critText}（生命 ${battle.playerCombatant.hp}/${battle.playerCombatant.maxHp}）` }));
          events.push({ type: "damage", actorId: enemy.id, targetId: battle.playerCombatant.id, actionId: ability.id, amount: result.damage, critical: result.crit, text: log.at(-1)! });
        }
      }
    } else {
      // Basic attack
      const result = calculateDamage(enemy, battle.playerCombatant, false);
      if (result.evaded) {
        log.push(byLanguage(language, { en: `${enemy.name} attacks — you evaded!`, zh: `${enemy.name}发起攻击，你闪避了！` }));
        events.push({ type: "evade", actorId: enemy.id, targetId: battle.playerCombatant.id, actionId: "attack", text: log.at(-1)! });
      } else {
        battle.playerCombatant.hp = Math.max(0, battle.playerCombatant.hp - result.damage);
        const critText = result.crit ? byLanguage(language, { en: ' Critical!', zh: ' 暴击！' }) : '';
        log.push(byLanguage(language, { en: `${enemy.name} attacks you for ${result.damage} damage!${critText} (${battle.playerCombatant.hp}/${battle.playerCombatant.maxHp} HP)`, zh: `${enemy.name}攻击你，造成 ${result.damage} 点伤害！${critText}（生命 ${battle.playerCombatant.hp}/${battle.playerCombatant.maxHp}）` }));
        events.push({ type: "damage", actorId: enemy.id, targetId: battle.playerCombatant.id, actionId: "attack", amount: result.damage, critical: result.crit, text: log.at(-1)! });
      }
    }

    if (battle.playerCombatant.hp <= 0) {
      log.push(byLanguage(language, { en: 'You have been defeated!', zh: '你被击败了！' }));
      break;
    }
  }

  battle.turn += 1;
  battle.log.push(...log);
  return { logs: log, events };
}

// ============================================================================
// COOLDOWN MANAGEMENT
// ============================================================================

/**
 * Tick all cooldowns down by 1 at end of a full round.
 */
export function tickCooldowns(battle: BattleState): void {
  for (const key of Object.keys(battle.skillCooldowns)) {
    battle.skillCooldowns[key] -= 1;
    if (battle.skillCooldowns[key] <= 0) {
      delete battle.skillCooldowns[key];
    }
  }
}

// ============================================================================
// BATTLE STATE CHECKS
// ============================================================================

/**
 * Check if battle is over.
 */
export function isBattleOver(battle: BattleState): 'victory' | 'defeat' | 'ongoing' {
  if (battle.playerCombatant.hp <= 0) return 'defeat';
  if (battle.enemies.every((e) => e.hp <= 0)) return 'victory';
  return 'ongoing';
}

/**
 * Calculate rewards from defeated enemies and apply to save.
 * Returns description strings.
 */
export function calculateRewards(
  battle: BattleState,
  enemies: Enemy[],
  save: CoreSaveData,
  world: WorldMetadata,
): string[] {
  const results: string[] = [];
  let totalExp = 0;
  let totalGold = 0;

  for (const combatant of battle.enemies) {
    if (combatant.hp > 0) continue;
    const enemyData = enemies.find((e) => e.id === combatant.id);
    if (!enemyData) continue;

    totalExp += enemyData.experience;
    totalGold += enemyData.gold;

    // Drop rolls
    for (const drop of enemyData.drops) {
      if (Math.random() < drop.chance) {
        const granted = grantItem(world, save, drop.itemId, 1);
        if (!granted.success) {
          results.push(byLanguage(save.language, { en: `Drop skipped (${drop.itemId}): ${granted.failureReason ?? granted.errorCode}`, zh: `跳过掉落（${drop.itemId}）：${granted.failureReason ?? granted.errorCode}` }));
          continue;
        }
        const entry = save.inventory.find((candidate) => candidate.itemId === drop.itemId);
        results.push(byLanguage(save.language, { en: `Dropped: ${entry?.name ?? drop.itemId}${granted.pendingQuantity ? " (pending claim)" : ""}`, zh: `获得掉落：${entry?.name ?? drop.itemId}${granted.pendingQuantity ? "（待领取）" : ""}` }));
      }
    }
  }

  const experienceGrant = grantExperience(save, totalExp);
  save.player.gold += totalGold;
  results.unshift(byLanguage(save.language, { en: `+${totalExp} EXP, +${totalGold} Gold`, zh: `获得 ${totalExp} 经验、${totalGold} 金币` }));

  if (experienceGrant.levelGain > 0) {
    results.push(byLanguage(save.language, { en: `Level up! Now level ${experienceGrant.newLevel}. (HP+${experienceGrant.maxHpGain}, MP+${experienceGrant.maxMpGain})`, zh: `升级至 ${experienceGrant.newLevel} 级！（生命上限 +${experienceGrant.maxHpGain}，法力上限 +${experienceGrant.maxMpGain}）` }));
  }

  return results;
}
