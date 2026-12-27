// Where the tiles lie, from what the player may see. Lengths are in metres on a table that is 1.04 wide inside its frame.
import type { Board } from "@kobalab/majiang-core";
import type { StageObject } from "../../../src/game-host/stage.ts";
import { isClosedKan } from "../../riichi/src/engine.ts";
import { splitHand } from "../../riichi/src/hand.ts";
import type { Match } from "../../riichi/src/match.ts";
import { meldTiles } from "../../riichi/src/names.ts";

/** The step from tile to tile in riichi.glb, and how high and deep a tile is for its width. */
const TILE = 0.034, HEIGHT = 1.35, DEPTH = 0.75;
const BACK = "back";

// The four rivers turn around the middle like a pinwheel. Beside each river is a free corner, which takes the melds of that player.
// On a phone 390 points wide a tile is 20 to 22 points wide in the river of the player, and 16 to 18 in the one opposite.
// Four rows and the melds behind them leave no room for larger tiles.
const RIVER = 0.06, RIVER_EDGE = 0.106, COLUMNS = 6, ROWS = 4;
const MELD = 0.045, MELD_RIGHT = 0.478, MELD_FRONT = 0.468, MELD_STEP = 0.0625;
const HAND_LEFT = -0.4, HAND = 0.5;
const DEALER: [x: number, z: number] = [-0.16, 0.44];
// On the plate in the middle, which is a little higher than the felt.
const DORA = 0.056, DORA_ROOM = 0.155, STICK = 0.088, PLATE = 0.007;

type Pose = "stands" | "faceUp" | "faceDown" | "sideways";
type Placed = StageObject & { zone: string };
const TURNS: Record<Pose, [x: number, z: number]> = { stands: [0, 0], faceUp: [-90, 0], faceDown: [90, 0], sideways: [-90, 90] };
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Something as the player on that side would lay it: x to their right, z towards them. */
function put(side: number, zone: string, piece: string, x: number, y: number, z: number, [turnX, turnZ]: [number, number], scale = 1): Placed {
  const [sin, cos] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[side]!;
  return {
    id: "", zone: `${zone}${side}`, piece, at: [round(x * cos + z * sin), round(y), round(z * cos - x * sin)], turn: [turnX, side * 90, turnZ],
    ...(scale !== 1 && { scale: round(scale) }),
  };
}

function tile(side: number, zone: string, p: string, pose: Pose, x: number, z: number, width = TILE, floor = 0): Placed {
  return put(side, zone, p === "_" ? BACK : p.slice(0, 2), x, floor + width * (pose === "stands" ? HEIGHT : DEPTH) / 2, z, TURNS[pose], width / TILE);
}

function seat(board: Board, l: number): Placed[] {
  const side = board.player_id[l]!;
  const { _fulou: melds, _bingpai: closed, lizhi } = board.shoupai[l]!;
  const placed: Placed[] = [];

  // A tile that somebody took is no longer in the river. The tile of a riichi lies across, and the next one takes its place when it is gone.
  let across = false, x = 0;
  for (const raw of board.he[l]!._pai) {
    across ||= raw.includes("*");
    if (/[+=-]$/.test(raw)) continue;
    const at = placed.length, row = Math.min(Math.floor(at / COLUMNS), ROWS - 1);
    if (at === row * COLUMNS) x = -RIVER_EDGE;
    const width = RIVER * (across ? HEIGHT : 1);
    placed.push(tile(side, "river", raw, across ? "sideways" : "faceUp", x + width / 2, RIVER_EDGE + (row + 0.5) * RIVER * HEIGHT, RIVER));
    x += width;
    across = false;
  }

  melds.forEach((meld, row) => {
    const claimed = meld.slice(1).replace(/\d(?=[+=-])/, "*").replace(/[+=-]/g, "").indexOf("*");
    const tiles = meldTiles(meld);
    let left = MELD_RIGHT - MELD * (tiles.length + (claimed < 0 ? 0 : HEIGHT - 1));
    tiles.forEach((p, at) => {
      const width = MELD * (at === claimed ? HEIGHT : 1);
      const hidden = isClosedKan(meld) && (at === 0 || at === 3);
      placed.push(tile(side, "meld", hidden ? "_" : p, hidden ? "faceDown" : at === claimed ? "sideways" : "faceUp", left + width / 2, MELD_FRONT - row * MELD_STEP, MELD));
      left += width;
    });
  });

  if (side !== 0) {
    const { tiles, drawn } = splitHand(board.shoupai[l]!);
    // A hand is shown at the end of a round, and then it lies open.
    const pose = closed._ === 0 ? "faceUp" : "stands";
    tiles.forEach((p, at) => placed.push(tile(side, "hand", p, pose, HAND_LEFT + (at + 0.5) * TILE, HAND)));
    if (drawn) placed.push(tile(side, "hand", drawn, pose, HAND_LEFT + (tiles.length + 0.9) * TILE, HAND));
  }
  if (lizhi) placed.push(put(side, "stick", "riichi-stick", 0, PLATE + 0.0028, STICK, TURNS.faceUp));
  if (l === 0) placed.push(put(side, "dealer", "dealer", DEALER[0], 0.0045, DEALER[1], TURNS.faceUp));
  return placed;
}

/** Everything on the table. The wall is not there, because it would take the room that a phone needs to show the rivers large. */
export function layTable(board: Board): Placed[] {
  const { baopai } = board.shan;
  const width = Math.min(DORA, DORA_ROOM / baopai.length);
  return [
    ...[0, 1, 2, 3].flatMap((l) => seat(board, l)),
    ...baopai.map((p, at) => tile(0, "dora", p, "faceUp", (at - (baopai.length - 1) / 2) * width, 0, width, PLATE)),
  ];
}

const layHand = (match: Match): Placed[] => match.slots.flatMap((slot, hand) => (slot ? [{
  id: "", zone: "hand0", piece: slot.p, hand,
  ...(hand === match.selected && { raised: true as const }), ...((!match.choosing || match.canDiscard(hand)) && { touch: true as const }),
}] : []));

const placeOf = (object: Placed) => ("at" in object ? object.at.join() : "");

/**
 * Gives every tile the ID of the tile it was before, so that the scene moves it instead of putting a new one there.
 * A tile stays the same one within its zone. What is left over has moved: it is the same tile, or one of that player that nobody could see.
 */
export class Tiles {
  #last: Placed[] = [];
  #ids = 0;

  /** A new hand is dealt, and none of the old tiles may fly into it. */
  clear() { this.#last = []; }

  /** The place in the hand of the tile with this ID. */
  slotOf(id: string) {
    const object = this.#last.find((tile) => tile.id === id);
    return object && "hand" in object ? object.hand : undefined;
  }

  arrange(match: Match): StageObject[] {
    const next = [...layHand(match), ...layTable(match.human.model)];
    const left = [...this.#last];
    for (const same of [
      (a: Placed, b: Placed) => a.zone === b.zone && a.piece === b.piece && placeOf(a) === placeOf(b),
      (a: Placed, b: Placed) => a.zone === b.zone && a.piece === b.piece,
      (a: Placed, b: Placed) => a.piece === b.piece && a.zone !== "dora0" && b.zone !== "dora0",
      (a: Placed, b: Placed) => a.piece === BACK && a.zone.slice(-1) === b.zone.slice(-1) && !/^(dora|stick|dealer)/.test(b.zone),
    ]) {
      for (const object of next) {
        const at = object.id ? -1 : left.findIndex((old) => same(old, object));
        if (at >= 0) object.id = left.splice(at, 1)[0]!.id;
      }
    }
    for (const object of next) object.id ||= `tile-${this.#ids++}`;
    this.#last = next;
    return next.map(({ zone: _, ...object }) => object);
  }
}
