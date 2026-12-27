import type { Human } from "./engine.ts";
import { seatName, tileName } from "./names.ts";

/** The line above the hand: whose turn it is and what the player can do. */
export function prompt(human: Human, riichi = false, discard = "再按「出牌」") {
  const { options, model } = human;
  const waits = human.hulepai || [];
  // The library marks a seat furiten as soon as it offers a ron, for the case that the player passes.
  const furiten = human.furiten && !(options && !options.turn && options.hule);
  const hint = waits.length ? ` 听 ${waits.map(tileName).join("、")}${furiten ? "，振听中不能荣和" : ""}。` : "";
  if (!options) {
    const turn = model.lunban;
    return (turn < 0 ? "正在发牌。" : turn === human._menfeng ? "你已行动，等待其他人。" : `等待${seatName(model, turn)}。`) + hint;
  }
  if (options.turn) {
    const turn = riichi ? `立直：请选择亮起的牌，${discard}。`
      : options.hule ? "轮到你，可以和牌：按「自摸」就赢下这一局，也可以继续出牌。"
      : `轮到你出牌：选一张手牌，${discard}。`;
    return turn + hint;
  }
  const tile = `${seatName(model, options.from)}${model.lunban === options.from ? "打出" : ""} ${tileName(options.tile)}`;
  return `${tile}，${options.hule ? "可以和牌：按「荣和」就赢下这一局，或按「过」放弃。" : "是否回应？"}${hint}`;
}
