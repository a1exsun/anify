import assert from "node:assert/strict";
import test from "node:test";
import type { Callback, Message, Reply } from "@kobalab/majiang-core";
import { Cpu } from "../src/ai.ts";
import type { MatchRecord, Options } from "../src/engine.ts";
import { boardAt, entryOf, Human, isLegal, MAX_RECORDED_ROUNDS, replayRound, RULE, shuffledWall, Table } from "../src/engine.ts";
import { Scripted } from "./helpers.ts";

/** Computer seat that also proves each decision was one of the legal options. */
class CheckedCpu extends Cpu {
  decide(options: Options) {
    const reply = super.decide(options);
    assert.ok(isLegal(options, reply), JSON.stringify([options, reply]));
    return reply;
  }
}

function playMatch(seed: string, players: Cpu[] = [0, 1, 2, 3].map(() => new CheckedCpu())) {
  const table = new Table(players, { seed });
  const logs: string[] = [];
  for (;;) {
    if (table.step()) continue;
    if (!table.roundEnded) break;
    logs.push(JSON.stringify(table._paipu.log[0]));
    table.nextRound();
  }
  return { table, logs };
}

const total = (points: number[]) => points.reduce((a, b) => a + b);

test("24 seeded matches finish, conserve points and replay exactly from serialised records", () => {
  for (let i = 0; i < 24; i++) {
    const { table, logs } = playMatch(`match-${i}`);
    assert.ok(table.finished);
    const record = JSON.parse(JSON.stringify(table.record())) as MatchRecord;
    assert.equal(record.rounds.length, logs.length);
    record.rounds.forEach((round, n) => {
      assert.equal(JSON.stringify(replayRound(record, n)), logs[n], `match ${i} hand ${n}`);
      assert.equal(total(round.start.defen) + round.start.lizhibang * 1000, 100000);
      assert.equal(total(round.result.defen) + round.result.lizhibang * 1000, 100000);
      assert.equal(round.start.zhuangfeng, 0, "East round only");
      assert.deepEqual([...round.wall].sort(), [...shuffledWall("any")].sort());
      const next = record.rounds[n + 1];
      if (!next) return;
      assert.deepEqual(next.start.defen, round.result.defen);
      assert.equal(next.start.changbang, round.result.changbang);
      assert.equal(next.start.jushu, round.start.jushu + (round.result.dealerStays ? 0 : 1));
    });
    assert.equal(total(record.final!.defen), 100000);
    assert.deepEqual([...record.final!.rank].sort(), [1, 2, 3, 4]);
    assert.ok(Math.abs(total(record.final!.point.map(Number))) < 0.01);
    const last = record.rounds[record.rounds.length - 1]!;
    assert.ok(last.start.jushu === 3 || last.result.defen.some((d) => d < 0), "ends after East 4 or on a negative score");
  }
});

test("the same seed gives the same match; another seed does not", () => {
  const [a, b, c] = ["same", "same", "other"].map((s) => JSON.stringify(playMatch(s).table.record()));
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("a tampered or foreign record is refused", () => {
  const record = playMatch("tamper").table.record();
  const edited = JSON.parse(JSON.stringify(record)) as MatchRecord;
  edited.rounds[0]!.result.defen[0]! += 100;
  assert.throws(() => replayRound(edited, 0), /does not match/);
  assert.throws(() => replayRound({ ...record, version: 2 }, 0), /Unsupported/);
  assert.throws(() => replayRound({ ...record, rule: { ...RULE, "場数": 2 } }, 0), /Unsupported/);
});

test("stepping through a replay ends on the recorded hands", () => {
  const record = playMatch("steps").table.record();
  const log = replayRound(record, 0);
  for (let n = 1; n <= log.length; n++) {
    const board = boardAt(record, log, n);
    const held = board.shoupai.reduce((sum, h) => sum + total((["m", "p", "s", "z"] as const).map((s) => total(h._bingpai[s].slice(1)))), 0);
    assert.ok(held > 0 && board.shoupai.every((h) => h._bingpai._ === 0), "open hands throughout");
  }
});

test("a live match exposes neither the seed nor the current hand", () => {
  const table = new Table([0, 1, 2, 3].map(() => new Cpu()), { seed: "secret-seed" });
  for (let i = 0; i < 40; i++) table.step();
  assert.deepEqual([table.record().rounds, table.record().seed, table.record().final], [[], null, null]);
  while (table.step());
  assert.equal(table.record().rounds.length, 1);
  assert.ok(!JSON.stringify(table.record()).includes("secret-seed"));
});

test("a seat receives only its own tiles, and its decisions depend on nothing else", () => {
  const sent: { msg: string; reply: string | null }[] = [];
  class Tapped extends Cpu {
    action(msg: Message, callback?: Callback) {
      const entry: typeof sent[number] = { msg: JSON.stringify(msg), reply: null };
      sent.push(entry);
      super.action(msg, callback && ((reply?: Reply) => { entry.reply = JSON.stringify(reply || {}); callback(reply); }));
    }
  }
  playMatch("visibility", [new Cpu(), new Tapped(), new Cpu(), new Cpu()]);
  let wind = 0;
  for (const { msg } of sent) {
    const [type, data] = entryOf(JSON.parse(msg) as Message);
    if (type === "qipai") {
      wind = data.shoupai.findIndex(Boolean);
      assert.equal(data.shoupai.filter(Boolean).length, 1);
    }
    if ((type === "zimo" || type === "gangzimo") && data.l !== wind) assert.equal(data.p, "");
    if (type !== "kaiju" && type !== "jieju") assert.ok(!("shan" in data) && !("seed" in data));
  }
  // A fresh computer fed the same messages, with no table behind it, replies identically.
  const twin = new Cpu();
  for (const { msg, reply } of sent) {
    let answered: string | null = null;
    twin.action(JSON.parse(msg) as Message, reply === null ? undefined : (r) => { answered = JSON.stringify(r || {}); });
    assert.equal(answered, reply);
  }
});

test("the in-memory record is bounded even when the dealer never stops repeating", () => {
  const table = new Table([0, 1, 2, 3].map(() => new Scripted()), { seed: "long", qijia: 0 });
  for (let hands = 0; hands < MAX_RECORDED_ROUNDS + 5; hands++) {
    while (table.step());
    if (!table.roundEnded) break;
    table._lianzhuang = true;
    table.model.defen.fill(25000);
    table.nextRound();
  }
  assert.equal(table._dealt, MAX_RECORDED_ROUNDS + 5);
  assert.equal(table.record().rounds.length, MAX_RECORDED_ROUNDS);
  assert.equal(table._paipu.log.length, 1);
});

test("the human seat accepts one legal reply per prompt", () => {
  const human = new Human();
  const table = new Table([human, new Cpu(), new Cpu(), new Cpu()], { seed: "human", qijia: 0 });
  while (table.step());
  assert.ok(human.options?.turn);
  assert.equal(human.respond({ dapai: "z9" }), false);
  assert.equal(human.respond({}), false);
  const choice = { dapai: human.options.dapai[0] };
  assert.equal(human.respond(choice), true);
  assert.equal(human.respond(choice), false, "a second click does nothing");
  assert.ok(table.step());
});

test("400 seeded deals reach the player's first discard, or end by the rules before it", () => {
  let ended = 0;
  for (let i = 0; i < 400; i++) {
    const human = new Human();
    const table = new Table([human, new CheckedCpu(), new CheckedCpu(), new CheckedCpu()], { seed: `deal-${i}` });
    while (table.step() || (!human.options?.turn && human.respond({})));
    const { options } = human;
    if (options?.turn) assert.ok(human.respond({ dapai: options.dapai[0] }) && table.step(), `deal ${i}`);
    else {
      assert.ok(table.roundEnded, `deal ${i}`);
      ended++;
    }
  }
  assert.ok(ended > 0 && ended < 20, `${ended} hands ended early`);
});
