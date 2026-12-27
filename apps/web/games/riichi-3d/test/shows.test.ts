import assert from "node:assert/strict";
import test from "node:test";
import { parseShow, type Show, type StageObject } from "../../../src/game-host/stage.ts";
import { Majiang } from "../../riichi/src/engine.ts";
import { setLanguage } from "../../riichi/src/language.ts";
import { Match } from "../../riichi/src/match.ts";
import type { Pacer } from "../../riichi/src/pacer.ts";
import { layTable } from "../src/layout.ts";
import { finalPanel, roundPanel, rulesPanel, Shows, welcome } from "../src/shows.ts";

const stage = {
  seats: [{ name: "a" }, { name: "b" }, { name: "c" }],
  pieces: new Set(["back", "riichi-stick", "dealer", ...["m", "p", "s"].flatMap((suit) => Array.from({ length: 10 }, (_, n) => `${suit}${n}`)), ...Array.from({ length: 7 }, (_, n) => `z${n + 1}`)]),
};
/** Throws where the page would end the game. */
const accept = (show: Show) => assert.deepEqual(parseShow({ type: "anify.game.show", v: 1, ...show }, stage), JSON.parse(JSON.stringify(show)));

/** Plays a whole match without waiting. The player takes every win and call when `eager`, and discards what was drawn. */
function play(seed: string, eager: boolean, waits?: string[]) {
  const shows = new Shows(), seen: Show[] = [];
  let next: (() => void) | undefined, finished = false;
  const keep = (show: Show) => { accept(show); seen.push(show); };
  const match = new Match({ after: (_: number, run: () => void) => { next = run; } } as Pacer, {
    onEvent: (entry, player) => { shows.hear(entry, player); keep(shows.table(match)); },
    onHand: () => keep(shows.table(match)),
    onRoundEnd: () => { keep(shows.table(match, { panel: roundPanel(match), choices: [] })); match.nextRound(); },
    onFinish: () => { keep(shows.table(match, { panel: finalPanel(match), choices: [] })); finished = true; },
  }, { seed });
  if (waits) Object.defineProperties(match.human, { hulepai: { get: () => waits }, furiten: { value: true } });
  match.play();
  while (!finished) {
    if (next) {
      const run = next;
      next = undefined;
      run();
      continue;
    }
    const { actions } = match;
    const action = eager ? actions.find(({ label }) => !["立直", "过", "Riichi", "Pass"].includes(label)) : actions.find(({ label }) => label === "过" || label === "Pass");
    if (action) match.act(action);
    else {
      const slot = match.slots.findLastIndex((_, at) => match.canDiscard(at));
      const { id } = seen.at(-1)!.objects.find((object) => "hand" in object && object.hand === slot)!;
      match.tap(shows.slotOf(id)!);
      assert.ok(seen.at(-1)!.objects.some((object) => object.id === id && "raised" in object));
      match.tap(slot);
    }
  }
  return seen;
}

for (const [seed, eager] of [["a", false], ["b", true], ["c", true], ["d", false], ["e", true]] as const) test(`a whole match shows every tile, moves it and gives nothing away (${seed})`, () => {
  const seen = play(seed, eager);
  let last = seen[0]!;
  for (const show of seen) {
    if (!show.panel && show.seats.every(({ say }) => !say || !["荣", "自摸", "Ron", "Tsumo"].includes(say))) {
      const standing = show.objects.filter((object) => "at" in object && object.turn![0] === 0);
      assert.ok(standing.every(({ piece }) => piece === "back"));
    }
    // Within one hand nothing is taken away, and at most a drawn tile, a new indicator and a stick appear at once.
    const now = new Set(show.objects.map(({ id }) => id)), gone = last.objects.filter(({ id }) => !now.has(id));
    if (gone.length === last.objects.length) assert.ok(show.objects.length <= 13 * 4 + 3, "only a new hand replaces everything");
    else {
      assert.deepEqual(gone, []);
      assert.ok(show.objects.length - last.objects.length <= 3);
    }
    last = show;
  }
});

/** The space that an object takes, as [low, high] on each axis. Every turn here is a multiple of 90 degrees. */
function space(object: StageObject): [number, number][] {
  assert.ok("at" in object);
  const [w, h, d] = { "riichi-stick": [0.13, 0.011, 0.0056], dealer: [0.046, 0.046, 0.009] }[object.piece] ?? [0.034 * 0.98, 0.0459 * 0.98, 0.0255 * 0.98];
  const [turnX, turnY, turnZ] = object.turn!;
  let size = turnZ ? [h!, w!, d!] : [w!, h!, d!];
  if (turnX) size = [size[0]!, size[2]!, size[1]!];
  if (turnY! % 180) size = [size[2]!, size[1]!, size[0]!];
  return object.at.map((middle, axis) => [middle - size[axis]! * (object.scale ?? 1) / 2, middle + size[axis]! * (object.scale ?? 1) / 2]);
}

for (const [name, melds, hand] of [
  ["four kans each", ["m111-1", "p2222", "s333+3", "z444=4"], "z5"], ["four calls each", ["m123-", "p222+", "s333=", "z444-"], "z5"],
  ["one kan each", ["m1111"], "m234567p234s5"], ["closed hands", [], "m1112345678999"],
] as const) for (const open of [false, true]) test(`nothing on a full table touches anything else: ${name}, ${open ? "open" : "hidden"}`, () => {
  const board = new Majiang.Board({ title: "", player: ["a", "b", "c", "d"], qijia: 0 });
  const count = 13 - 3 * melds.length;
  board.qipai({ zhuangfeng: 0, jushu: 0, changbang: 0, lizhibang: 0, defen: [25000, 25000, 25000, 25000], baopai: "m1", shoupai: Array(4).fill("_".repeat(13)) });
  board.shan.baopai = ["m1", "m2", "m3", "m4", "m5"];
  for (let l = 0; l < 4; l++) {
    board.shoupai[l] = Majiang.Shoupai.fromString([open ? hand : "_".repeat(count), ...melds].join(",") + (melds.length ? "" : "*"));
    // Every row holds a tile that lies across, which is more than one riichi can do.
    board.he[l]!._pai = Array.from({ length: 24 }, (_, at) => (at % 6 === 1 ? "p5*" : "p5"));
  }
  const placed = layTable(board).map((object) => ({ object, space: space(object) }));
  assert.ok(placed.length > 4 * 24 + 5);
  placed.forEach(({ object, space: a }, at) => {
    assert.ok([0, 2].every((axis) => Math.max(...a[axis]!.map(Math.abs)) < 0.525), `${JSON.stringify(object)} leaves the table`);
    assert.ok(a[1]![0] > -0.001, `${JSON.stringify(object)} is in the table`);
    for (const { object: other, space: b } of placed.slice(at + 1)) {
      assert.ok([0, 1, 2].some((axis) => a[axis]![0] >= b[axis]![1] - 1e-4 || b[axis]![0] >= a[axis]![1] - 1e-4), `${JSON.stringify(object)} touches ${JSON.stringify(other)}`);
    }
  });
});

test("in English no word of a match is left in Chinese, and every text fits the page", (t) => {
  setLanguage("en");
  t.after(() => setLanguage("zh"));
  const shows = new Shows();
  const texts = JSON.stringify([shows.empty(welcome(), []), shows.empty(rulesPanel(), []), ...["a", "b", "c", "e"].flatMap((seed) => play(seed, seed !== "a"))]);
  assert.doesNotMatch(texts, /[\u4e00-\u9fff，。：、「」【】]/);
  accept(shows.empty(welcome(), []));
  accept(shows.empty(rulesPanel(), []));
});

test("the result of a win names the whole hand and the indicators, as the flat game shows them", () => {
  const texts = ["a", "b", "c", "e"].flatMap((seed) => play(seed, seed !== "a")).flatMap(({ panel }) => (panel?.text?.includes("手牌：") ? [panel.text] : []));
  assert.ok(texts.length > 3);
  for (const text of texts) for (const win of text.split("\n\n")) {
    const [, hand, dora, ura] = win.split("\n");
    const tiles = hand!.match(/赤五[万筒索]|[一二三四五六七八九][万筒索]|[东南西北白发中](?= |｜|$)/g)!;
    // Fourteen tiles, and one more for each kan.
    assert.equal(tiles.length, 14 + (hand!.match(/杠/g)?.length ?? 0), hand);
    assert.match(dora!, /^宝牌指示：./);
    assert.equal(/^里宝牌指示：./.test(ura!), /立直/.test(win), win);
  }
});

test("the longest hint, with thirteen waits, fits the page in both languages", (t) => {
  t.after(() => setLanguage("zh"));
  const waits = ["m1", "m9", "p1", "p9", "s1", "s9", "z1", "z2", "z3", "z4", "z5", "z6", "z7"];
  for (const language of ["zh", "en"] as const) {
    setLanguage(language);
    const longest = Math.max(...play("b", false, waits).map(({ status }) => status.length));
    if (language === "en") assert.ok(longest > 80, String(longest));
  }
});

test("the panels before the first hand fit the page", () => {
  const shows = new Shows();
  for (const panel of [welcome(), rulesPanel()]) accept(shows.empty(panel, []));
  assert.doesNotMatch(rulesPanel().text!, /「出牌」|逐步回放/);
});
