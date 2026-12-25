"use strict";
// Timer-free, deterministic match engine on top of @kobalab/majiang-core.
// The caller advances it with step(); it stops when a human reply or an acknowledgement is needed.
const Majiang = require("@kobalab/majiang-core");

const RECORD_VERSION = 1;
const ENGINE = "@kobalab/majiang-core@1.4.1";
// Dealer repeats have no upper limit, so the in-memory record keeps only the latest hands.
const MAX_RECORDED_ROUNDS = 40;
const RULE = Object.freeze(Majiang.rule({ "場数": 1, "延長戦方式": 0 }));

function rng(seed) {
  const s = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35].map((h) => {
    for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) ^ (h >>> 15);
    return h | 0;
  });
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

function randomSeed() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
}

function shuffledWall(seed) {
  const random = rng(seed);
  const wall = new Majiang.Shan(RULE)._pai.sort();
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  return wall;
}

function shanFrom(wall) {
  const shan = new Majiang.Shan(RULE);
  shan._pai = wall.slice();
  shan._baopai = [wall[4]];
  shan._fubaopai = [wall[9]];
  return shan;
}

class Table extends Majiang.Game {
  /** walls: fixed walls by round index (tests and replay); later rounds fall back to the seed. */
  constructor(players, { seed, qijia, walls = [], names } = {}) {
    super(players, null, RULE, "riichi");
    this._sync = true;
    this._model.player = names || ["P0", "P1", "P2", "P3"];
    this._seed = String(seed);
    this._walls = walls;
    this._firstDealer = qijia ?? Math.floor(rng(`${seed}/dealer`)() * 4);
    this._pending = () => this.kaiju(this._firstDealer);
    this._rounds = [];
    this._dealt = 0;
    this._round = null;
    this.roundEnded = false;
    this.finished = false;
  }

  delay(callback) { this._pending = callback; }

  call_players(type, msg, timeout) {
    if (this._round) this._round.tick++;
    super.call_players(type, msg, timeout);
  }

  reply(id, reply = {}) {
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
    const { wall, start, actions } = this._round;
    const { defen, changbang, lizhibang } = this._model;
    const log = this._paipu.log[this._paipu.log.length - 1];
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

const clone = (value) => JSON.parse(JSON.stringify(value));

/** Re-run one recorded hand from its wall and actions. Throws when the outcome differs from the record. */
function replayRound(record, index) {
  if (record.schema !== "riichi.record" || record.version !== RECORD_VERSION || record.engine !== ENGINE
    || JSON.stringify(record.rule) !== JSON.stringify(RULE)) {
    throw new Error("Unsupported record version");
  }
  const { wall, start, actions, result } = record.rounds[index];
  const script = new Map(actions.map(([tick, id, reply]) => [`${tick}/${id}`, reply]));
  let table;
  const players = [0, 1, 2, 3].map((id) => ({
    action(msg, callback) {
      if (callback) callback(script.get(`${table._round ? table._round.tick : -1}/${id}`));
    },
  }));
  table = new Table(players, { seed: "", qijia: record.firstDealer, walls: [wall], names: record.players });
  table.step();
  Object.assign(table._model, clone(start));
  while (table.step());
  const replayed = table._rounds[0];
  if (!replayed || JSON.stringify(replayed.result) !== JSON.stringify(result)) throw new Error("Replay does not match the record");
  return table._paipu.log[0];
}

/** Open board after the first `count` log entries of a replayed hand. */
function boardAt(record, log, count) {
  const board = new Majiang.Board({ title: "", player: record.players, qijia: record.firstDealer });
  for (const event of log.slice(0, count)) applyEvent(board, event);
  return board;
}

function applyEvent(board, event) {
  const [type, data] = Object.entries(clone(event))[0];
  board[type === "gangzimo" ? "zimo" : type](data);
}

const isClosedKan = (m) => /^[mpsz]\d{4}$/.test(m);

/** A player that only ever sees the masked messages the engine sends to its own seat. */
class Seat extends Majiang.Player {
  constructor(onEvent) {
    super();
    this._onEvent = onEvent;
  }

  action(msg, callback) {
    super.action(msg, callback);
    if (this._onEvent) this._onEvent(msg);
  }

  answer(options) { this._callback(options ? this.decide(options) : {}); }

  action_kaiju() { this._callback({}); }
  action_qipai() { this._callback({}); }
  action_hule() { this._callback({}); }
  action_pingju() { this._callback({}); }
  action_jieju() { this._callback({}); }

  action_zimo(zimo, afterKan) {
    if (zimo.l !== this._menfeng) return this._callback({});
    const hand = this.shoupai;
    this.answer({
      turn: true,
      hule: this.allow_hule(hand, null, afterKan),
      lizhi: this.allow_lizhi(hand) || [],
      gang: this.get_gang_mianzi(hand) || [],
      daopai: this.allow_pingju(hand),
      dapai: this.get_dapai(hand),
    });
  }

  action_fulou(fulou) {
    if (fulou.l !== this._menfeng || /\d{4}/.test(fulou.m.replace(/[+=-]/g, ""))) return this._callback({});
    this.answer({ turn: true, hule: false, lizhi: [], gang: [], daopai: false, dapai: this.get_dapai(this.shoupai) });
  }

  action_dapai(dapai) {
    if (dapai.l === this._menfeng) return this._callback({});
    const tile = dapai.p.slice(0, 2) + this.from(dapai.l);
    const hand = this.shoupai;
    this.offer({
      tile, from: dapai.l,
      hule: this.allow_hule(hand, tile),
      chi: this.get_chi_mianzi(hand, tile),
      peng: this.get_peng_mianzi(hand, tile),
      gang: this.get_gang_mianzi(hand, tile),
    });
  }

  action_gang(gang) {
    if (gang.l === this._menfeng || isClosedKan(gang.m)) return this._callback({});
    const tile = gang.m[0] + gang.m.slice(-1) + this.from(gang.l);
    this.offer({ tile, from: gang.l, hule: this.allow_hule(this.shoupai, tile, true), chi: [], peng: [], gang: [] });
  }

  from(l) { return "_+=-"[(4 + l - this._menfeng) % 4]; }

  offer(options) {
    this.answer(options.hule || options.chi.length || options.peng.length || options.gang.length ? options : null);
  }
}

/** Seat whose decisions arrive later through respond(). */
class Human extends Seat {
  constructor(onEvent) {
    super(onEvent);
    this.options = null;
    this.skipCalls = false;
  }

  answer(options) {
    const onlyDrawn = options && options.turn && this.shoupai.lizhi && !options.hule && !options.gang.length;
    const onlyCalls = options && !options.turn && !options.hule && this.skipCalls;
    if (!options || onlyCalls) return this._callback({});
    if (onlyDrawn) return this._callback({ dapai: options.dapai[0] });
    this.options = options;
  }

  respond(reply) {
    if (!isLegal(this.options, reply)) return false;
    this.options = null;
    this._callback(reply);
    return true;
  }

  get furiten() { return !this._neng_rong; }
}

function isLegal(options, reply) {
  if (!options) return false;
  const [type, value] = Object.entries(reply)[0] || [];
  if (!type) return !options.turn;
  if (type === "hule") return options.hule;
  if (type === "daopai") return !!options.daopai;
  if (type === "gang") return !!options.turn && options.gang.includes(value);
  if (type === "fulou") return !options.turn && [...options.chi, ...options.peng, ...options.gang].includes(value);
  if (type !== "dapai" || !options.turn) return false;
  return value.endsWith("*") ? options.lizhi.includes(value.slice(0, -1)) : options.dapai.includes(value);
}

module.exports = { Majiang, RULE, MAX_RECORDED_ROUNDS, Table, Seat, Human, isLegal, randomSeed, shuffledWall, replayRound, boardAt, isClosedKan };
