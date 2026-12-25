import type { SavePlayerStats } from '../types/save.ts';

type NumericRange = {
  min: number;
  max: number;
  step: number;
};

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
  equipment: {
    canonicalStats: [...canonicalStats],
    statValue: {
      min: 0,
      max: 999,
      step: 1,
    } satisfies NumericRange,
  },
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
      level: { min: 1, max: 100, step: 1 } satisfies NumericRange,
      exp: { min: 0, max: 999999, step: 1 } satisfies NumericRange,
      hp: { min: 1, max: 99999, step: 1 } satisfies NumericRange,
      mp: { min: 0, max: 99999, step: 1 } satisfies NumericRange,
      sp: { min: 0, max: 99999, step: 1 } satisfies NumericRange,
      gold: { min: 0, max: 9999999, step: 1 } satisfies NumericRange,
      gem: { min: 0, max: 999999, step: 1 } satisfies NumericRange,
    },
    enemy: {
      level: { min: 1, max: 100, step: 1 } satisfies NumericRange,
      health: { min: 1, max: 99999, step: 1 } satisfies NumericRange,
      experience: { min: 0, max: 999999, step: 1 } satisfies NumericRange,
      gold: { min: 0, max: 999999, step: 1 } satisfies NumericRange,
    },
    quest: {
      level: { min: 1, max: 100, step: 1 } satisfies NumericRange,
      rewardAmount: { min: 1, max: 999999, step: 1 } satisfies NumericRange,
    },
    item: {
      price: { min: 1, max: 999999, step: 1 } satisfies NumericRange,
    },
    action: {
      damage: { min: 1, max: 9999, step: 1 } satisfies NumericRange,
      heal: { min: 1, max: 9999, step: 1 } satisfies NumericRange,
      manaCost: { min: 0, max: 999, step: 1 } satisfies NumericRange,
      cooldownTurns: { min: 0, max: 99, step: 1 } satisfies NumericRange,
    },
  },
  studioMirror: {
    weaponAttack: { min: 1, max: 999, step: 1 } satisfies NumericRange,
    itemData: {
      hpHeal: { min: 1, max: 9999, step: 1 } satisfies NumericRange,
      mpHeal: { min: 1, max: 9999, step: 1 } satisfies NumericRange,
      damage: { min: 1, max: 9999, step: 1 } satisfies NumericRange,
      price: { min: 1, max: 999999, step: 1 } satisfies NumericRange,
      statValue: { min: 0, max: 999, step: 1 } satisfies NumericRange,
    },
    ability: {
      cooldown: { min: 0, max: 99, step: 1 } satisfies NumericRange,
      manaCost: { min: 0, max: 999, step: 1 } satisfies NumericRange,
    },
    quest: {
      level: { min: 1, max: 100, step: 1 } satisfies NumericRange,
    },
  },
} as const;

type NormalizedEquipmentStatName = (typeof canonicalStats)[number];

export function normalizeEquipmentStatName(name: string): NormalizedEquipmentStatName | null {
  return canonicalStats.find((stat) => stat === name) ?? null;
}

export function isWithinRange(value: number, range: NumericRange): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}

export function levelFromExp(exp: number): number {
  return Math.floor(exp / numericStandards.formulas.levelExpStep) + 1;
}
