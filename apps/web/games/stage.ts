// What a game at the table of the apartment needs besides its rules: the messages, and a model made of coloured boxes.
import type { Show, Stage } from "../src/game-host/stage.ts";

interface Player {
  /** `language` is the one that the page is in. */
  onStart: (language: "zh" | "en") => void;
  onPick: (id: string) => void;
  onChoose: (id: string) => void;
  onPause?: (paused: boolean) => void;
}

/** Connects to the page around the game. Nothing may be sent before `onStart`. */
export function connect({ onStart, onPick, onChoose, onPause }: Player) {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }: MessageEvent<{ type: string; id: string; language: "zh" | "en" }>) => {
    switch (data.type) {
      case "anify.game.start": return onStart(data.language);
      case "anify.game.pick": return onPick(data.id);
      case "anify.game.choose": return onChoose(data.id);
      case "anify.game.pause": return onPause?.(true);
      case "anify.game.resume": return onPause?.(false);
    }
  };
  if (window.parent !== window) window.parent.postMessage({ type: "anify.game.ready", v: 1 }, "*", [port2]);
  return {
    stage: (stage: Stage) => port1.postMessage({ type: "anify.game.stage", v: 1, ...stage }),
    show: (show: Show) => port1.postMessage({ type: "anify.game.show", v: 1, ...show }),
    /** The page asks the player first, and ends the game itself. */
    exit: () => port1.postMessage({ type: "anify.game.exit", v: 1 }),
  };
}

type Triple = [number, number, number];
/** Sizes in metres, as in glTF: X to the right, Y up, and the front of a piece looks to +Z. `lean` turns it around Z in degrees. */
export interface Box { size: Triple; at?: Triple; lean?: number; color: string }

const SIDES: [normal: Triple, right: Triple, up: Triple][] = [
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
];
const linear = (hex: string) => [1, 3, 5].map((at) => (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2);

/** A glb with one root node for each name. `place` is the surroundings, and the others are the pieces. */
export function model(parts: { place: Box[] } & Record<string, Box[]>): ArrayBuffer {
  const chunks: Uint8Array[] = [], bufferViews: object[] = [], accessors: object[] = [], materials: object[] = [];
  let size = 0;
  const add = (data: Uint8Array) => {
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: data.length });
    chunks.push(data, new Uint8Array(-data.length & 3));
    size += data.length + (-data.length & 3);
    return bufferViews.length - 1;
  };
  const accessor = (values: number[], type: string, extra = {}) => accessors.push({
    bufferView: add(new Uint8Array(type === "SCALAR" ? new Uint16Array(values).buffer : new Float32Array(values).buffer)),
    componentType: type === "SCALAR" ? 5123 : 5126, count: values.length / (type === "SCALAR" ? 1 : 3), type, ...extra,
  }) - 1;

  const known = new Map<string, number>();
  const material = (color: string) => {
    if (!known.has(color)) known.set(color, materials.push({
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.7, baseColorFactor: [...linear(color), 1] },
    }) - 1);
    return known.get(color)!;
  };

  const meshes = Object.values(parts).map((boxes) => {
    // One primitive for each colour.
    const groups = new Map<string, { position: number[]; normal: number[]; index: number[] }>();
    for (const { size: sizes, at = [0, 0, 0], lean = 0, color } of boxes) {
      const [sin, cos] = [Math.sin(lean * Math.PI / 180), Math.cos(lean * Math.PI / 180)];
      const turned = ([x, y, z]: number[]) => [x! * cos - y! * sin, x! * sin + y! * cos, z!];
      if (!groups.has(color)) groups.set(color, { position: [], normal: [], index: [] });
      const group = groups.get(color)!;
      SIDES.forEach(([normal, right, up]) => {
        const first = group.position.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          group.position.push(...turned(normal.map((part, axis) => (part + u * right[axis]! + v * up[axis]!) * sizes[axis]! / 2)).map((part, axis) => part + at[axis]!));
          group.normal.push(...turned(normal));
        }
        group.index.push(...[0, 1, 2, 0, 2, 3].map((corner) => first + corner));
      });
    }
    return {
      primitives: [...groups].map(([color, { position, normal, index }]) => {
        const along = (axis: number) => position.filter((_, at) => at % 3 === axis);
        return {
          attributes: {
            POSITION: accessor(position, "VEC3", { min: [0, 1, 2].map((axis) => Math.fround(Math.min(...along(axis)))), max: [0, 1, 2].map((axis) => Math.fround(Math.max(...along(axis)))) }),
            NORMAL: accessor(normal, "VEC3"),
          },
          indices: accessor(index, "SCALAR"),
          material: material(color),
        };
      }),
    };
  });
  const text = new TextEncoder().encode(JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: meshes.map((_, at) => at) }],
    nodes: Object.keys(parts).map((name, mesh) => ({ name, mesh })), meshes, materials, accessors, bufferViews, buffers: [{ byteLength: size }],
  }));
  const json = new Uint8Array(text.length + (-text.length & 3)).fill(32);
  json.set(text);
  const file = new Uint8Array(28 + json.length + size), data = new DataView(file.buffer);
  [0x46546c67, 2, file.length, json.length, 0x4e4f534a].forEach((word, at) => data.setUint32(at * 4, word, true));
  file.set(json, 20);
  data.setUint32(20 + json.length, size, true);
  data.setUint32(24 + json.length, 0x004e4942, true);
  let at = 28 + json.length;
  for (const chunk of chunks) { file.set(chunk, at); at += chunk.length; }
  return file.buffer;
}
