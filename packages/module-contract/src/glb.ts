// What the checks of a room and of the model of a character share: opening a glTF binary file, its pictures, its scene and its size.
import { z } from 'zod';
import { MAX_ISSUES } from './issues.ts';
import { MAX_DEPTH, readJson } from './json.ts';
import { readPicture } from './picture.ts';

export const MAX_NODES = 4096;
export const NO_GLB = `is not a glTF 2.0 binary file with one JSON and one binary chunk, or its JSON nests more than ${MAX_DEPTH} levels`;

export const index = z.int().nonnegative();
export const count = z.int().positive();
const numbers = (length: number) => z.array(z.number()).length(length).optional();
export const extensions = z.record(z.string(), z.unknown()).optional();
export const name = z.string().optional();
export const list = <T extends z.ZodType>(entry: T) => z.array(entry).default([]);
export const textureInfo = z.object({ extensions, index: index.optional() }).optional();

/** The part of glTF that matters to both. Fields that are not listed are ignored, as in the scene. */
export const gltf = z.object({
  extensionsUsed: list(z.string()),
  extensionsRequired: list(z.string()),
  scene: index.default(0),
  scenes: list(z.object({ nodes: list(index) })),
  nodes: list(z.object({
    name, extensions, mesh: index.optional(), skin: index.optional(), children: list(index),
    matrix: numbers(16), translation: numbers(3), rotation: numbers(4), scale: numbers(3),
  })),
  meshes: list(z.object({
    primitives: z.array(z.object({
      extensions, mode: index.default(4), material: index.optional(), indices: index.optional(), attributes: z.record(z.string(), index),
    })).min(1),
  })),
  textures: list(z.object({ extensions, source: index.optional() })),
  images: list(z.object({ name, uri: z.unknown().optional(), bufferView: index.optional() })),
  accessors: list(z.object({
    bufferView: index.optional(), byteOffset: index.default(0), componentType: z.int(), count, type: z.string(), sparse: z.unknown().optional(),
  })),
  bufferViews: list(z.object({ extensions, buffer: index, byteOffset: index.default(0), byteLength: count, byteStride: count.optional() })),
  buffers: list(z.object({ extensions, uri: z.unknown().optional() })),
});
type Gltf = z.infer<typeof gltf>;
type Node = Gltf['nodes'][number];

export const called = (kind: string, at: number, entry?: { name?: string }) => `${kind}[${at}]${entry?.name ? ` "${entry.name}"` : ''}`;
export const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The JSON and the binary chunk, or nothing when this is no glTF 2.0 binary file. */
export function openGlb(glb: Uint8Array): { json: unknown; binary: Uint8Array } | undefined {
  const data = viewOf(glb);
  try {
    const end = 20 + data.getUint32(12, true);
    const binary = glb.subarray(end + 8, end + 8 + data.getUint32(end, true));
    if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2 || data.getUint32(16, true) !== 0x4e4f534a
      || data.getUint32(end + 4, true) !== 0x004e4942 || binary.length !== data.getUint32(end, true)) return undefined;
    const json = readJson(glb.subarray(20, end));
    return json === undefined ? undefined : { json, binary };
  } catch {
    return undefined;
  }
}

export function viewBytes(file: Pick<Gltf, 'bufferViews'>, binary: Uint8Array, at?: number): Uint8Array | undefined {
  const view = file.bufferViews[at ?? -1];
  return view && view.buffer === 0 && view.byteOffset + view.byteLength <= binary.length
    ? binary.subarray(view.byteOffset, view.byteOffset + view.byteLength) : undefined;
}

type Kind = NonNullable<ReturnType<typeof readPicture>>['kind'];
/** Looks only at the headers of the pictures. `pixels` is for all of them together. */
export function pictureIssues(file: Pick<Gltf, 'images' | 'bufferViews'>, binary: Uint8Array, limits: { within: string; kinds: Kind[]; side: number; pixels: number; such: string }): string[] {
  const issues: string[] = [];
  let pixels = 0;
  file.images.forEach((image, at) => {
    const label = called('images', at, image);
    const bytes = image.uri === undefined ? viewBytes(file, binary, image.bufferView) : undefined;
    if (!bytes) return issues.push(`${label} must be stored inside ${limits.within}`);
    const { kind, size } = readPicture(bytes) ?? {};
    if (!kind || !size || !limits.kinds.includes(kind)) return issues.push(`${label} is not a ${limits.kinds.join(' or ')} picture`);
    if (Math.max(...size) > limits.side || Math.min(...size) < 1) issues.push(`${label} is ${size.join('×')} pixels; each side must be 1 to ${limits.side}`);
    pixels += size[0] * size[1];
  });
  if (pixels > limits.pixels) issues.push(`has ${pixels} pixels in all its pictures; the maximum is ${limits.pixels}, such as ${limits.such}`);
  return issues;
}

/** Goes through the scene from its roots and adds to `issues` which nodes are missing or come twice, such as in a circle. `visit` gives what the children of a node get. */
export function walk<T>(file: Pick<Gltf, 'scene' | 'scenes' | 'nodes'>, issues: string[], root: T, visit: (node: Node, label: string, parent: T) => T): void {
  const seen = new Set<number>();
  const waiting = (file.scenes[file.scene]?.nodes ?? []).map((at) => ({ at, parent: root }));
  for (let next = waiting.pop(); next && issues.length < MAX_ISSUES; next = waiting.pop()) {
    const node = file.nodes[next.at];
    const label = called('nodes', next.at, node);
    if (!node || seen.has(next.at)) { issues.push(node ? `${label} is in the scene more than once` : `${label} does not exist`); continue; }
    seen.add(next.at);
    const parent = visit(node, label, next.parent);
    for (const at of node.children) waiting.push({ at, parent });
  }
}

/** Whether the scene is too large. Counted without reading a mesh, because a small file can use one large mesh thousands of times. */
export function sizeIssues(file: Pick<Gltf, 'accessors' | 'meshes'>, drawn: { label: string; mesh: number }[], limits: { triangles: number; vertices: number }): string[] {
  const countOf = (at?: number) => file.accessors[at ?? -1]?.count ?? 0;
  const sizes = file.meshes.map(({ primitives }) => ({
    triangles: primitives.reduce((sum, { indices, attributes }) => sum + countOf(indices ?? attributes.POSITION) / 3, 0),
    vertices: primitives.reduce((sum, { attributes }) => sum + countOf(attributes.POSITION), 0),
  }));
  return (['triangles', 'vertices'] as const).flatMap((unit) => {
    const sizeOf = ({ mesh }: { mesh: number }) => sizes[mesh]?.[unit] ?? 0;
    const total = drawn.reduce((sum, node) => sum + sizeOf(node), 0);
    if (total <= limits[unit]) return [];
    const largest = drawn.reduce((a, b) => sizeOf(b) > sizeOf(a) ? b : a);
    return [`has ${Math.ceil(total)} ${unit}; the maximum is ${limits[unit]}, and the most are in ${largest.label} with ${Math.ceil(sizeOf(largest))}`];
  });
}
