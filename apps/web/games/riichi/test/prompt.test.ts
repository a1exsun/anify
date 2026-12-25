import assert from "node:assert/strict";
import test from "node:test";
import type { Options, Reply } from "../src/engine.ts";
import { Human, Table } from "../src/engine.ts";
import { prompt } from "../src/prompt.ts";
import type { Spec } from "./helpers.ts";
import { Scripted, wall } from "./helpers.ts";

const JUNK: [string, string, string] = ["m147p258s369z1234", "m258p369s147z1235", "m369p147s258z1236"];

/** Plays one hand with the player as South and returns the line shown after every message. */
function lines(spec: Spec, decide: (options: Options) => Reply | false) {
  const shown: string[] = [];
  const human = new Human((message) => { if (!message.kaiju) shown.push(prompt(human)); });
  const table = new Table([new Scripted(), human, new Scripted(), new Scripted()], { seed: "fixed", qijia: 0, walls: [wall(spec)], names: ["东家", "你", "西家", "北家"] });
  while (table.step() || human.options) {
    const { options } = human;
    if (options) human.respond(decide(options) || (options.turn ? { dapai: options.dapai.at(-1)! } : {}));
  }
  return shown;
}

test("a ron on offer is not called furiten, and passing it is", () => {
  // South waits on s5/s8; West discards s8 and South lets it pass.
  const shown = lines({ hands: [JUNK[0], "m234678p345s6722", JUNK[1], JUNK[2]], draws: "z5z6s8z7" }, () => false);
  const offer = shown.findIndex((line) => line.includes("荣和」"));
  assert.equal(shown[offer], "西家打出 八索，可以和牌：按「荣和」就赢下这一局，或按「过」放弃。 听 五索、八索。");
  assert.equal(shown[offer + 1], "等待北家。 听 五索、八索，振听中不能荣和。");
});

test("a win by the player's own draw is named, together with the choice to play on", () => {
  // South waits on s5/s8, draws s8, plays on and then draws a tile that does not win.
  const shown = lines({ hands: [JUNK[0], "m234678p345s6722", JUNK[1], JUNK[2]], draws: "z5s8z6z7z6z7" }, () => false);
  const turns = shown.filter((line) => line.startsWith("轮到你"));
  assert.equal(turns[0], "轮到你，可以和牌：按「自摸」就赢下这一局，也可以继续出牌。");
  assert.match(turns[1]!, /^轮到你出牌：选一张手牌，再按「出牌」。/);
});
