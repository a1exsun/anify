import type { SavePlayerStats } from '../types/save.ts';

const canonicalStats = ['ATK', 'DEF', 'HP', 'MP', 'SPD', 'CRIT', 'EVA', 'RES'] as const;

export const numericStandards = {
  playerDefaults: {
    level: 1,
    exp: 0,
    hp: 100,
    maxHp: 100,
    mp: 50,
    maxMp: 50,
    sp: 30,
    maxSp: 30,
    gold: 500,
    gem: 10,
  } satisfies SavePlayerStats,
  formulas: {
    playerAttackBase: 12,
    playerAttackPerLevel: 4,
    playerDefenseBase: 5,
    playerDefensePerLevel: 2,
    playerSpeedBase: 10,
    playerSpeedPerLevel: 1,
    basicDamageVariance: 0.2,
    actionDamageVariance: 0.1,
    critMultiplier: 1.5,
    sellRatio: 0.5,
    defaultSellPrice: 10,
    levelUpHpGain: 10,
    levelUpMpGain: 5,
    levelExpStep: 100,
    levelSuppression: {
      severeGap: 10,
      majorGap: 5,
      playerSevereMultiplier: 0.4,
      enemySevereMultiplier: 2.0,
      playerMajorMultiplier: 0.8,
      enemyMajorMultiplier: 1.3,
      playerOverlevelMultiplier: 1.5,
      enemyOverlevelMultiplier: 0.7,
    },
  },
  ranges: {
    player: {
      level: { min: 1, max: 100 },
      exp: { min: 0, max: 999999 },
      gold: { min: 0, max: 9999999 },
    },
  },
} as const;

type NormalizedEquipmentStatName = (typeof canonicalStats)[number];

export function normalizeEquipmentStatName(name: string): NormalizedEquipmentStatName | null {
  return canonicalStats.find((stat) => stat === name) ?? null;
}

export function levelFromExp(exp: number): number {
  return Math.floor(exp / numericStandards.formulas.levelExpStep) + 1;
}
