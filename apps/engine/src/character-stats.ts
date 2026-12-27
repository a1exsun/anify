import { expOfLevel, normalizeEquipmentStatName, numericStandards } from './balance/numeric-standards.ts';
import type { CoreSaveData } from './types.ts';
import type { SaveInventoryEntry, SaveItemStat } from './types/save.ts';

export interface PlayerCharacterStats {
  nextLevelExperience: number;
  levelProgress: number;
  effectiveMaxHp: number;
  effectiveMaxMp: number;
  attack: number;
  defense: number;
  speed: number;
  criticalChance: number;
  evasionChance: number;
  resistance: number;
}

interface EquippedStats {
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
function calcEquippedStats(equippedItemIds: string[], inventory: SaveInventoryEntry[]): EquippedStats {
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

export function calculatePlayerCharacterStats(game: CoreSaveData): PlayerCharacterStats {
  const equippedStats = calcEquippedStats(game.equippedItems, game.inventory);
  const formulas = numericStandards.formulas;
  const nextLevelExperience = expOfLevel(game.player.level + 1);

  return {
    nextLevelExperience,
    levelProgress: Math.min(100, Math.floor((game.player.exp / Math.max(1, nextLevelExperience)) * 100)),
    // Equipment may take away more than the player has.
    effectiveMaxHp: Math.max(1, game.player.maxHp + equippedStats.bonusHp),
    effectiveMaxMp: Math.max(0, game.player.maxMp + equippedStats.bonusMp),
    attack: formulas.playerAttackBase + game.player.level * formulas.playerAttackPerLevel + equippedStats.atk,
    defense: formulas.playerDefenseBase + game.player.level * formulas.playerDefensePerLevel + equippedStats.def,
    speed: formulas.playerSpeedBase + game.player.level * formulas.playerSpeedPerLevel + equippedStats.spd,
    criticalChance: equippedStats.critRate,
    evasionChance: equippedStats.evaRate,
    resistance: equippedStats.res,
  };
}

/** How much of a resource the player can have, with what the equipment adds. */
export function resourceMax(game: CoreSaveData, resource: 'hp' | 'mp' | 'sp'): number {
  if (resource === 'sp') return game.player.maxSp;
  const stats = calculatePlayerCharacterStats(game);
  return resource === 'hp' ? stats.effectiveMaxHp : stats.effectiveMaxMp;
}

/** Call it whenever the equipment changes, because health and mana go with what comes off, and some of it takes them away. */
export function capResources(game: CoreSaveData): void {
  for (const resource of ['hp', 'mp'] as const) game.player[resource] = Math.min(game.player[resource], resourceMax(game, resource));
  const fighter = game.battleState?.playerCombatant;
  if (!fighter) return;
  fighter.maxHp = Math.min(fighter.maxHp, resourceMax(game, 'hp'));
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
}
