import type { Human } from "./engine.ts";
import { say } from "./language.ts";
import { seatName, tileName } from "./names.ts";

/** The line above the hand: whose turn it is and what the player can do. */
export function prompt(human: Human, riichi = false, discard = say("再按「出牌」", "then press Discard")) {
  const { options, model } = human;
  const waits = human.hulepai || [];
  // The library marks a seat furiten as soon as it offers a ron, for the case that the player passes.
  const furiten = human.furiten && !(options && !options.turn && options.hule);
  const hint = waits.length ? say(` 听 ${waits.map(tileName).join("、")}${furiten ? "，振听中不能荣和" : ""}。`, ` Waits: ${waits.map(tileName).join(" ")}${furiten ? " (furiten, no ron)" : ""}`) : "";
  if (!options) {
    const turn = model.lunban;
    return (turn < 0 ? say("正在发牌。", "Dealing.") : turn === human._menfeng ? say("你已行动，等待其他人。", "Waiting for the others.")
      : say(`等待${seatName(model, turn)}。`, `Waiting for ${seatName(model, turn)}.`)) + hint;
  }
  if (options.turn) {
    const turn = riichi ? say(`立直：请选择亮起的牌，${discard}。`, `Riichi: pick a lit tile, ${discard}.`)
      : options.hule ? say("轮到你，可以和牌：按「自摸」就赢下这一局，也可以继续出牌。", "You can win: press Tsumo, or play on.")
      : say(`轮到你出牌：选一张手牌，${discard}。`, `Your turn: pick a tile, ${discard}.`);
    return turn + hint;
  }
  const from = seatName(model, options.from), tile = tileName(options.tile), discarded = model.lunban === options.from;
  return say(
    `${from}${discarded ? "打出" : ""} ${tile}，${options.hule ? "可以和牌：按「荣和」就赢下这一局，或按「过」放弃。" : "是否回应？"}`,
    `${from}${discarded ? " discards" : ":"} ${tile}. ${options.hule ? "Press Ron to win, or Pass." : "Call it?"}`,
  ) + hint;
}
