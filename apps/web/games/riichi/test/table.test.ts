import assert from "node:assert/strict";
import test from "node:test";
import type { Message } from "@kobalab/majiang-core";
import type { Options, Reply } from "../src/engine.ts";
import { entryOf, isLegal } from "../src/engine.ts";
import type { Script } from "./helpers.ts";
import { playHand, won, yakuOf } from "./helpers.ts";

const JUNK: [string, string, string] = ["m147p258s369z1234", "m258p369s147z1235", "m369p147s258z1236"];
const typesOf = (log: Message[]) => log.map((e) => entryOf(e)[0]);
const hule = (event: Message | undefined) => event!.hule!;
const pingju = (event: Message | undefined) => event!.pingju!;

test("a complete hand without a yaku cannot win by ron, and riichi makes it legal", () => {
  // South waits on s7 with no yaku; West discards s7 right after South's first discard.
  const spec = { hands: [JUNK[0], "m234678p345s68z44", JUNK[1], JUNK[2]], draws: "z5z6s7" };
  const offers: boolean[] = [];
  const silent = playHand(spec, [, (o, seat) => { if (!o.turn && o.tile.startsWith("s7")) offers.push(o.hule); return won("ron")(o, seat); }]);
  assert.ok(offers.every((x) => !x));
  assert.ok(pingju(silent.events[0]));
  const riichi = playHand(spec, [, (o, seat) => won()(o, seat) || (o.turn && o.lizhi.length && { dapai: "z6_*" })]);
  assert.equal(hule(riichi.events[0]).l, 1);
  assert.equal(hule(riichi.events[0]).baojia, 2);
  assert.deepEqual(yakuOf(riichi.events[0]).slice(0, 2), ["ダブル立直", "一発"]);
});

test("own-discard furiten blocks ron but not tsumo", () => {
  // South waits on s5/s8 with tanyao and first discards s8 itself; West then discards s5.
  const spec = { hands: [JUNK[0], "m234678p345s6722", JUNK[1], JUNK[2]], draws: "z5s8s5z6z7s5" };
  const ronOffers: boolean[] = [];
  const r = playHand(spec, [, (o, seat) => {
    if (!o.turn) ronOffers.push(o.hule);
    if (o.turn && seat.he._pai.length === 0) return { dapai: "s8_" };
    return won()(o, seat);
  }]);
  assert.ok(ronOffers.every((x) => !x));
  assert.equal(hule(r.events[0]).l, 1);
  assert.equal(hule(r.events[0]).baojia, null, "won by tsumo");
});

test("passing a win is furiten until the next own discard", () => {
  // West and North discard s8 in turn; South skips the first and cannot take the second.
  const offered: [west: number, north: number, hule: boolean][] = [];
  const spec = { hands: [JUNK[0], "m234678p345s6722", JUNK[1], JUNK[2]], draws: "z5z6s8s8z7z7s8" };
  const r = playHand(spec, [, (o, seat) => {
    if (o.turn) return null;
    offered.push([seat.model.he[2]!._pai.length, seat.model.he[3]!._pai.length, o.hule]);
    return offered.filter((x) => x[2]).length > 1 && o.hule ? { hule: "-" } : {};
  }]);
  const wins = offered.filter((x) => x[2]).map((x) => x.slice(0, 2));
  assert.deepEqual(wins, [[1, 0], [2, 1]], "offered, blocked on the very next discard, then offered again");
  assert.equal(hule(r.events[0]).baojia, 2);
});

test("passing a win after riichi is furiten for the rest of the hand", () => {
  const offered: boolean[] = [];
  const spec = { hands: [JUNK[0], "m234678p345s6722", JUNK[1], JUNK[2]], draws: "z5z6s8z7z7z6s8" };
  playHand(spec, [, (o) => {
    if (!o.turn) { offered.push(o.hule); return {}; }
    return o.lizhi.length ? { dapai: "z6_*" } : null;
  }]);
  assert.equal(offered.filter(Boolean).length, 1);
});

test("ron beats pon, and pon beats chi", () => {
  // East discards s5: South can chi, West can pon, North can win.
  const spec = { hands: ["m147p258s369z1234", "m258p369s467z1235", "m369p147s55z12366", "m234567p345s46z77"], draws: "s5" };
  const call = (kind: "chi" | "peng"): Script => (o) => (!o.turn && o[kind].length ? { fulou: o[kind][0] } : null);
  const riichiless = playHand(spec, [, call("chi"), call("peng"), won()]);
  assert.equal(typesOf(riichiless.log)[3], "fulou");
  assert.equal(riichiless.log[3]!.fulou!.l, 2, "pon wins over chi; North has no yaku so cannot win");
  const tanyao = { ...spec, hands: [...spec.hands.slice(0, 3), "m234567p345s4622"] };
  const r = playHand(tanyao, [, call("chi"), call("peng"), won()]);
  assert.deepEqual(typesOf(r.log), ["qipai", "zimo", "dapai", "hule"]);
  assert.equal(hule(r.events[0]).l, 3);
  const onlyChi = playHand(spec, [, call("chi")]);
  assert.equal(onlyChi.log[3]!.fulou!.l, 1);
});

test("swap-calling is forbidden after chi", () => {
  let allowed: string[] | undefined;
  playHand({ hands: ["m147p258s369z1234", "m258p369s4567z123", "m369p147s18z12366", JUNK[2]], draws: "s3" }, [, (o) => {
    if (!o.turn && o.chi.includes("s3-45")) return { fulou: "s3-45" };
    if (o.turn && !allowed) allowed = o.dapai;
    return null;
  }]);
  assert.ok(allowed && !allowed.includes("s3") && !allowed.includes("s6"), String(allowed));
  assert.ok(allowed.includes("s7"));
});

test("two winners share one discard; three winners abort the hand", () => {
  const wait = (pair: string) => `m234567p345s46${pair}`;
  const two = playHand({ hands: [JUNK[0], wait("p22"), wait("s22"), JUNK[2]], draws: "s5" }, [, won(), won(), won()]);
  assert.deepEqual(two.events.map((e) => hule(e).l), [1, 2]);
  assert.equal(two.result.dealerStays, false);
  const three = playHand({ hands: ["m19p19s19z1234567", wait("p22"), wait("s22"), wait("p88")], draws: "s5" },
    [(o) => o.turn && { dapai: "s5_" }, won(), won(), won()]);
  assert.equal(pingju(three.events[0]).name, "三家和");
  assert.deepEqual(three.result.defen, [25000, 25000, 25000, 25000]);
  assert.equal(three.result.changbang, 1);
});

test("riichi stick: not paid when the declaration is ronned, otherwise left on the table", () => {
  const spec = { hands: [JUNK[0], "m234678p345s68z44", JUNK[1], "m234567p345s4688"], draws: "z5s5" };
  const declare: Script = (o) => o.turn && o.lizhi.length && { dapai: "s5_*" };
  const ronned = playHand(spec, [, declare, , won()]);
  assert.equal(hule(ronned.events[0]).l, 3);
  assert.equal(ronned.result.defen[1], 25000 - hule(ronned.events[0]).defen);
  assert.equal(ronned.result.lizhibang, 0);
  const passed = playHand(spec, [, declare]);
  assert.equal(passed.result.lizhibang, 1);
  assert.equal(passed.result.defen[1], 24000 + pingju(passed.events[0]).fenpei[1]!);
});

const tenpai = "m234678p345s68z44";
test("exhaustive draw: noten payments, dealer repeat and rotation", () => {
  const pass: Script = (o) => (o.turn ? null : {});
  const noten = playHand({ hands: [JUNK[0], tenpai, JUNK[1], JUNK[2]] }, [pass, pass, pass, pass]);
  const draw = pingju(noten.events[0]);
  assert.equal(draw.name, "荒牌平局");
  assert.deepEqual(draw.fenpei, [-1000, 3000, -1000, -1000]);
  assert.equal(noten.result.dealerStays, false);
  assert.equal(noten.result.changbang, 1);
  noten.table.nextRound();
  while (noten.table._dealt < 2) noten.table.step();
  assert.deepEqual([noten.table.model.jushu, noten.table.model.changbang, noten.table.model.player_id[0]], [1, 1, 1]);

  const dealer = playHand({ hands: [tenpai, JUNK[0], JUNK[1], JUNK[2]] }, [pass, pass, pass, pass]);
  assert.deepEqual(pingju(dealer.events[0]).fenpei, [3000, -1000, -1000, -1000]);
  assert.equal(dealer.result.dealerStays, true);
  dealer.table.nextRound();
  while (dealer.table._dealt < 2) dealer.table.step();
  assert.deepEqual([dealer.table.model.jushu, dealer.table.model.changbang, dealer.table.model.player_id[0]], [0, 1, 0]);
});

test("dealer win repeats with a counter; another seat's win clears it", () => {
  const spec = { hands: ["m234678p345s6722", JUNK[0], JUNK[1], JUNK[2]], draws: "s8" };
  const r = playHand(spec, [won()], { changbang: 2, lizhibang: 1, defen: [24000, 25000, 25000, 25000] });
  assert.equal(hule(r.events[0]).l, 0);
  assert.ok(yakuOf(r.events[0]).includes("天和"));
  assert.deepEqual([r.result.changbang, r.result.lizhibang, r.result.dealerStays], [3, 0, true]);
  assert.equal(hule(r.events[0]).fenpei[0], 48000 + 600 + 1000);
});

test("nine terminals, four winds and four riichi abort with a dealer repeat", () => {
  const nine = playHand({ hands: ["m19p19s19z1234m258", "m147p258s369z5556", "m258p369s147z5677", "m369p147s258z6677"] },
    [(o) => o.turn && o.daopai && { daopai: "-" }]);
  assert.equal(pingju(nine.events[0]).name, "九種九牌");
  const wind: Script = (o, seat) => o.turn && seat.he._pai.length === 0 && { dapai: o.dapai.find((p) => p.startsWith("z1")) };
  const winds = playHand({ hands: ["m147p258s369z1567", "m258p369s147z1567", "m369p147s258z1567", "m147p258s369z1567"] }, [wind, wind, wind, wind]);
  assert.equal(pingju(winds.events[0]).name, "四風連打");
  const riichi: Script = (o) => o.turn && o.lizhi.length && { dapai: `${o.lizhi[o.lizhi.length - 1]}*` };
  const four = playHand({ hands: ["m234678p23467s22", "m234678p23467s33", "m234678p23467s44", "m234678p23467s88"], draws: "z5z6z7z5" }, [riichi, riichi, riichi, riichi]);
  assert.equal(pingju(four.events[0]).name, "四家立直");
  for (const r of [nine, winds, four]) assert.deepEqual([r.result.dealerStays, r.result.changbang], [true, 1]);
  assert.equal(four.result.lizhibang, 4);
});

test("kan: new indicator timing, dead-wall draw and robbing an added kan", () => {
  const closed = playHand({ hands: ["m1111234p345s678", JUNK[2], JUNK[1], "m369p147s258z1236"], draws: "z5", dead: { 0: "z5" } },
    [(o, seat) => won()(o, seat) || (o.gang && o.gang[0] && o.turn && { gang: o.gang[0] })]);
  assert.deepEqual(typesOf(closed.log).slice(1, 6), ["zimo", "gang", "gangzimo", "kaigang", "hule"]);
  assert.ok(yakuOf(closed.events[0]).includes("嶺上開花"));

  // South has no yaku until it calls the kan and wins on the replacement tile.
  const open = playHand({ hands: [JUNK[0], "m111p345678s78z44", JUNK[1], JUNK[2]], draws: "z5", dead: { 0: "s9" } },
    [(o) => o.turn && { dapai: "m1" }, (o, seat) => won()(o, seat) || (!o.turn && o.gang.length && { fulou: o.gang[0] })]);
  assert.deepEqual(typesOf(open.log).slice(3, 5), ["fulou", "gangzimo"]);
  assert.equal(yakuOf(open.events[0])[0], "嶺上開花");

  // East pons West's s5 and later adds the red five, which completes North's otherwise yakuless hand.
  const spec = { hands: ["m147p258s55z12346", "m258p369s147z1235", "m369p147s289z1236", "m234678p345s46z77"], draws: "z4z5s5z6z6z7s0" };
  const robbed = playHand(spec, [(o) => {
    if (!o.turn && o.peng.length && o.tile.startsWith("s5")) return { fulou: o.peng[0] };
    return o.turn && o.gang.length ? { gang: o.gang[0] } : null;
  }, , , won("ron")]);
  assert.ok(typesOf(robbed.log).includes("gang"), typesOf(robbed.log).join());
  const win = hule(robbed.events[0]);
  assert.ok(win && win.l === 3 && yakuOf(robbed.events[0]).includes("槍槓"));
});

test("illegal replies are rejected before they reach the engine", () => {
  const options: Options = { turn: true, hule: false, lizhi: ["m1"], gang: [], daopai: false, dapai: ["m1", "z5_"] };
  assert.ok(isLegal(options, { dapai: "m1*" }) && isLegal(options, { dapai: "z5_" }));
  const illegal: Reply[] = [{}, { hule: "-" }, { dapai: "z5_*" }, { dapai: "m9" }, { gang: "m1111" }, { fulou: "m1-23" }];
  for (const bad of illegal) assert.equal(isLegal(options, bad), false);
  assert.equal(isLegal(null, {}), false);
});
