import type { ActionResult, GameContext } from '../interfaces.ts';

/** The commands of one screen by action, so `show` of `map` answers `map.show`. */
export type Screen = Record<string, (ctx: GameContext, args: string[]) => ActionResult>;
