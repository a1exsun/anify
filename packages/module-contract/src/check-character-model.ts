// Checks model.glb of a character: glTF 2.0 binary with one person in metres, Y up, feet at the origin, facing +Z. An animation named Idle is what plays.
// Nothing is unpacked, so how the person looks and stands is for the page that draws it.
import { z } from 'zod';
import { CHARACTER_MODEL as LIMITS } from './character-limits.ts';
import { called, count, gltf as shared, index, list, MAX_NODES, name, NO_GLB, openGlb, pictureIssues, sizeIssues, textureInfo, viewOf, walk } from './glb.ts';
import { explain, isRecord, MAX_ISSUES } from './issues.ts';

const MESHOPT = 'EXT_meshopt_compression';
const WEBP = 'EXT_texture_webp';
const place = { bufferView: index, byteOffset: index.default(0) };

/** What a character has beyond a room. */
const gltf = shared.extend({
  meshes: list(z.object({
    primitives: z.array(shared.shape.meshes.unwrap().element.shape.primitives.element.extend({ targets: list(z.record(z.string(), index)) })).min(1),
  })),
  materials: list(z.object({
    name, normalTexture: textureInfo, occlusionTexture: textureInfo, emissiveTexture: textureInfo,
    pbrMetallicRoughness: z.object({ baseColorTexture: textureInfo, metallicRoughnessTexture: textureInfo }).optional(),
  })),
  textures: list(z.object({ source: index.optional(), extensions: z.object({ [WEBP]: z.object({ source: index }).optional() }).optional() })),
  accessors: list(shared.shape.accessors.unwrap().element.extend({
    sparse: z.object({ count, indices: z.object({ ...place, componentType: z.int() }), values: z.object(place) }).optional(),
  })),
  bufferViews: list(shared.shape.bufferViews.unwrap().element.extend({
    extensions: z.object({ [MESHOPT]: z.object({ buffer: index, byteOffset: index.default(0), byteLength: count, byteStride: count, count }).optional() }).optional(),
  })),
  buffers: list(z.object({ uri: z.unknown().optional(), extensions: z.object({ [MESHOPT]: z.object({ fallback: z.boolean().default(false) }).optional() }).optional() })),
  skins: list(z.object({ name, joints: z.array(index).min(1), inverseBindMatrices: index.optional(), skeleton: index.optional() })),
  animations: list(z.object({
    name,
    channels: list(z.object({ sampler: index, target: z.object({ node: index.optional() }) })),
    samplers: list(z.object({ input: index, output: index })),
  })),
});
type Gltf = z.infer<typeof gltf>;

const PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/** Every extension that something in the file uses, whether the file announces it or not. Notes in `extras` are left out. */
function extensionsIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const entry of value) extensionsIn(entry, found);
  else if (isRecord(value)) {
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'extensions' && isRecord(entry)) for (const extension of Object.keys(entry)) found.add(extension);
      if (key !== 'extras') extensionsIn(entry, found);
    }
  }
  return found;
}

/** Whether all data lies inside the file, and how much it becomes. */
function dataIssues(file: Gltf, binary: Uint8Array): string[] {
  const issues: string[] = [];
  // Compressed data names a second buffer without content, for what it becomes.
  const isEmpty = ({ extensions }: Gltf['buffers'][number]) => extensions?.[MESHOPT]?.fallback === true;
  if (!file.buffers.length || isEmpty(file.buffers[0]!) || file.buffers.some((buffer, at) => buffer.uri !== undefined || (at > 0 && !isEmpty(buffer)))) issues.push('must hold all its data in the one binary chunk, without other files');

  let unpacked = 0;
  const lengths = file.bufferViews.map((view, at) => {
    const packed = view.extensions?.[MESHOPT];
    const { buffer, byteOffset, byteLength } = packed ?? view;
    if (buffer !== 0 || byteOffset + byteLength > binary.length) issues.push(`${called('bufferViews', at)} leaves the file`);
    if (!packed) return byteLength;
    unpacked += packed.count * packed.byteStride;
    return packed.count * packed.byteStride;
  });
  const fits = (view: number, offset: number, stride: number, size: number, entries: number) => offset + (entries - 1) * stride + size <= (lengths[view] ?? 0);
  file.accessors.forEach(({ bufferView, byteOffset, componentType, count, type, sparse }, at) => {
    const part = BYTES[componentType] ?? 0;
    const size = part * (PARTS[type] ?? 0);
    const stride = file.bufferViews[bufferView ?? -1]?.byteStride ?? size;
    const indexSize = BYTES[sparse?.indices.componentType ?? 0] ?? 0;
    unpacked += count * size;
    if (!size || stride < size || stride % part || byteOffset % part || (bufferView !== undefined && !fits(bufferView, byteOffset, stride, size, count))
      || (sparse && (!indexSize || sparse.count > count || !fits(sparse.indices.bufferView, sparse.indices.byteOffset, indexSize, indexSize, sparse.count)
        || !fits(sparse.values.bufferView, sparse.values.byteOffset, size, size, sparse.count)))) issues.push(`${called('accessors', at)} is damaged or leaves its data`);
  });
  if (unpacked > LIMITS.unpackedBytes) issues.push(`becomes ${unpacked} bytes of meshes and animations; the maximum is ${LIMITS.unpackedBytes}`);
  return issues;
}

/** A name that leads nowhere would stop the page that draws the person. */
function referenceIssues(file: Gltf): string[] {
  const issues: string[] = [];
  const need = (label: string, kind: 'accessors' | 'images' | 'materials' | 'meshes' | 'nodes' | 'skins' | 'textures', ...places: (number | undefined)[]) => {
    for (const at of places) if (at !== undefined && !file[kind][at] && issues.length < MAX_ISSUES) issues.push(`${label} uses ${kind}[${at}], which does not exist`);
  };
  file.nodes.forEach((node, at) => {
    need(called('nodes', at, node), 'meshes', node.mesh);
    need(called('nodes', at, node), 'skins', node.skin);
  });
  file.meshes.forEach(({ primitives }, at) => primitives.forEach(({ mode, material, indices, attributes, targets }) => {
    const label = called('meshes', at);
    const corners = [attributes, ...targets].flatMap((part) => Object.values(part));
    const positions = file.accessors[attributes.POSITION ?? -1];
    need(label, 'materials', material);
    need(label, 'accessors', indices, ...corners);
    if (mode !== 4) issues.push(`${label} is drawn with mode ${mode}; only triangles (4) are allowed`);
    if (positions?.type !== 'VEC3' || (indices !== undefined && file.accessors[indices]?.type !== 'SCALAR')) issues.push(`${label} has no usable positions or indices`);
    else if (corners.some((corner) => file.accessors[corner] && file.accessors[corner].count !== positions.count)) issues.push(`${label} does not have as many of each attribute as positions`);
  }));
  file.materials.forEach((material, at) => need(called('materials', at, material), 'textures', ...[
    material.normalTexture, material.occlusionTexture, material.emissiveTexture, material.pbrMetallicRoughness?.baseColorTexture, material.pbrMetallicRoughness?.metallicRoughnessTexture,
  ].map((texture) => texture && (texture.index ?? -1))));
  file.textures.forEach(({ source, extensions }, at) => {
    const webp = extensions?.[WEBP]?.source;
    need(called('textures', at), 'images', source, webp);
    if (source === undefined && webp === undefined) issues.push(`${called('textures', at)} has no image`);
  });
  file.skins.forEach((skin, at) => {
    const label = called('skins', at, skin);
    need(label, 'nodes', skin.skeleton, ...skin.joints);
    need(label, 'accessors', skin.inverseBindMatrices);
    const matrices = file.accessors[skin.inverseBindMatrices ?? -1];
    if (matrices && (matrices.type !== 'MAT4' || matrices.count < skin.joints.length)) issues.push(`${label} does not have a matrix for each of its joints`);
  });
  file.animations.forEach((animation, at) => {
    const label = called('animations', at, animation);
    need(label, 'accessors', ...animation.samplers.flatMap(({ input, output }) => [input, output]));
    need(label, 'nodes', ...animation.channels.map(({ target }) => target.node));
    if (animation.channels.some(({ sampler }) => !animation.samplers[sampler])) issues.push(`${label} uses a sampler that does not exist`);
  });
  return issues;
}

function glbIssues(glb: Uint8Array): string[] {
  if (glb.length > LIMITS.bytes) return [`is ${glb.length} bytes; the maximum is ${LIMITS.bytes}`];
  const jsonBytes = glb.length < 16 ? 0 : viewOf(glb).getUint32(12, true);
  if (jsonBytes > LIMITS.jsonBytes && jsonBytes < glb.length) return [`holds ${jsonBytes} bytes of JSON; the maximum is ${LIMITS.jsonBytes}`];
  const opened = openGlb(glb);
  if (!opened) return [NO_GLB];
  const parsed = gltf.safeParse(opened.json);
  if (!parsed.success) return explain(parsed.error.issues, opened.json, 'glTF');
  const file = parsed.data;
  const foreign = [...new Set([...file.extensionsUsed, ...file.extensionsRequired, ...extensionsIn(opened.json)])].filter((extension) => !LIMITS.extensions.includes(extension));
  // Alone, because without them the rest may well look damaged.
  if (foreign.length) return foreign.slice(0, MAX_ISSUES).map((extension) => `uses the extension ${extension}; only ${LIMITS.extensions.join(', ')} are allowed`);
  if (file.nodes.length > MAX_NODES) return [`has ${file.nodes.length} nodes; the maximum is ${MAX_NODES}`];

  const issues: string[] = [];
  const drawn: { label: string; mesh: number }[] = [];
  walk(file, issues, undefined, ({ mesh }, label) => { if (mesh !== undefined) drawn.push({ label, mesh }); return undefined; });
  if (!drawn.length && !issues.length) issues.push('shows nothing');
  return [
    ...issues, ...sizeIssues(file, drawn, LIMITS), ...referenceIssues(file), ...dataIssues(file, opened.binary),
    ...pictureIssues(file, opened.binary, { within: 'model.glb', kinds: ['WebP', 'PNG', 'JPEG'], side: LIMITS.imageSide, pixels: LIMITS.pixels, such: 'eight of 2048×2048' }),
  ].slice(0, MAX_ISSUES);
}

/** What is wrong with the 3D model of a character, or nothing. */
export const characterModelIssues = (glb: Uint8Array): string[] => glbIssues(glb).map((issue) => `model.glb: ${issue}`);
