// One match against three computers, without any picture of it: the flat page and the 3D table both show this.
import type { Board, Events, Message } from "@kobalab/majiang-core";
import { Cpu } from "./ai.ts";
import type { Options, Reply } from "./engine.ts";
import { entryOf, Human, randomSeed, Table } from "./engine.ts";
import { say } from "./language.ts";
import { drawName, handName, limitName, meldKind, meldTiles, roundName, seatName, tileName, yakuName } from "./names.ts";
import type { Pacer } from "./pacer.ts";
import { splitHand } from "./hand.ts";

export const playerNames = () => say(["你", "听竹", "松涛", "云栖"], ["You", "Tingzhu", "Songtao", "Yunqi"]);
const DELAY: Partial<Record<keyof Events, number>> = { qipai: 700, zimo: 260, gangzimo: 320, dapai: 420, fulou: 750, gang: 750, hule: 1700, pingju: 1300 };

export type Entry = ReturnType<typeof entryOf>;
/** The board shows a tile and the value that discards it; a drawn tile has its own value. */
export type Slot = { p: string; value: string; drawn?: boolean } | null;
/** One thing the player can do instead of a plain discard. Without a reply it is the switch that announces riichi. */
export interface Action { label: string; reply?: Reply; strong?: boolean; tiles?: string[]; pressed?: boolean }

interface Shown {
  /** Something the human seat may see has happened; `player` is who did it, or -1. */
  onEvent: (entry: Entry, player: number) => void;
  /** The player's own hand, choice or options changed. */
  onHand: () => void;
  onRoundEnd: () => void;
  onFinish: () => void;
}

export class Match {
  readonly human: Human;
  readonly table: Table;
  selected = -1;
  riichi = false;
  slots: Slot[] = [];
  #stepDelay = 0;
  #pacer: Pacer;
  #shown: Shown;

  constructor(pacer: Pacer, shown: Shown, { seed = randomSeed(), skipCalls = false } = {}) {
    this.#pacer = pacer;
    this.#shown = shown;
    this.human = new Human((message) => this.#receive(message));
    this.human.skipCalls = skipCalls;
    this.table = new Table([this.human, new Cpu(), new Cpu(), new Cpu()], { seed, names: playerNames() });
  }

  /** Goes on until the player or the end of a hand has to be waited for. */
  play() { this.#pacer.after(0, () => this.#advance()); }

  nextRound() {
    this.table.nextRound();
    this.play();
  }

  #advance() {
    this.#stepDelay = 0;
    if (this.table.step()) this.#pacer.after(this.#stepDelay, () => this.#advance());
    else if (this.table.finished) this.#shown.onFinish();
    else if (this.table.roundEnded) this.#shown.onRoundEnd();
  }

  /** Receives only the messages the engine masks for the human seat. */
  #receive(message: Message) {
    const entry = entryOf(message);
    const [type, data] = entry;
    if (type === "kaiju" || type === "jieju") return;
    this.#stepDelay = Math.max(this.#stepDelay, DELAY[type] || 0);
    if (type === "qipai") this.selected = -1;
    this.riichi = false;
    this.#arrange();
    this.#shown.onEvent(entry, "l" in data ? this.human.model.player_id[data.l] ?? -1 : -1);
  }

  #arrange() {
    const { tiles, drawn } = splitHand(this.human.shoupai);
    const next: Slot[] = tiles.map((p) => ({ p, value: p }));
    while (next.length < 13) next.push(null);
    next.push(drawn ? { p: drawn, value: `${drawn}_`, drawn: true } : null);
    // Keep a tile picked in advance unless the hand around it changed.
    const picked = next[this.selected];
    if (!picked || picked.value !== this.slots[this.selected]?.value) this.selected = -1;
    this.slots = next;
    if (this.choosing && this.selected >= 0 && !this.canDiscard(this.selected)) this.selected = -1;
  }

  get choosing() { return !!this.human.options?.turn; }

  canDiscard(at: number) {
    const { options } = this.human, slot = this.slots[at];
    if (!options?.turn || !slot) return false;
    return (this.riichi ? options.lizhi : options.dapai).includes(slot.value);
  }

  /** The first tap on a tile raises it, and the second one discards it. */
  tap(at: number) {
    if (this.selected === at && this.canDiscard(at)) return this.discard();
    this.selected = this.selected === at ? -1 : at;
    this.#shown.onHand();
  }

  discard() {
    if (this.canDiscard(this.selected)) this.#respond({ dapai: this.slots[this.selected]!.value + (this.riichi ? "*" : "") });
  }

  act({ reply }: Action) {
    if (reply) return this.#respond(reply);
    this.riichi = !this.riichi;
    this.#arrange();
    this.#shown.onHand();
  }

  #respond(reply: Reply) {
    if (!this.human.respond(reply)) return;
    this.riichi = false;
    this.#arrange();
    this.#shown.onHand();
    this.play();
  }

  get actions(): Action[] { return actionsFor(this.human.options, this.riichi); }
}

function actionsFor(options: Options | null, riichi: boolean): Action[] {
  if (!options) return [];
  const meld = (m: string): Action => ({ label: meldKind(m), reply: options.turn ? { gang: m } : { fulou: m }, tiles: meldTiles(m) });
  const list: Action[] = options.hule ? [{ label: options.turn ? say("自摸", "Tsumo") : say("荣和", "Ron"), reply: { hule: "-" }, strong: true }] : [];
  if (!options.turn) return [...list, ...[...options.gang, ...options.peng, ...options.chi].map(meld), { label: say("过", "Pass"), reply: {} }];
  if (options.lizhi.length) list.push({ label: say("立直", "Riichi"), strong: true, pressed: riichi });
  list.push(...options.gang.map(meld));
  if (options.daopai) list.push({ label: say("九种九牌流局", "Nine terminals draw"), reply: { daopai: "-" } });
  return list;
}

/** One line of table talk for an event, from what `board` shows. Only the flat page has it. */
export function describe(board: Board, [type, data]: Entry) {
  const who = "l" in data ? seatName(board, data.l) : "";
  const does = (name: string, verb: string) => `${name} ${verb}${name === "You" ? "" : "s"}`;
  switch (type) {
    case "qipai": return say(`${roundName(data)}开始，${seatName(board, 0)}坐庄`, `${roundName(data)} begins, ${does(seatName(board, 0), "deal")}`);
    case "zimo": case "gangzimo": {
      const tile = data.p ? ` ${tileName(data.p)}` : "";
      return say(`${who} ${type === "zimo" ? "摸牌" : "摸岭上牌"}${tile}`, `${does(who, "draw")}${tile}${type === "zimo" ? "" : " after a kan"}`);
    }
    case "dapai": {
      const tile = tileName(data.p), riichi = data.p.includes("*"), drawn = data.p.includes("_");
      return say(`${who} ${riichi ? "立直，" : ""}打出 ${tile}${drawn ? "（摸切）" : ""}`, `${does(who, "discard")} ${tile}${drawn ? " as drawn" : ""}${riichi ? ", riichi" : ""}`);
    }
    case "fulou": case "gang": {
      const tiles = meldTiles(data.m).map(tileName).join(" ");
      return say(`${who} ${meldKind(data.m)} ${tiles}`, `${does(who, "call")} ${meldKind(data.m).toLowerCase()} ${tiles}`);
    }
    case "kaigang": return say(`翻开宝牌指示牌 ${tileName(data.baopai)}`, `New dora indicator: ${tileName(data.baopai)}`);
    case "hule": {
      const from = data.baojia == null ? "" : seatName(board, data.baojia);
      return from ? say(`${who} 荣和 ${from}`, `${does(who, "win")} by ron from ${from === "You" ? "you" : from}`) : say(`${who} 自摸和牌`, `${does(who, "win")} by tsumo`);
    }
    case "pingju": return drawName(data.name);
    default: return "";
  }
}

/** What is called out over a seat. */
export function callOut([type, data]: Entry) {
  switch (type) {
    case "dapai": return data.p.includes("*") ? say("立直", "Riichi") : "";
    case "fulou": case "gang": return say(meldKind(data.m).slice(-1), meldKind(data.m).split(" ").at(-1)!);
    case "hule": return data.baojia == null ? say("自摸", "Tsumo") : say("荣", "Ron");
    default: return "";
  }
}

// ---------- results ----------

type Row = [name: string, ...cells: string[]];
const signed = (n: number) => (n > 0 ? `+${n}` : String(n).replace("-", "−"));

/** The hand that has just ended. */
export function roundResult({ table, human: { model: board } }: Match) {
  const { start, result } = table.record().rounds.at(-1)!;
  const draw = result.events[0]!.pingju;
  const rows = playerNames().map((name, id): Row => [name, String(start.defen[id]), signed(result.defen[id]! - start.defen[id]!), String(result.defen[id])]);
  return {
    title: `${handName(start)}${say("：", ": ")}${draw ? drawName(draw.name) : say("和牌", "Win")}`,
    draw,
    wins: result.events.flatMap(({ hule }) => (hule ? [{ hule, ...winText(hule, board) }] : [])),
    scores: [say(["玩家", "局前", "增减", "局后"], ["Player", "Before", "Change", "After"]), ...rows] as Row[],
  };
}

function winText(win: Events["hule"], board: Board) {
  const { hupai = [], fu, fanshu, damanguan, defen } = win;
  const limit = limitName(win), winner = seatName(board, win.l);
  const loser = win.baojia == null ? undefined : seatName(board, win.baojia);
  return {
    title: loser == null ? say(`${winner} 自摸`, `Tsumo: ${winner}`) : say(`${winner} 荣和，${loser} 放铳`, `Ron: ${winner}, on a tile of ${loser === "You" ? "yours" : loser}`),
    yaku: hupai.map(({ name, fanshu: worth }): [string, string] => [yakuName(name), typeof worth === "number" ? say(`${worth} 番`, `${worth} han`) : worth.length > 1 ? say("两倍役满", "Double yakuman") : say("役满", "Yakuman")]),
    total: `${damanguan ? limit : `${say(`${fanshu} 番 ${fu} 符`, `${fanshu} han ${fu} fu`)}${limit ? ` ${limit}` : ""}`}${say(`，${defen} 点`, `, ${defen} points`)}`,
  };
}

export function finalResult({ table }: Match) {
  const final = table.record().final!;
  const order = [0, 1, 2, 3].sort((a, b) => final.rank[a]! - final.rank[b]!);
  return {
    title: say(`终局：你是第 ${final.rank[0]} 名`, `Match over: you finish ${["1st", "2nd", "3rd", "4th"][final.rank[0]! - 1]}`),
    scores: [say(["名次", "点数", "终局得分"], ["Place", "Points", "Score"]), ...order.map((id): Row => [`${final.rank[id]}. ${playerNames()[id]}`, String(final.defen[id]), signed(Number(final.point[id]))])] as Row[],
  };
}
