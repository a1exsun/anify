// Checks a room: room.json against room.ts, and room.glb against what the scene can load and a phone can draw.
import { z } from 'zod';
import { explain, MAX_ISSUES } from './issues.ts';
import { MAX_DEPTH, readJson } from './json.ts';
import { readPicture } from './picture.ts';
import { room as roomFormat, type Room } from './room.ts';

export const MAX_MODEL_BYTES = 3 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 100_000;
const MAX_NODES = 4096;
const MAX_TRIANGLES = 100_000;
const MAX_VERTICES = 3 * MAX_TRIANGLES;
const MAX_MATERIALS = 25;
/** Two for each material. */
const MAX_IMAGES = 2 * MAX_MATERIALS;
const MAX_LIGHTS = 4;
/** How many names of objects one issue lists. */
const MAX_NAMES = 20;
const MAX_CANDELA = 100;
const MAX_IMAGE_SIDE = 2048;
const MAX_PIXELS = 2048 * 2048;
/** In metres: how far the room may reach from its origin, and a position from that of its node. */
const [MAX_REACH, MAX_POSITION] = [200, 10_000];
const LIGHTS = 'KHR_lights_punctual';
/** How far the floor may be below the spawn, and above it because of rounding. */
const [MAX_DROP, MAX_SINK] = [0.5, 0.1];

const index = z.int().nonnegative();
const count = z.int().positive();
const numbers = (length: number) => z.array(z.number()).length(length).optional();
const extensions = z.record(z.string(), z.unknown()).optional();
const name = z.string().optional();
const list = <T extends z.ZodType>(entry: T) => z.array(entry).default([]);
const textureInfo = z.object({ extensions, index: index.optional() }).optional();

/** The part of glTF that matters here. Fields that are not listed are ignored, as in the scene. */
const gltf = z.object({
  extensionsUsed: list(z.string()),
  extensionsRequired: list(z.string()),
  animations: list(z.unknown()),
  skins: list(z.unknown()),
  scene: index.default(0),
  scenes: list(z.object({ nodes: list(index) })),
  nodes: list(z.object({
    name, extensions, mesh: index.optional(), children: list(index),
    matrix: numbers(16), translation: numbers(3), rotation: numbers(4), scale: numbers(3),
  })),
  meshes: list(z.object({
    primitives: z.array(z.object({
      extensions, mode: index.default(4), material: index.optional(), indices: index.optional(), attributes: z.record(z.string(), index),
    })).min(1),
  })),
  materials: list(z.object({
    name, extensions, alphaMode: z.string().default('OPAQUE'), emissiveTexture: textureInfo,
    pbrMetallicRoughness: z.object({ baseColorTexture: textureInfo }).optional(),
  })),
  textures: list(z.object({ extensions, source: index.optional() })),
  images: list(z.object({ name, uri: z.unknown().optional(), bufferView: index.optional() })),
  accessors: list(z.object({
    bufferView: index.optional(), byteOffset: index.default(0), componentType: z.int(), count, type: z.string(), sparse: z.unknown().optional(),
  })),
  bufferViews: list(z.object({ extensions, buffer: index, byteOffset: index.default(0), byteLength: count, byteStride: count.optional() })),
  buffers: list(z.object({ uri: z.unknown().optional() })),
  extensions: z.object({ [LIGHTS]: z.object({ lights: list(z.object({ type: z.string(), intensity: z.number().default(1) })) }).optional() }).optional(),
});
type Gltf = z.infer<typeof gltf>;
type Point = [number, number, number];
type Shape = { points: Point[]; indices: number[] };

const called = (kind: string, at: number, entry?: { name?: string }) => `${kind}[${at}]${entry?.name ? ` "${entry.name}"` : ''}`;
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The JSON and the binary chunk, or nothing when this is no glTF 2.0 binary file. */
function open(glb: Uint8Array): { json: unknown; binary: Uint8Array } | undefined {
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

function fileIssues(file: Gltf, binary: Uint8Array): string[] {
  const issues: string[] = [];
  const places = new Map<string, string[]>([...file.extensionsUsed, ...file.extensionsRequired].map((extension) => [extension, []]));
  const use = (place: string, holder?: { extensions?: Record<string, unknown> }) => {
    for (const extension of Object.keys(holder?.extensions ?? {})) {
      if (!places.has(extension)) places.set(extension, []);
      places.get(extension)!.push(place);
    }
  };
  file.nodes.forEach((node, at) => use(called('nodes', at, node), node));
  file.meshes.forEach(({ primitives }, at) => primitives.forEach((primitive) => use(called('meshes', at), primitive)));
  file.materials.forEach((material, at) => {
    use(called('materials', at, material), material);
    for (const texture of [material.emissiveTexture, material.pbrMetallicRoughness?.baseColorTexture]) {
      use(called('materials', at, material), texture);
      if (texture && !file.images[file.textures[texture.index ?? -1]?.source ?? -1]) issues.push(`${called('materials', at, material)} uses textures[${texture.index}], which does not exist or has no image`);
    }
    if (material.alphaMode !== 'OPAQUE') issues.push(`${called('materials', at, material)} is transparent (alphaMode ${material.alphaMode}); only OPAQUE is allowed`);
  });
  file.textures.forEach((texture, at) => use(called('textures', at), texture));
  file.bufferViews.forEach((view, at) => use(called('bufferViews', at), view));
  places.delete(LIGHTS);
  for (const [extension, users] of places) issues.push(`uses the extension ${extension}${users.length ? ` in ${[...new Set(users)].join(', ')}` : ''}; only ${LIGHTS} is allowed`);
  if (file.animations.length) issues.push(`has ${file.animations.length} animations; none are allowed`);
  if (file.skins.length) issues.push(`has ${file.skins.length} skins; none are allowed`);
  if (file.buffers.length !== 1 || file.buffers[0]!.uri !== undefined) issues.push('must hold all its data in the one binary chunk, without other files');

  let pixels = 0;
  file.images.forEach((image, at) => {
    const label = called('images', at, image);
    const bytes = image.uri === undefined ? viewBytes(file, binary, image.bufferView) : undefined;
    if (!bytes) return issues.push(`${label} must be stored inside room.glb`);
    const { kind, size } = readPicture(bytes) ?? {};
    if (!size || kind === 'WebP') return issues.push(`${label} is not a PNG or JPEG picture`);
    if (Math.max(...size) > MAX_IMAGE_SIDE || Math.min(...size) < 1) issues.push(`${label} is ${size.join('×')} pixels; each side must be 1 to ${MAX_IMAGE_SIDE}`);
    pixels += size[0] * size[1];
  });
  if (pixels > MAX_PIXELS) issues.push(`has ${pixels} pixels in all its pictures; the maximum is ${MAX_PIXELS}, such as one of 2048×2048 or four of 1024×1024`);
  return issues;
}

function viewBytes(file: Gltf, binary: Uint8Array, at?: number): Uint8Array | undefined {
  const view = file.bufferViews[at ?? -1];
  return view && view.buffer === 0 && view.byteOffset + view.byteLength <= binary.length
    ? binary.subarray(view.byteOffset, view.byteOffset + view.byteLength) : undefined;
}

/** The numbers of an accessor, or nothing when it has another type or leaves the file. */
function read(file: Gltf, binary: Uint8Array, at: number | undefined, type: 'VEC3' | 'VEC2' | 'SCALAR'): number[] | undefined {
  const accessor = file.accessors[at ?? -1];
  const bytes = viewBytes(file, binary, accessor?.bufferView);
  const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[accessor?.componentType ?? 0];
  if (!accessor || !bytes || !size || accessor.type !== type || accessor.sparse !== undefined || (accessor.componentType === 5126) === (type === 'SCALAR')) return undefined;
  const width = { VEC3: 3, VEC2: 2, SCALAR: 1 }[type];
  const stride = file.bufferViews[accessor.bufferView!]!.byteStride ?? size * width;
  if (stride < size * width || accessor.byteOffset + (accessor.count - 1) * stride + size * width > bytes.length) return undefined;
  const data = viewOf(bytes);
  const values: number[] = [];
  for (let entry = 0; entry < accessor.count; entry += 1) {
    for (let part = 0; part < width; part += 1) {
      const place = accessor.byteOffset + entry * stride + part * size;
      values.push(type !== 'SCALAR' ? data.getFloat32(place, true) : size === 1 ? data.getUint8(place) : size === 2 ? data.getUint16(place, true) : data.getUint32(place, true));
    }
  }
  return values.every(Number.isFinite) ? values : undefined;
}

/** The triangles of a mesh, or what is wrong with it. */
function readMesh(file: Gltf, binary: Uint8Array, at: number): Shape[] | string {
  const shapes: Shape[] = [];
  for (const { mode, material, indices: indicesAt, attributes } of file.meshes[at]?.primitives ?? []) {
    if (mode !== 4) return `is drawn with mode ${mode}; only triangles (4) are allowed`;
    if (indicesAt === undefined) return 'has no indices';
    if (attributes.NORMAL === undefined) return 'has no normals';
    if (material !== undefined && !file.materials[material]) return `uses materials[${material}], which does not exist`;
    const [corners, normalCount, uvCount] = [attributes.POSITION, attributes.NORMAL, attributes.TEXCOORD_0].map((accessor) => file.accessors[accessor ?? -1]?.count);
    if (normalCount !== corners) return `has ${normalCount ?? 0} normals for ${corners ?? 0} positions`;
    if (attributes.TEXCOORD_0 !== undefined && uvCount !== corners) return `has ${uvCount ?? 0} texture coordinates for ${corners ?? 0} positions`;
    const positions = read(file, binary, attributes.POSITION, 'VEC3');
    const normals = read(file, binary, attributes.NORMAL, 'VEC3');
    const indices = read(file, binary, indicesAt, 'SCALAR');
    if (!positions || !normals || !indices) return 'has damaged positions, normals or indices; the first two must be floats';
    if (positions.some((value) => Math.abs(value) > MAX_POSITION)) return `has a position more than ${MAX_POSITION} m away`;
    if (attributes.TEXCOORD_0 !== undefined && !read(file, binary, attributes.TEXCOORD_0, 'VEC2')) return 'has damaged texture coordinates; they must be floats';
    if (indices.length % 3) return `has ${indices.length} indices, which is not a multiple of 3`;
    const points = Array.from({ length: positions.length / 3 }, (_, point) => positions.slice(point * 3, point * 3 + 3) as Point);
    const outside = indices.find((point) => point >= points.length);
    if (outside !== undefined) return `has the index ${outside}, but only ${points.length} positions`;
    shapes.push({ points, indices });
  }
  return shapes.length ? shapes : `uses meshes[${at}], which does not exist`;
}

/** Column by column, as glTF writes matrices. */
const multiply = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, at) =>
  [0, 1, 2, 3].reduce((sum, step) => sum + a[step * 4 + at % 4]! * b[(at >> 2) * 4 + step]!, 0));
const place = (m: number[], [x, y, z]: Point) => [0, 1, 2].map((row) => m[row]! * x + m[row + 4]! * y + m[row + 8]! * z + m[row + 12]!) as Point;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function localMatrix({ matrix, translation: [tx, ty, tz] = [0, 0, 0], rotation = [0, 0, 0, 1], scale: [sx, sy, sz] = [1, 1, 1] }: Gltf['nodes'][number]): number[] {
  if (matrix) return matrix;
  const [x, y, z, w] = rotation.map((part) => part / (Math.hypot(...rotation) || 1)) as [number, number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * sx!, 2 * (x * y + z * w) * sx!, 2 * (x * z - y * w) * sx!, 0,
    2 * (x * y - z * w) * sy!, (1 - 2 * (x * x + z * z)) * sy!, 2 * (y * z + x * w) * sy!, 0,
    2 * (x * z + y * w) * sz!, 2 * (y * z - x * w) * sz!, (1 - 2 * (x * x + y * y)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}

interface Placed { name: string; matrix: number[]; shapes: Shape[] }

function placeNodes(file: Gltf, binary: Uint8Array): { issues: string[]; placed: Placed[] } {
  const issues: string[] = [];
  const drawn: { label: string; name: string; matrix: number[]; mesh: number }[] = [];
  const seen = new Set<number>();
  let lights = 0;
  const waiting = (file.scenes[file.scene]?.nodes ?? []).map((at) => ({ at, parent: IDENTITY }));
  for (let next = waiting.pop(); next && issues.length < MAX_ISSUES; next = waiting.pop()) {
    const node = file.nodes[next.at];
    const label = called('nodes', next.at, node);
    if (!node || seen.has(next.at)) { issues.push(node ? `${label} is in the scene more than once` : `${label} does not exist`); continue; }
    seen.add(next.at);
    const matrix = multiply(next.parent, localMatrix(node));
    const [a, b, c, , d, e, f, , g, h, i] = matrix as [number, number, number, number, number, number, number, number, number, number, number];
    if (!(Math.abs(a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e)) > 1e-12)) issues.push(`${label} is scaled to nothing`);
    if (node.mesh !== undefined) drawn.push({ label, name: node.name ?? '', matrix, mesh: node.mesh });
    const used = node.extensions?.[LIGHTS] as { light?: unknown } | undefined;
    if (used) {
      const light = file.extensions?.[LIGHTS]?.lights[Number(used.light)];
      if (light?.type === 'point') lights += 1;
      else issues.push(light ? `${label} is a light of type ${light.type}; only point is allowed` : `${label} uses a light that does not exist`);
      if (light && (light.intensity < 0 || light.intensity > MAX_CANDELA)) issues.push(`${label} shines with an intensity of ${light.intensity} candela; it must be 0 to ${MAX_CANDELA}. Blender writes candela only with the lighting mode Unitless, and otherwise values that are hundreds of times larger`);
    }
    for (const at of node.children) waiting.push({ at, parent: matrix });
  }
  if (lights > MAX_LIGHTS) issues.push(`has ${lights} lights; the maximum is ${MAX_LIGHTS}`);
  if (!drawn.length && !issues.length) issues.push('shows nothing');

  // Counted before anything is read, because a small file can use one large mesh thousands of times.
  const countOf = (at?: number) => file.accessors[at ?? -1]?.count ?? 0;
  const sizes = file.meshes.map(({ primitives }) => ({
    triangles: primitives.reduce((sum, { indices }) => sum + countOf(indices) / 3, 0),
    vertices: primitives.reduce((sum, { attributes }) => sum + countOf(attributes.POSITION), 0),
  }));
  let small = true;
  for (const [unit, maximum] of [['triangles', MAX_TRIANGLES], ['vertices', MAX_VERTICES]] as const) {
    const sizeOf = ({ mesh }: { mesh: number }) => sizes[mesh]?.[unit] ?? 0;
    const total = drawn.reduce((sum, node) => sum + sizeOf(node), 0);
    if (total <= maximum) continue;
    small = false;
    const largest = drawn.reduce((a, b) => sizeOf(b) > sizeOf(a) ? b : a);
    issues.push(`has ${Math.ceil(total)} ${unit}; the maximum is ${maximum}, and the most are in ${largest.label} with ${Math.ceil(sizeOf(largest))}`);
  }
  if (!small) return { issues, placed: [] };

  const meshes = new Map<number, Shape[] | string>();
  const placed: Placed[] = [];
  for (const { label, name, matrix, mesh } of drawn) {
    if (!meshes.has(mesh)) meshes.set(mesh, readMesh(file, binary, mesh));
    const shapes = meshes.get(mesh)!;
    if (typeof shapes === 'string') issues.push(`${label} ${shapes}`);
    else placed.push({ name, matrix, shapes });
  }
  return { issues, placed };
}

/** An entry of noCollision without an object is a typing mistake, after which players bump into what they should walk through. */
function nameIssues({ noCollision = [] }: Room, placed: Placed[]): string[] {
  const names = [...new Set(placed.map(({ name }) => name).filter(Boolean))].sort();
  const lost = noCollision.filter((prefix) => !names.some((name) => name.startsWith(prefix)));
  if (!lost.length) return [];
  const quoted = (words: string[]) => words.slice(0, MAX_NAMES).map((word) => JSON.stringify(word.slice(0, 80))).join(', ') + (words.length > MAX_NAMES ? ` and ${words.length - MAX_NAMES} more` : '');
  return [`room.json: noCollision: no object has a name that begins with ${quoted(lost)}; ${names.length ? `the objects are ${quoted(names)}` : 'the objects have no names'}`];
}

/** Whether the room fits into the scene and the player can stand at the spawn. */
function spaceIssues({ spawn: { position: [x, y, z] }, noCollision = [] }: Room, placed: Placed[]): string[] {
  const low: Point = [Infinity, Infinity, Infinity];
  const high: Point = [-Infinity, -Infinity, -Infinity];
  let floor = -Infinity;
  for (const { name: node, matrix, shapes } of placed) {
    const solid = !noCollision.some((prefix) => node.startsWith(prefix));
    for (const { points, indices } of shapes) {
      const corners = points.map((point) => place(matrix, point));
      for (const corner of corners) for (const axis of [0, 1, 2] as const) {
        low[axis] = Math.min(low[axis], corner[axis]);
        high[axis] = Math.max(high[axis], corner[axis]);
      }
      for (let at = 0; solid && at < indices.length; at += 3) {
        const [a, b, c] = [0, 1, 2].map((corner) => corners[indices[at + corner]!]!) as [Point, Point, Point];
        // The shares of the three corners in the point of the triangle right below or above the spawn.
        const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        const first = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
        const second = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
        const height = first * a[1] + second * b[1] + (1 - first - second) * c[1];
        if (first >= 0 && second >= 0 && first + second <= 1 && height <= y + MAX_SINK) floor = Math.max(floor, height);
      }
    }
  }
  // As RoomGlb.cpp measures it.
  const reach = Math.max(...low.map((from, axis) => Math.abs(from + high[axis]!) / 2)) + Math.max(...low.map((from, axis) => high[axis]! - from)) / 2;
  if (!(reach < MAX_REACH)) return [`room.glb: reaches ${reach.toFixed(0)} m from its origin; it must be less than ${MAX_REACH} m`];
  const outside = ([['x', x, 0], ['y', y, 1], ['z', z, 2]] as const).filter(([, value, axis]) => value < low[axis] - MAX_SINK || value > high[axis] + MAX_SINK);
  if (outside.length) return outside.map(([axis, value, at]) => `room.json: spawn.position: ${axis} is ${value}, outside the room, which reaches from ${low[at].toFixed(2)} to ${high[at].toFixed(2)}`);
  if (floor === -Infinity) return ['room.json: spawn.position has nothing below it that a player can stand on'];
  return y - floor > MAX_DROP ? [`room.json: spawn.position is ${(y - floor).toFixed(2)} m above the floor; the maximum is ${MAX_DROP} m`] : [];
}

/** What is wrong with a room, or nothing. Each sentence names the place and the limit, because an AI repairs the room with it. */
export function checkRoom(source: unknown, glb: Uint8Array): string[] {
  const { data: room, error } = roomFormat.safeParse(source);
  const issues = explain(error?.issues ?? [], source, 'room').map((issue) => `room.json: ${issue}`);
  const refuse = (found: string[]) => [...issues, ...found.map((issue) => `room.glb: ${issue}`)];
  if (glb.length > MAX_MODEL_BYTES) return refuse([`is ${glb.length} bytes; the maximum is ${MAX_MODEL_BYTES}`]);
  const opened = open(glb);
  if (!opened) return refuse([`is not a glTF 2.0 binary file with one JSON and one binary chunk, or its JSON nests more than ${MAX_DEPTH} levels`]);
  const parsed = gltf.safeParse(opened.json);
  if (!parsed.success) return refuse(explain(parsed.error.issues, opened.json, 'glTF'));
  // Before anything else, because a small file can name the same picture thousands of times.
  const tooMany = ([['nodes', MAX_NODES], ['materials', MAX_MATERIALS], ['images', MAX_IMAGES]] as const)
    .filter(([list, maximum]) => parsed.data[list].length > maximum)
    .map(([list, maximum]) => `has ${parsed.data[list].length} ${list}; the maximum is ${maximum}`);
  if (tooMany.length) return refuse(tooMany);
  const { issues: nodeIssues, placed } = placeNodes(parsed.data, opened.binary);
  const found = refuse([...fileIssues(parsed.data, opened.binary), ...nodeIssues]);
  return found.length || !room ? found : [...nameIssues(room, placed), ...spaceIssues(room, placed)];
}

/** What is wrong with the picture of a room, or nothing. */
export function previewIssues(preview: Uint8Array): string[] {
  const issues: string[] = [];
  if (preview[0] !== 0xff || preview[1] !== 0xd8) issues.push('preview.jpg: is not a JPEG picture');
  if (preview.length > MAX_PREVIEW_BYTES) issues.push(`preview.jpg: is ${preview.length} bytes; the maximum is ${MAX_PREVIEW_BYTES}`);
  return issues;
}
