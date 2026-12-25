"use strict";
const { Table, Seat, shuffledWall, replayRound } = require("../src/engine");

const tiles = (text) => (text.match(/[mpsz]\d+/g) || []).flatMap((g) => [...g.slice(1)].map((n) => g[0] + n));

/**
 * A full 136-tile wall. hands: four 13-tile hands by seat wind; draws: live draws in order;
 * dead: dead-wall tiles by index (0.. replacement draws, 4 first indicator, 9 first ura indicator).
 */
function wall({ hands, draws = "", dead = {} }) {
  const rest = shuffledWall("filler");
  const take = (p) => {
    const i = rest.indexOf(p);
    if (i < 0) throw new Error(`No ${p} left`);
    return rest.splice(i, 1)[0];
  };
  const dealt = hands.flatMap((h) => {
    const hand = tiles(h);
    if (hand.length !== 13) throw new Error(`${h} has ${hand.length} tiles`);
    return hand.map(take);
  });
  const live = tiles(draws).map(take);
  const tail = Object.fromEntries(Object.entries(dead).map(([i, p]) => [i, take(p)]));
  const deadWall = Array.from({ length: 14 }, (_, i) => tail[i] || rest.pop());
  return [...deadWall, ...rest, ...[...dealt, ...live].reverse()];
}

/** A seat scripted by decide(options, seat); it throws away the drawn tile unless told otherwise. */
class Scripted extends Seat {
  constructor(script) { super(); this.script = script; }
  decide(options) {
    return (this.script && this.script(options, this)) || (options.turn ? { dapai: options.dapai[options.dapai.length - 1] } : {});
  }
}

/** Play one fixed hand with seat 0 as East and return what happened. */
function playHand(spec, scripts = [], setup = {}) {
  const seats = [0, 1, 2, 3].map((id) => new Scripted(scripts[id]));
  const table = new Table(seats, { seed: "fixed", qijia: 0, walls: [wall(spec)] });
  table.step();
  Object.assign(table.model, setup);
  while (table.step());
  const record = table.record();
  const log = replayRound(record, 0);
  return { table, seats, record, log, result: record.rounds[0].result, events: record.rounds[0].result.events };
}

const won = (seat, how) => (o) => (o.hule && (!how || !!o.turn === (how === "tsumo"))) && { hule: "-" };
const yakuOf = (event) => event.hule.hupai.map((h) => h.name);

module.exports = { tiles, wall, playHand, Scripted, won, yakuOf };
