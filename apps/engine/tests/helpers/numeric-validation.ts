import { isWithinRange, numericStandards } from '../../src/balance/numeric-standards.ts';
import type { CoreSaveData } from '../../src/types.ts';

export function validateNumericSaveState(save: CoreSaveData) {
  const issues: Array<{ path: string }> = [];
  const player = save.player;
  const ranges = numericStandards.ranges.player;
  const check = (path: string, value: number, range: { min: number; max: number }) => {
    if (!isWithinRange(value, range)) issues.push({ path });
  };

  check('save.player.level', player.level, ranges.level);
  check('save.player.exp', player.exp, ranges.exp);
  check('save.player.maxHp', player.maxHp, ranges.hp);
  check('save.player.hp', player.hp, { ...ranges.hp, max: player.maxHp });
  check('save.player.maxMp', player.maxMp, ranges.mp);
  check('save.player.mp', player.mp, { ...ranges.mp, max: player.maxMp });
  check('save.player.maxSp', player.maxSp, ranges.sp);
  check('save.player.sp', player.sp, { ...ranges.sp, max: player.maxSp });
  check('save.player.gold', player.gold, ranges.gold);
  check('save.player.gem', player.gem, ranges.gem);

  return { issues };
}
