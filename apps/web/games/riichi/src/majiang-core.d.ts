// The parts of @kobalab/majiang-core 1.4.1 this game uses. The package ships no types.
declare module "@kobalab/majiang-core" {
  type Rule = Record<string, unknown>;

  class Shoupai {
    static fromString(text: string): Shoupai;
    /** Copies per tile number; index 0 counts red fives. `_` counts the hidden tiles. */
    _bingpai: { _: number } & Record<"m" | "p" | "s" | "z", number[]>;
    _fulou: string[];
    /** The drawn tile, or the meld just called. */
    _zimo: string | null;
    readonly lizhi: boolean;
    clone(): Shoupai;
    dapai(p: string): this;
    fulou(m: string): this;
    gang(m: string): this;
    toString(): string;
  }

  class He {
    _pai: string[];
    find(p: string): boolean | undefined;
  }

  class Shan {
    static zhenbaopai(p: string): string;
    constructor(rule: Rule);
    _pai: string[];
    _baopai: string[];
    _fubaopai: string[] | null;
  }

  /** l is a seat by wind, p a tile and m a meld. */
  interface Events {
    kaiju: { id: number; rule: Rule; title: string; player: string[]; qijia: number };
    qipai: { zhuangfeng: number; jushu: number; changbang: number; lizhibang: number; defen: number[]; baopai: string; shoupai: string[] };
    zimo: { l: number; p: string };
    gangzimo: { l: number; p: string };
    dapai: { l: number; p: string };
    fulou: { l: number; m: string };
    gang: { l: number; m: string };
    kaigang: { baopai: string };
    hule: Score & { l: number; shoupai: string; baojia: number | null; fubaopai: string[] | null };
    pingju: { name: string; shoupai: string[]; fenpei: number[] };
    jieju: Paipu;
  }
  /** Exactly one of the events. */
  type Message = Partial<Events>;
  /** At most one decision; none means pass. */
  type Reply = Partial<Record<"hule" | "daopai" | "gang" | "fulou" | "dapai", string>>;
  type Callback = (reply?: Reply) => void;

  interface Paipu {
    log: Message[][];
    defen: number[];
    rank: number[];
    point: string[];
  }

  interface Score {
    /** Absent without a yaku. The value of a limit hand is one or two asterisks. */
    hupai?: { name: string; fanshu: number | string }[];
    fu?: number;
    fanshu?: number;
    damanguan?: number;
    defen: number;
    fenpei: number[];
  }

  interface Standing {
    /** Names by player. */
    player: string[];
    /** The player in each seat. */
    player_id: number[];
    zhuangfeng: number;
    jushu: number;
    changbang: number;
    lizhibang: number;
    /** Points by player. */
    defen: number[];
    shoupai: Shoupai[];
    he: He[];
    /** The seat to act, or -1. */
    lunban: number;
  }

  class Board {
    constructor(kaiju: { title: string; player: string[]; qijia: number });
    shan: { paishu: number; baopai: string[] };
    qipai(qipai: Events["qipai"]): void;
  }
  interface Board extends Standing {}

  class Game {
    constructor(players: { action(msg: Message, callback?: Callback): void }[], callback: null, rule: Rule, title: string);
    readonly model: Standing;
    _model: Standing;
    _paipu: Paipu;
    _reply: (Reply | undefined)[];
    _sync: boolean;
    _lianzhuang: boolean;
    kaiju(qijia: number): void;
    qipai(shan: Shan): void;
    delay(callback: () => void): void;
    call_players(type: string, msg: Message[], timeout?: number): void;
    reply(id: number, reply?: Reply): void;
    next(): void;
    last(): void;
    jieju(): void;
  }

  class Player {
    readonly model: Board;
    readonly shoupai: Shoupai;
    readonly he: He;
    readonly shan: Board["shan"];
    readonly hulepai: string[];
    _callback: Callback;
    _menfeng: number;
    _neng_rong: boolean;
    action(msg: Message, callback?: Callback): void;
    qipai(qipai: Events["qipai"]): void;
    dapai(dapai: Events["dapai"]): void;
    allow_hule(hand: Shoupai, p: string | null, hupai?: boolean): boolean;
    allow_lizhi(hand: Shoupai): string[] | false;
    allow_pingju(hand: Shoupai): boolean;
    /** Null unless the hand has just drawn or called. */
    get_dapai(hand: Shoupai): string[] | null;
    /** These two are null when the hand has just drawn or called. */
    get_chi_mianzi(hand: Shoupai, p: string): string[] | null;
    get_peng_mianzi(hand: Shoupai, p: string): string[] | null;
    get_gang_mianzi(hand: Shoupai, p?: string): string[] | null;
  }

  const Majiang: {
    rule(changes: Rule): Rule;
    Shoupai: typeof Shoupai;
    Shan: typeof Shan;
    Board: typeof Board;
    Game: typeof Game;
    Player: typeof Player;
    Util: {
      /** Steps to ready; -1 is a complete hand. */
      xiangting(hand: Shoupai): number;
      /** Null when the hand has just drawn. */
      tingpai(hand: Shoupai): string[] | null;
      hule_param(param: { rule: Rule } & Record<string, unknown>): object;
      /** Undefined when the hand is not complete. */
      hule(hand: Shoupai, ron: string | null, param: object): Score | undefined;
    };
  };
  export default Majiang;
  export type { Board, Callback, Events, He, Message, Reply, Rule, Score, Shoupai };
}
