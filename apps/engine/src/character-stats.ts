import { numericStandards } from './balance/numeric-standards.ts';
import { calcEquippedStats } from './combat-engine.ts';
import type { CoreSaveData } from './types.ts';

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

export function calculatePlayerCharacterStats(game: CoreSaveData): PlayerCharacterStats {
  const equippedStats = calcEquippedStats(game.equippedItems ?? [], game.inventory);
  const formulas = numericStandards.formulas;
  const nextLevelExperience = game.player.level * formulas.levelExpStep;

  return {
    nextLevelExperience,
    levelProgress: Math.min(100, Math.floor((game.player.exp / Math.max(1, nextLevelExperience)) * 100)),
    effectiveMaxHp: game.player.maxHp + equippedStats.bonusHp,
    effectiveMaxMp: game.player.maxMp + equippedStats.bonusMp,
    attack: formulas.playerAttackBase + game.player.level * formulas.playerAttackPerLevel + equippedStats.atk,
    defense: formulas.playerDefenseBase + game.player.level * formulas.playerDefensePerLevel + equippedStats.def,
    speed: formulas.playerSpeedBase + game.player.level * formulas.playerSpeedPerLevel + equippedStats.spd,
    criticalChance: equippedStats.critRate,
    evasionChance: equippedStats.evaRate,
    resistance: equippedStats.res,
  };
}
