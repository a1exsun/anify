import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import type { Score } from "@kobalab/majiang-core";
import { Majiang, RULE } from "../src/engine.ts";
import { DRAWS, limitName, YAKU, yakuName } from "../src/names.ts";

function score(hand: string, ron: string | null, param = {}) {
  return Majiang.Util.hule(Majiang.Shoupai.fromString(hand), ron || null, Majiang.Util.hule_param({ rule: RULE, ...param }))!;
}
const names = (r: Score) => r.hupai!.map((h) => h.name);

test("special shapes and limit hands", () => {
  const cases: [hand: string, ron: string | null, yaku: string | null, times?: number][] = [
    ["m119p19s19z123456z7", null, "国士無双", 1],
    ["m19p19s19z1234567m1", null, "国士無双十三面", 2],
    ["m1112345678999m5", null, "純正九蓮宝燈", 2],
    ["m1123456789995m1", null, "九蓮宝燈", 1],
    ["m111p222s333z111z2", "z2+", "四暗刻単騎", 2],
    ["m111p222s333z11z22", "z2+", null],
    ["z555666777m23p11", "m1+", "大三元", 1],
    ["z111222333444m1", "m1+", "大四喜", 2],
    ["z111222333m123z44", null, "小四喜", 1],
    ["s22334466888z66", "z6+", "緑一色", 1],
    ["m111999p111999s1", "s1+", "清老頭", 1],
  ];
  for (const [hand, ron, yaku, times] of cases) {
    const r = score(hand, ron);
    if (!yaku) assert.ok(!names(r).some((n) => n.startsWith("四暗刻")), hand);
    else {
      assert.ok(names(r).includes(yaku), `${hand}: ${names(r)}`);
      assert.ok(r.damanguan! >= times!, hand);
    }
  }
});

test("seven pairs is 25 fu, and two identical runs twice outrank it", () => {
  const pairs = score("m1122p3344s5566z1", "z1+");
  assert.deepEqual([pairs.fu, pairs.fanshu, names(pairs)], [25, 2, ["七対子"]]);
  assert.ok(names(score("m112233p445566z1", "z1+")).includes("二盃口"));
});

test("fu and points match the published table", () => {
  const all = (r: Score) => [r.fu, r.fanshu, r.defen];
  assert.deepEqual(all(score("m234567p34s23477p5", null, { lizhi: 1 })), [20, 4, 5200], "pinfu tsumo tanyao riichi");
  assert.deepEqual(all(score("m234567p34s23477", "p5+", { lizhi: 1 })), [30, 3, 3900]);
  assert.deepEqual(all(score("m234567p34s23477", "p5+", { lizhi: 1, yifa: true })), [30, 4, 7700], "no rounding up to mangan");
  assert.deepEqual(all(score("m234567p34s23477", "p5+", { lizhi: 1, menfeng: 0 })), [30, 3, 5800], "dealer");
  assert.equal(score("m123456789z11p34", "p5+", { lizhi: 1, menfeng: 0, zhuangfeng: 0 }).fu, 40, "double wind pair is 4 fu");
});

test("counters, riichi sticks and tsumo payments", () => {
  const ron = score("m234567p34s23477", "p5+", { lizhi: 1, changbang: 2, lizhibang: 3 });
  assert.deepEqual(ron.fenpei, [0, 3900 + 600 + 3000, -4500, 0]);
  const tsumo = score("m234567p34s23477p5", null, { lizhi: 1, changbang: 1 });
  assert.deepEqual(tsumo.fenpei, [-2700, 5500, -1400, -1400]);
});

test("responsibility payment for the third dragon meld", () => {
  const tsumo = score("m23p11m1,z555+,z666=,z777-", null);
  assert.ok(names(tsumo).includes("大三元"));
  assert.deepEqual(tsumo.fenpei, [-32000, 32000, 0, 0], "the feeder pays for everyone");
});

test("dora count but are not a yaku", () => {
  const none = score("m234p345s67z22,m678-", "s8+", { baopai: ["z1"] });
  assert.equal(none.hupai, undefined);
  const red = score("m34p345s678z55,s222+", "m0+", { baopai: ["m4"] });
  assert.equal(red.hupai, undefined);
  const riichi = score("m234p340s67z22s345", "s8+", { lizhi: 1, baopai: ["z1"], fubaopai: ["s7"] });
  assert.deepEqual(riichi.hupai!.map((h) => [h.name, h.fanshu]), [["立直", 1], ["ドラ", 2], ["赤ドラ", 1], ["裏ドラ", 1]]);
});

test("limit names", () => {
  const limit = (fanshu: number, fu: number) => limitName({ fanshu, fu });
  assert.deepEqual([limit(4, 30), limit(4, 40), limit(3, 70), limit(5, 30), limit(6, 30), limit(8, 30), limit(11, 30), limit(13, 30)],
    ["", "满贯", "满贯", "满贯", "跳满", "倍满", "三倍满", "累计役满"]);
  assert.equal(limitName({ damanguan: 2 }), "二倍役满");
});

test("every yaku and draw name the library can emit has a Chinese name", () => {
  const read = (f: string) => fs.readFileSync(new URL(f, import.meta.resolve("@kobalab/majiang-core")), "utf8");
  const yaku = [...read("hule.js").matchAll(/name: '([^']+)'/g)].map((m) => m[1]!).filter((n) => !/風 $/.test(n));
  assert.ok(yaku.length > 45);
  for (const n of yaku) assert.ok(YAKU[n], n);
  assert.equal(yakuName("場風 東"), "场风 东");
  const draws = [...read("game.js").matchAll(/pingju\('([^']+)'/g)].map((m) => m[1]!);
  for (const n of [...draws, "荒牌平局", "流し満貫"]) assert.ok(DRAWS[n], n);
});
