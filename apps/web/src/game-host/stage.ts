/**
 * The messages of a game that is played at the table of the scene. The game keeps its rules to itself and only says how
 * the whole table looks. Everything here comes from an uploaded package, so each part is checked and copied.
 */
const STAGE_MESSAGE = 'anify.game.stage';
const SHOW_MESSAGE = 'anify.game.show';
export const PICK_MESSAGE = 'anify.game.pick';
export const CHOOSE_MESSAGE = 'anify.game.choose';

type Triple = [number, number, number];

/** Sent once. `model` is a glb: its root node `place` is the surroundings, and every other root node is a piece. */
export interface Stage {
  model: ArrayBuffer;
  /** The opponents: right, opposite, left. A single one sits opposite. */
  seats: { name: string }[];
}

/** Metres and degrees as in glTF, from the middle of the table top, with the player at +Z. A turn goes around Z, then X, then Y. */
export type StageObject = { id: string; piece: string; touch?: true } & (
  | { at: Triple; turn?: Triple; scale?: number }
  /** A place in the player's hand, in two rows of seven at the bottom of the screen. */
  | { hand: number; raised?: true }
);
export interface StageSeat { note?: string; say?: string }
export interface StageChoice { id: string; label: string; strong?: true; pieces?: string[] }
export interface StagePanel { title: string; text?: string; table?: string[][] }

/** The whole table, not a difference. An object with a known ID moves to its new place within `ms`. */
export interface Show {
  ms: number;
  objects: StageObject[];
  seats: StageSeat[];
  status: string;
  choices: StageChoice[];
  panel?: StagePanel;
}

const MAX_STAGE_MODEL = 3 * 1024 * 1024;
export const MAX_CHOICES = 8;
/** The same rule for every ID and piece as in scene-bridge.js of apps/ue. The scene also tells two of them apart only by more than their case. */
const ID = /^\P{Cc}{1,64}$/u;

type Fields = Record<string, unknown>;

class StageError extends Error {}

function check(right: boolean, what: string): asserts right {
  if (!right) throw new StageError(what);
}
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
function text(value: unknown, max: number, what: string): string {
  check(typeof value === 'string' && value.length <= max, `${what} must be a text of at most ${max} characters`);
  return value;
}
function name(value: unknown, max: number, what: string): string {
  check(text(value, max, what).trim() !== '', `${what} is empty`);
  return value as string;
}
function identifier(value: unknown, what: string): string {
  check(typeof value === 'string' && ID.test(value), `${what} must be 1 to 64 characters without control characters`);
  return value;
}
function number(value: unknown, min: number, max: number, what: string): number {
  check(typeof value === 'number' && value >= min && value <= max, `${what} must be a number from ${min} to ${max}`);
  return value;
}
function list<T>(value: unknown, max: number, what: string, read: (entry: unknown, what: string) => T): T[] {
  check(Array.isArray(value) && value.length <= max, `${what} must be a list of at most ${max}`);
  return value.map((entry: unknown, at) => read(entry, `${what}[${at}]`));
}
const entries = <T>(value: unknown, max: number, what: string, read: (entry: Fields, what: string) => T) => list(value, max, what, (entry, place) => {
  check(isFields(entry), `${place} must be an object`);
  return read(entry, place);
});
function triple(value: unknown, limit: number, what: string): Triple {
  check(Array.isArray(value) && value.length === 3, `${what} must be three numbers`);
  return value.map((part) => number(part, -limit, limit, what)) as Triple;
}
function uniqueIds(ids: string[], what: string) {
  unique(ids.map((id) => id.toLowerCase()), what);
}
function unique(values: unknown[], what: string) {
  check(new Set(values).size === values.length, `${what} appear twice`);
}

interface Gltf {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: { name?: string }[];
  animations?: unknown;
  buffers?: object[];
  images?: object[];
  materials?: object[];
}

/** Reads a glb of one JSON part and at most one binary part, so that every reader of the file sees the same JSON. */
function readGltf(model: ArrayBuffer): Gltf {
  const data = new DataView(model);
  try {
    const end = 20 + data.getUint32(12, true);
    check(data.getUint32(0, true) === 0x46546c67 && data.getUint32(8, true) === model.byteLength && data.getUint32(16, true) === 0x4e4f534a, 'no glb');
    check(end === model.byteLength || (data.getUint32(end + 4, true) === 0x004e4942 && end + 8 + data.getUint32(end, true) === model.byteLength), 'other parts');
    return JSON.parse(new TextDecoder().decode(new Uint8Array(model, 20, end - 20))) as Gltf;
  } catch {
    throw new StageError('model is not a glb');
  }
}

/** The names of the pieces. The page draws them too, so the model brings all its data along. The scene checks the shapes. */
function readPieces(model: ArrayBuffer): string[] {
  const { scene = 0, scenes, nodes, animations, buffers = [], images = [], materials = [] } = readGltf(model);
  check(animations === undefined, 'model has animations');
  for (const [part, value] of Object.entries({ buffers, images, materials })) check(Array.isArray(value) && value.every(isFields), `model has wrong ${part}`);
  check(buffers.length <= 1, 'model has more than one buffer');
  check(![...buffers, ...images].some((source) => 'uri' in source), 'model has a buffer or picture outside the file');
  JSON.stringify(materials, (key, value: unknown) => {
    check(!/Texture$/i.test(key) || key === 'baseColorTexture' || key === 'emissiveTexture', `model has a ${key}, and only baseColorTexture and emissiveTexture are used`);
    return value;
  });
  let names: string[];
  try {
    names = scenes[scene]!.nodes.map((at) => nodes[at]!.name ?? '').filter(Boolean);
  } catch {
    throw new StageError('model has no scene');
  }
  uniqueIds(names.map((piece) => identifier(piece, 'the name of a piece')), 'pieces with one name');
  return names.filter((piece) => piece !== 'place');
}

const isMessage = (value: unknown, type: string): value is Fields => isFields(value) && value.type === type && value.v === 1;

/** Null for another message. Throws when the game breaks the contract. */
export function parseStage(message: unknown): (Stage & { pieces: Set<string> }) | null {
  if (!isMessage(message, STAGE_MESSAGE)) return null;
  const { model, seats } = message;
  check(model instanceof ArrayBuffer && model.byteLength <= MAX_STAGE_MODEL, `model must be an ArrayBuffer of at most ${MAX_STAGE_MODEL} bytes`);
  return {
    model,
    seats: entries(seats, 3, 'seats', (seat, what) => ({ name: name(seat.name, 24, `${what}.name`) })),
    pieces: new Set(readPieces(model)),
  };
}

export function parseShow(message: unknown, stage: Pick<Stage, 'seats'> & { pieces: Set<string> }): Show | null {
  if (!isMessage(message, SHOW_MESSAGE)) return null;
  const known = (value: unknown, what: string) => {
    check(typeof value === 'string' && stage.pieces.has(value), `${what} is not a piece of the model`);
    return value;
  };
  const objects = entries(message.objects, 300, 'objects', (object, what): StageObject => {
    const base = {
      id: identifier(object.id, `${what}.id`),
      piece: known(object.piece, `${what}.piece`),
      ...(object.touch === true && { touch: true as const }),
    };
    if (object.hand === undefined) {
      return {
        ...base,
        at: triple(object.at, 10, `${what}.at`),
        ...(object.turn !== undefined && { turn: triple(object.turn, 3600, `${what}.turn`) }),
        ...(object.scale !== undefined && { scale: number(object.scale, 0.25, 4, `${what}.scale`) }),
      };
    }
    check(Number.isInteger(object.hand), `${what}.hand must be a whole number`);
    return { ...base, hand: number(object.hand, 0, 13, `${what}.hand`), ...(object.raised === true && { raised: true as const }) };
  });
  uniqueIds(objects.map(({ id }) => id), 'objects with one id');
  unique(objects.flatMap((object) => 'hand' in object ? [object.hand] : []), 'places in the hand');
  const choices = entries(message.choices, MAX_CHOICES, 'choices', (choice, what): StageChoice => ({
    id: identifier(choice.id, `${what}.id`),
    label: name(choice.label, 24, `${what}.label`),
    ...(choice.strong === true && { strong: true as const }),
    ...(choice.pieces !== undefined && {
      pieces: list(choice.pieces, 4, `${what}.pieces`, known),
    }),
  }));
  uniqueIds(choices.map(({ id }) => id), 'choices with one id');
  const { panel } = message;
  check(panel === undefined || isFields(panel), 'panel must be an object');
  return {
    ms: number(message.ms, 0, 10_000, 'ms'),
    objects,
    seats: entries(message.seats, stage.seats.length, 'seats', (seat, what) => ({
      ...(seat.note !== undefined && { note: text(seat.note, 40, `${what}.note`) }),
      ...(seat.say !== undefined && { say: text(seat.say, 60, `${what}.say`) }),
    })),
    status: text(message.status, 160, 'status'),
    choices,
    ...(panel && {
      panel: {
        title: name(panel.title, 40, 'panel.title'),
        ...(panel.text !== undefined && { text: text(panel.text, 4000, 'panel.text') }),
        ...(panel.table !== undefined && {
          table: list(panel.table, 20, 'panel.table', (row, what) => list(row, 6, what, (cell, place) => text(cell, 40, place))),
        }),
      },
    }),
  };
}
