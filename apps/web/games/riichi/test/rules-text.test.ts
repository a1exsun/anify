import assert from "node:assert/strict";
import test from "node:test";
import { MAX_RECORDED_ROUNDS, RULE } from "../src/engine.ts";
import RULES, { RULES_EN } from "../src/rules.ts";

const text = JSON.stringify(RULES);

test("the rules page describes the configured rules", () => {
  const facts: Record<string, [value: unknown, phrase: string]> = {
    "配給原点": [25000, "每人 25000 点起"], "場数": [1, "东风战共四局"], "延長戦方式": [0, "没有延长赛"],
    "連荘方式": [2, "庄家和牌或流局时听牌则连庄"], "最大同時和了数": [2, "两家可以同时荣和"], "トビ終了あり": [true, "低于 0 时立即终局"],
    "オーラス止めあり": [true, "已是第一且不低于 30000 点"], "クイタンあり": [true, "采用食断"], "喰い替え許可レベル": [0, "禁止食替"],
    "連風牌は2符": [false, "连风对子计 4 符"], "切り上げ満貫あり": [false, "没有切上满贯"], "役満パオあり": [true, "包牌责任"],
    "途中流局あり": [true, "中途流局：九种九牌"], "流し満貫あり": [true, "流局满贯"], "リーチ後暗槓許可レベル": [2, "不改变听牌种类时才能暗杠"],
    "カンドラ後乗せ": [true, "明杠和加杠在打出下一张牌"], "ツモ番なしリーチあり": [false, "牌山至少剩 4 张"], "ダブル役満あり": [true, "两倍役满"],
  };
  for (const [key, [value, phrase]] of Object.entries(facts)) {
    assert.equal(RULE[key], value, key);
    assert.ok(text.includes(phrase), phrase);
  }
  assert.ok(text.includes(`最近 ${MAX_RECORDED_ROUNDS} 局`));
});

test("the rules page says that a second press on the chosen tile discards it", () => {
  assert.ok(text.includes("再点一下已选中的牌会直接打出"));
});

test("the English rules have the same sections and the same facts", () => {
  assert.equal(RULES_EN.length, RULES.length);
  const english = JSON.stringify(RULES_EN);
  for (const phrase of [
    "starts with 25000 points", "match of four hands", "without extra hands", "after a draw while waiting", "Two players can win on one discard", "falls below 0", "closest to the first dealer ranks higher", "first place also takes the rest",
    "leads with 30000 or more", "Tanyao counts with open sets", "may not discard the same tile", "double wind is 4 fu", "is not rounded up", "pays for it",
    "nine terminals", "nagashi mangan", "only if the waits stay the same", "other kans at the next discard", "4 tiles left in the wall", "are double",
  ]) assert.ok(english.includes(phrase), phrase);
});
