// Timer-free, deterministic match engine on top of @kobalab/majiang-core.
// The caller advances it with step(); it stops when a human reply or an acknowledgement is needed.
import Majiang from "@kobalab/majiang-core";
import type { Callback, Events, Message, Reply } from "@kobalab/majiang-core";

export { Majiang };
export type { Reply };

const RECORD_VERSION = 1;
const ENGINE = "@kobalab/majiang-core@1.4.1";
// Dealer repeats have no upper limit, so the in-memory record keeps only the latest hands.
export const MAX_RECORDED_ROUNDS = 40;
export const RULE = Object.freeze(Majiang.rule({ "場数": 1, "延長戦方式": 0 }));

/** One player's decision on its own turn. */
export interface Turn { turn: true; hule: boolean; lizhi: string[]; gang: string[]; daopai: boolean; dapai: string[] }
/** One player's answer to another's tile. */
export interface Call { turn?: undefined; tile: string; from: number; hule: boolean; chi: string[]; peng: string[]; gang: string[] }
export type Options = Turn | Call;
type LogEntry = { [K in keyof Events]: [type: K, data: Events[K]] }[keyof Events];
type Players = ConstructorParameters<typeof Majiang.Game>[0];

interface Round {
  tick: number;
  wall: string[];
  start: { zhuangfeng: number; jushu: number; changbang: number; lizhibang: number; defen: number[] };
  actions: [tick: number, id: number, reply: Reply][];
}
interface RecordedRound extends Omit<Round, "tick"> {
  result: { events: Message[]; steps: number; defen: number[]; changbang: number; lizhibang: number; dealerStays: boolean };
}
export type MatchRecord = ReturnType<Table["record"]>;

function rng(seed: string) {
  const hash = (h: number) => {
    for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) ^ (h >>> 15);
    return h | 0;
  };
  const s: [number, number, number, number] = [hash(0x811c9dc5), hash(0x9e3779b9), hash(0x85ebca6b), hash(0xc2b2ae35)];
  // sfc32
  const next = () => {
    const t = (((s[0] + s[1]) | 0) + s[3]) | 0;
    s[3] = (s[3] + 1) | 0;
    s[0] = s[1] ^ (s[1] >>> 9);
    s[1] = (s[2] + (s[2] << 3)) | 0;
    s[2] = (s[2] << 21) | (s[2] >>> 11);
    s[2] = (s[2] + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 20; i++) next();
  return next;
}

export function randomSeed() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
}

export function shuffledWall(seed: string) {
  const random = rng(seed);
  const wall = new Majiang.Shan(RULE)._pai.sort();
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [wall[i], wall[j]] = [wall[j]!, wall[i]!];
  }
  return wall;
}

function shanFrom(wall: string[]) {
  const shan = new Majiang.Shan(RULE);
  shan._pai = wall.slice();
  shan._baopai = [wall[4]!];
  shan._fubaopai = [wall[9]!];
  return shan;
}

interface Setup { seed: string; qijia?: number; walls?: string[][]; names?: string[] }

export class Table extends Majiang.Game {
  _seed: string;
  _walls: string[][];
  _firstDealer: number;
  _pending: (() => void) | null;
  _rounds: RecordedRound[] = [];
  _dealt = 0;
  _round: Round | null = null;
  roundEnded = false;
  finished = false;

  /** walls: fixed walls by round index (tests and replay); later rounds fall back to the seed. */
  constructor(players: Players, { seed, qijia, walls = [], names }: Setup) {
    super(players, null, RULE, "riichi");
    this._sync = true;
    this._model.player = names || ["P0", "P1", "P2", "P3"];
    this._seed = seed;
    this._walls = walls;
    this._firstDealer = qijia ?? Math.floor(rng(`${seed}/dealer`)() * 4);
    this._pending = () => this.kaiju(this._firstDealer);
  }

  delay(callback: () => void) { this._pending = callback; }

  call_players(type: string, msg: Message[], timeout?: number) {
    if (this._round) this._round.tick++;
    super.call_players(type, msg, timeout);
  }

  reply(id: number, reply: Reply = {}) {
    super.reply(id, reply);
    if (this._round && Object.keys(reply).length) this._round.actions.push([this._round.tick, id, reply]);
  }

  qipai() {
    const index = this._dealt++;
    const wall = this._walls[index] || shuffledWall(`${this._seed}/${index}`);
    const { zhuangfeng, jushu, changbang, lizhibang, defen } = this._model;
    this._paipu.log = [];
    this._round = {
      tick: -1,
      wall,
      start: { zhuangfeng, jushu, changbang, lizhibang, defen: defen.slice() },
      actions: [],
    };
    super.qipai(shanFrom(wall));
  }

  // Every hand passes through here after its points were applied: freeze the record and wait.
  last() {
    const { wall, start, actions } = this._round!;
    const { defen, changbang, lizhibang } = this._model;
    const log = this._paipu.log[this._paipu.log.length - 1]!;
    this._rounds.push(clone({
      wall, start, actions,
      result: {
        events: log.filter((e) => e.hule || e.pingju),
        steps: log.length,
        defen, changbang, lizhibang,
        dealerStays: this._lianzhuang,
      },
    }));
    if (this._rounds.length > MAX_RECORDED_ROUNDS) this._rounds.shift();
    this._round = null;
    this.roundEnded = true;
  }

  nextRound() {
    if (!this.roundEnded) return;
    this.roundEnded = false;
    super.last();
  }

  jieju() {
    super.jieju();
    this.finished = true;
  }

  /** Advance once. Returns false when blocked on a human, an ended round, or the end of the match. */
  step() {
    if (this.roundEnded || this.finished) return false;
    if (this._pending) {
      const run = this._pending;
      this._pending = null;
      run();
      return true;
    }
    if (this._reply.filter(Boolean).length < 4) return false;
    this.next();
    return true;
  }

  /** Finished hands only. The seed would predict future walls, so it appears only after the match. */
  record() {
    return clone({
      schema: "riichi.record",
      version: RECORD_VERSION,
      engine: ENGINE,
      rule: RULE,
      players: this._model.player,
      firstDealer: this._firstDealer,
      seed: this.finished ? this._seed : null,
      rounds: this._rounds,
      final: this.finished ? { defen: this._paipu.defen, rank: this._paipu.rank, point: this._paipu.point } : null,
    });
  }
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The one event a message holds. */
export const entryOf = (message: Message) => Object.entries(message)[0] as LogEntry;

/** Re-run one recorded hand from its wall and actions. Throws when the outcome differs from the record. */
export function replayRound(record: MatchRecord, index: number) {
  if (record.schema !== "riichi.record" || record.version !== RECORD_VERSION || record.engine !== ENGINE
    || JSON.stringify(record.rule) !== JSON.stringify(RULE)) {
    throw new Error("Unsupported record version");
  }
  const { wall, start, actions, result } = record.rounds[index]!;
  const script = new Map(actions.map(([tick, id, reply]) => [`${tick}/${id}`, reply]));
  const players = [0, 1, 2, 3].map((id) => ({
    action(_: Message, callback?: Callback) {
      if (callback) callback(script.get(`${table._round ? table._round.tick : -1}/${id}`));
    },
  }));
  const table: Table = new Table(players, { seed: "", qijia: record.firstDealer, walls: [wall], names: record.players });
  table.step();
  Object.assign(table._model, clone(start));
  while (table.step());
  const replayed = table._rounds[0];
  if (!replayed || JSON.stringify(replayed.result) !== JSON.stringify(result)) throw new Error("Replay does not match the record");
  return table._paipu.log[0]!;
}

/** Open board after the first `count` log entries of a replayed hand. */
export function boardAt(record: MatchRecord, log: Message[], count: number) {
  const board = new Majiang.Board({ title: "", player: record.players, qijia: record.firstDealer });
  for (const event of log.slice(0, count)) applyEvent(board, event);
  return board;
}

function applyEvent(board: object, event: Message) {
  const [type, data] = entryOf(clone(event));
  (board as Record<string, (data: unknown) => void>)[type === "gangzimo" ? "zimo" : type]!(data);
}

export const isClosedKan = (m: string) => /^[mpsz]\d{4}$/.test(m);

/** A player that only ever sees the masked messages the engine sends to its own seat. */
export class Seat extends Majiang.Player {
  _onEvent: ((msg: Message) => void) | undefined;

  constructor(onEvent?: (msg: Message) => void) {
    super();
    this._onEvent = onEvent;
  }

  action(msg: Message, callback?: Callback) {
    super.action(msg, callback);
    if (this._onEvent) this._onEvent(msg);
  }

  /** Subclasses choose; Human answers through respond() instead. */
  decide(_: Options): Reply { return {}; }

  answer(options: Options | null) { this._callback(options ? this.decide(options) : {}); }

  action_kaiju() { this._callback({}); }
  action_qipai() { this._callback({}); }
  action_hule() { this._callback({}); }
  action_pingju() { this._callback({}); }
  action_jieju() { this._callback({}); }

  action_zimo(zimo: Events["zimo"], afterKan?: boolean) {
    if (zimo.l !== this._menfeng) return this._callback({});
    const hand = this.shoupai;
    this.answer({
      turn: true,
      hule: this.allow_hule(hand, null, afterKan),
      lizhi: this.allow_lizhi(hand) || [],
      gang: this.get_gang_mianzi(hand) || [],
      daopai: this.allow_pingju(hand),
      dapai: this.get_dapai(hand)!,
    });
  }

  action_fulou(fulou: Events["fulou"]) {
    if (fulou.l !== this._menfeng || /\d{4}/.test(fulou.m.replace(/[+=-]/g, ""))) return this._callback({});
    this.answer({ turn: true, hule: false, lizhi: [], gang: [], daopai: false, dapai: this.get_dapai(this.shoupai)! });
  }

  action_dapai(dapai: Events["dapai"]) {
    if (dapai.l === this._menfeng) return this._callback({});
    const tile = dapai.p.slice(0, 2) + this.from(dapai.l);
    const hand = this.shoupai;
    this.offer({
      tile, from: dapai.l,
      hule: this.allow_hule(hand, tile),
      chi: this.get_chi_mianzi(hand, tile)!,
      peng: this.get_peng_mianzi(hand, tile)!,
      gang: this.get_gang_mianzi(hand, tile)!,
    });
  }

  action_gang(gang: Events["gang"]) {
    if (gang.l === this._menfeng || isClosedKan(gang.m)) return this._callback({});
    const tile = gang.m[0]! + gang.m.slice(-1) + this.from(gang.l);
    this.offer({ tile, from: gang.l, hule: this.allow_hule(this.shoupai, tile, true), chi: [], peng: [], gang: [] });
  }

  from(l: number) { return "_+=-"[(4 + l - this._menfeng) % 4]; }

  offer(options: Call) {
    this.answer(options.hule || options.chi.length || options.peng.length || options.gang.length ? options : null);
  }
}

/** Seat whose decisions arrive later through respond(). */
export class Human extends Seat {
  options: Options | null = null;
  skipCalls = false;

  answer(options: Options | null) {
    const onlyCalls = options && !options.turn && !options.hule && this.skipCalls;
    if (!options || onlyCalls) return this._callback({});
    if (options.turn && this.shoupai.lizhi && !options.hule && !options.gang.length) return this._callback({ dapai: options.dapai[0] });
    this.options = options;
  }

  respond(reply: Reply) {
    if (!isLegal(this.options, reply)) return false;
    this.options = null;
    this._callback(reply);
    return true;
  }

  get furiten() { return !this._neng_rong; }
}

export function isLegal(options: Options | null, reply: Reply) {
  if (!options) return false;
  const [type, value = ""] = Object.entries(reply)[0] || [];
  if (!type) return !options.turn;
  if (type === "hule") return options.hule;
  if (type === "daopai") return !!options.turn && options.daopai;
  if (type === "gang") return !!options.turn && options.gang.includes(value);
  if (type === "fulou") return !options.turn && [...options.chi, ...options.peng, ...options.gang].includes(value);
  if (type !== "dapai" || !options.turn) return false;
  return value.endsWith("*") ? options.lizhi.includes(value.slice(0, -1)) : options.dapai.includes(value);
}
