import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { MAX_RECORDED_ROUNDS, Majiang } from "../src/engine.ts";
import { setLanguage } from "../src/language.ts";
import { describe, Match, playerNames } from "../src/match.ts";
import type { Pacer } from "../src/pacer.ts";
import { PAGE_EN } from "../src/page.ts";
import { RULES_EN } from "../src/rules.ts";

const CHINESE = /[\u4e00-\u9fff，。：、「」【】（）]/;

test("every word of the page has its English", () => {
  const html = fs.readFileSync(new URL("../static/index.html", import.meta.url), "utf8");
  const words = [...html.matchAll(/>([^<]+)<|aria-label="([^"]+)"/g)].map((found) => (found[1] ?? found[2]!).trim()).filter((text) => CHINESE.test(text));
  assert.deepEqual([...new Set(words)].sort(), Object.keys(PAGE_EN).sort());
  assert.doesNotMatch(JSON.stringify([Object.values(PAGE_EN), RULES_EN]), CHINESE);
  assert.ok(RULES_EN.every(([, items]) => items.length));
  assert.ok(JSON.stringify(RULES_EN).includes(`last ${MAX_RECORDED_ROUNDS} hands`));
});

test("the log speaks English of the player and of the others", (t) => {
  setLanguage("en");
  t.after(() => setLanguage("zh"));
  const board = new Majiang.Board({ title: "", player: playerNames(), qijia: 0 });
  board.qipai({ zhuangfeng: 0, jushu: 0, changbang: 0, lizhibang: 0, defen: [25000, 25000, 25000, 25000], baopai: "z1", shoupai: ["", "", "", ""] });
  const win = { shoupai: "", fu: 30, fanshu: 1, defen: 1000, hupai: [], fenpei: [] };
  assert.deepEqual([
    describe(board, ["dapai", { l: 0, p: "m5_" }]), describe(board, ["dapai", { l: 1, p: "p0*" }]), describe(board, ["fulou", { l: 1, m: "m12-3" }]),
    describe(board, ["gangzimo", { l: 0, p: "z7" }]), describe(board, ["hule", { l: 1, baojia: 0, ...win } as never]), describe(board, ["hule", { l: 0, baojia: null, ...win } as never]),
  ], [
    "You discard 5m as drawn", "Tingzhu discards red 5p, riichi", "Tingzhu calls chi 1m 2m 3m",
    "You draw Red after a kan", "Tingzhu wins by ron from you", "You win by tsumo",
  ]);
});

test("a match in English leaves no Chinese in its log", (t) => {
  setLanguage("en");
  t.after(() => setLanguage("zh"));
  const queue: (() => void)[] = [], log: string[] = [];
  let over = false;
  const match: Match = new Match({ after: (_: number, run: () => void) => queue.push(run) } as unknown as Pacer, {
    onEvent: (entry) => log.push(describe(match.human.model, entry)),
    onHand() {}, onRoundEnd: () => queue.push(() => match.nextRound()), onFinish: () => { over = true; },
  }, { seed: "english" });
  match.play();
  while (!over) {
    const next = queue.shift();
    if (next) next();
    else if (match.choosing) { match.selected = match.slots.findLastIndex((_, at) => match.canDiscard(at)); match.discard(); }
    else match.act(match.actions.at(-1)!);
  }
  assert.ok(log.length > 100);
  assert.doesNotMatch(log.join("\n"), CHINESE);
});
