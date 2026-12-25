import type { Message } from "@kobalab/majiang-core";
import type { Options, Reply } from "../src/engine.ts";
import { replayRound, Seat, shuffledWall, Table } from "../src/engine.ts";

/** Returns nothing useful to fall back to the default. */
export type Script = (options: Options, seat: Scripted) => Reply | false | 0 | "" | null | undefined;
export interface Spec { hands: string[]; draws?: string; dead?: Record<number, string> }

const tiles = (text: string) => (text.match(/[mpsz]\d+/g) || []).flatMap((g) => [...g.slice(1)].map((n) => g[0]! + n));

/**
 * A full 136-tile wall. hands: four 13-tile hands by seat wind; draws: live draws in order;
 * dead: dead-wall tiles by index (0.. replacement draws, 4 first indicator, 9 first ura indicator).
 */
export function wall({ hands, draws = "", dead = {} }: Spec) {
  const rest = shuffledWall("filler");
  const take = (p: string) => {
    const i = rest.indexOf(p);
    if (i < 0) throw new Error(`No ${p} left`);
    return rest.splice(i, 1)[0]!;
  };
  const dealt = hands.flatMap((h) => {
    const hand = tiles(h);
    if (hand.length !== 13) throw new Error(`${h} has ${hand.length} tiles`);
    return hand.map(take);
  });
  const live = tiles(draws).map(take);
  const tail = Object.fromEntries(Object.entries(dead).map(([i, p]) => [i, take(p)]));
  const deadWall = Array.from({ length: 14 }, (_, i) => tail[i] || rest.pop()!);
  return [...deadWall, ...rest, ...[...dealt, ...live].reverse()];
}

/** A seat scripted by decide(options, seat); it throws away the drawn tile unless told otherwise. */
export class Scripted extends Seat {
  script: Script | undefined;
  constructor(script?: Script) { super(); this.script = script; }
  decide(options: Options): Reply {
    return (this.script && this.script(options, this)) || (options.turn ? { dapai: options.dapai[options.dapai.length - 1] } : {});
  }
}

/** Play one fixed hand with seat 0 as East and return what happened. */
export function playHand(spec: Spec, scripts: (Script | undefined)[] = [], setup = {}) {
  const seats = [0, 1, 2, 3].map((id) => new Scripted(scripts[id]));
  const table = new Table(seats, { seed: "fixed", qijia: 0, walls: [wall(spec)] });
  table.step();
  Object.assign(table.model, setup);
  while (table.step());
  const record = table.record();
  const log = replayRound(record, 0), { result } = record.rounds[0]!;
  return { table, log, result, events: result.events };
}

export const won = (how?: "ron"): Script => (o) => (o.hule && (!how || !o.turn)) && { hule: "-" };
export const yakuOf = (event: Message | undefined) => event!.hule!.hupai!.map((h) => h.name);
