// Computer opponent. Everything it reads is this seat's own masked board.
import type { Events, Shoupai } from "@kobalab/majiang-core";
import type { Call, Options, Reply, Turn } from "./engine.ts";
import { Majiang, Seat } from "./engine.ts";

const { xiangting, tingpai } = Majiang.Util;

type Seen = Record<string, number>;
type Candidate = { p: string; steps: number; live: number; score: number };

const key = (p: string) => p[0]! + (p[1] === "0" ? "5" : p[1]!);
const SUITS = ["m", "p", "s", "z"] as const;
const isHonor = (p: string) => p[0] === "z";
const isSimple = (p: string) => !isHonor(p) && p[1] !== "1" && p[1] !== "9";
const meldTiles = (m: string) => (m.match(/\d/g) || []).map((n) => m[0]! + n);

export class Cpu extends Seat {
  /** Tiles each riichi seat has let pass. */
  _passed: Set<string>[] = [];

  qipai(qipai: Events["qipai"]) {
    this._passed = [new Set(), new Set(), new Set(), new Set()];
    super.qipai(qipai);
  }

  dapai(dapai: Events["dapai"]) {
    super.dapai(dapai);
    // A tile that a riichi player let pass can never be won by that player again.
    this.model.shoupai.forEach((hand, l) => { if (hand.lizhi) this._passed[l]!.add(key(dapai.p)); });
  }

  decide(options: Options): Reply {
    if (options.hule) return { hule: "-" };
    return options.turn ? this.decideTurn(options) : this.decideCall(options);
  }

  decideTurn(options: Turn): Reply {
    if (options.daopai) return { daopai: "-" };
    const hand = this.shoupai;
    const threatened = this.threats().length > 0;
    for (const m of options.gang) {
      const after = hand.clone().gang(m);
      if (xiangting(after) <= xiangting(hand.clone().dapai(options.dapai[options.dapai.length - 1]!))
        && (!threatened || hand.lizhi)) return { gang: m };
    }
    const seen = this.seen();
    if (options.lizhi.length) {
      const best = this.rank(options.lizhi, seen)[0]!;
      if (best.live > 0) return { dapai: best.p + "*" };
    }
    return { dapai: this.chooseDiscard(options.dapai, seen) };
  }

  chooseDiscard(candidates: string[], seen: Seen) {
    if (candidates.length === 1) return candidates[0]!;
    const ranked = this.rank(candidates, seen);
    const best = ranked[0]!;
    const threats = this.threats();
    if (!threats.length) return best.p;
    const danger = (c: Candidate) => Math.max(...threats.map((l) => this.danger(c.p, l, seen)));
    const push = best.steps === 0 || (best.steps === 1 && best.live >= 12);
    const pool = push ? ranked.filter((c) => c.steps === best.steps) : ranked;
    const cost = (c: Candidate) => danger(c) * (push ? 4 : 1000) - c.score;
    return pool.reduce((a, b) => (cost(b) < cost(a) ? b : a)).p;
  }

  /** Candidates from best to worst: fewer steps to ready, then more live improving tiles, then hand value. */
  rank(candidates: string[], seen: Seen): Candidate[] {
    const hand = this.shoupai;
    const rows = candidates.map((p) => {
      const after = hand.clone().dapai(p);
      return { p, after, steps: xiangting(after), live: 0, score: 0 };
    });
    const min = Math.min(...rows.map((r) => r.steps));
    for (const row of rows) {
      if (row.steps === min) row.live = tingpai(row.after)!.reduce((n, t) => n + Math.max(0, 4 - (seen[t] || 0)), 0);
      row.score = -row.steps * 1000 + row.live * 10 - this.keepValue(row.p);
    }
    return rows.sort((a, b) => b.score - a.score);
  }

  keepValue(p: string) {
    const dora = this.shan.baopai.filter((b) => Majiang.Shan.zhenbaopai(b) === key(p)).length;
    const value = isHonor(p) ? (this.isValueHonor(p) ? 6 : 1) : Math.min(Number(key(p)[1]), 10 - Number(key(p)[1])) + 1;
    return value + dora * 28 + (p[1] === "0" ? 28 : 0);
  }

  isValueHonor(p: string) {
    const n = Number(p[1]);
    return isHonor(p) && (n >= 5 || n === this.model.zhuangfeng + 1 || n === this._menfeng + 1);
  }

  decideCall({ chi, peng }: Call): Reply {
    const hand = this.shoupai;
    const before = xiangting(hand);
    const threatened = this.threats().length > 0;
    let best: { m: string; steps: number } | null = null;
    for (const m of [...peng, ...chi]) {
      const after = hand.clone().fulou(m);
      const steps = xiangting(after);
      if (steps >= before || (threatened && steps > 0) || !this.hasOpenPlan(after)) continue;
      if (!best || steps < best.steps) best = { m, steps };
    }
    return best ? { fulou: best.m } : {};
  }

  /** Only open the hand when a yaku that survives opening is realistic. */
  hasOpenPlan(hand: Shoupai) {
    const closed: string[] = [];
    for (const s of SUITS) hand._bingpai[s].forEach((n, i) => { if (i) for (let k = 0; k < n; k++) closed.push(s + i); });
    const melds = hand._fulou;
    const triplet = (m: string) => /^z(\d)\1\1/.test(m);
    if (melds.some((m) => triplet(m) && this.isValueHonor(m))) return true;
    if ([1, 2, 3, 4, 5, 6, 7].some((n) => hand._bingpai.z[n]! >= 3 && this.isValueHonor("z" + n))) return true;
    const melded = melds.flatMap(meldTiles);
    if (melded.every(isSimple) && closed.filter((p) => !isSimple(p)).length <= 2) return true;
    return [..."mps"].some((s) => melded.every((p) => p[0] === s || isHonor(p))
      && closed.filter((p) => p[0] !== s && !isHonor(p)).length <= 2);
  }

  threats() {
    return [0, 1, 2, 3].filter((l) => l !== this._menfeng
      && (this.model.shoupai[l]!.lizhi || this.model.shoupai[l]!._fulou.filter((m) => /[+=-]/.test(m)).length >= 3));
  }

  danger(p: string, l: number, seen: Seen) {
    const t = key(p);
    const river = this.model.he[l]!, passed = this._passed[l]!;
    if (river.find(t) || passed.has(t)) return 0;
    if (isHonor(t)) return [6, 6, 4, 2, 1][seen[t] || 0]!;
    const s = t[0]!, n = Number(t[1]);
    const suji = [n - 3, n + 3].filter((k) => k >= 1 && k <= 9);
    const covered = suji.filter((k) => river.find(s + k) || passed.has(s + k)).length;
    if (covered === suji.length) return n === 1 || n === 9 ? 2 : 4;
    return (n === 1 || n === 9 ? 7 : n === 2 || n === 8 ? 9 : 12) - covered * 2;
  }

  /** How many copies of each tile this seat can see. */
  seen() {
    const count: Seen = {};
    const add = (p: string) => { count[key(p)] = (count[key(p)] || 0) + 1; };
    for (const s of SUITS) this.shoupai._bingpai[s].forEach((n, i) => { if (i) count[s + i] = n; });
    this.model.shoupai.forEach((hand) => hand._fulou.forEach((m) => meldTiles(m).forEach(add)));
    // Claimed discards are already counted inside the meld that took them.
    this.model.he.forEach((river) => river._pai.forEach((p) => { if (!/[+=-]$/.test(p)) add(p); }));
    this.shan.baopai.forEach(add);
    return count;
  }
}
