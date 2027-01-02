// What becomes of the files of a character when it is published or tried out. The command of Engine and the Worker of Studio both use this.
import type { z } from 'zod';
import { character, chatCharacter, draftCharacter, type ChatCharacter, type PublishedCharacter } from './character.ts';
import { MAX_PORTRAIT_BYTES, MAX_PORTRAIT_HEIGHT, MAX_PORTRAIT_WIDTH } from './character-limits.ts';
import { characterModelIssues } from './check-character-model.ts';
import { explain } from './issues.ts';
import { readPicture, webpChunks, webpOf, type Chunk } from './picture.ts';
import { storedFile } from './stored-file.ts';
import { characterKey } from './trial.ts';

export const CHARACTER_FILES = ['character.json', 'portrait.webp'] as const;
/** The 3D model, which a character may go without. */
export const MODEL_FILE = 'model.glb';

const check = (format: z.ZodType) => (source: unknown) => explain(format.safeParse(source).error?.issues ?? [], source, 'character');
/** What keeps a character out of a chat, or nothing. Each issue begins with its field. */
export const chatIssues = check(chatCharacter);
/** What not even a draft may hold, or nothing. */
export const draftIssues = check(draftCharacter);
const finalIssues = check(character);

const [IMAGES, ANIMATION] = [['VP8 ', 'VP8L'], ['ANIM', 'ANMF']];
const DRAWN = ['VP8X', 'ALPH', ...IMAGES];

/** The same picture without what a camera or a service wrote beside it, such as a place or a prompt, which would become public. What is no WebP stays as it is. */
export function cleanPortrait(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const chunks = webpChunks(bytes);
  if (!chunks) return bytes;
  return webpOf(chunks.filter(({ name }) => [...DRAWN, ...ANIMATION].includes(name)).map(({ name, data }) => {
    if (name !== 'VP8X' || data.length === 0) return { name, data };
    const head = data.slice();
    // Its bits for a colour profile, EXIF and XMP.
    head[0]! &= ~0x2c;
    return { name, data: head };
  }));
}

/** What the image itself says of its size and whether it is transparent, or nothing when it does not begin as one. */
function drawn(chunks: Chunk[]): { size: [number, number]; alpha: boolean } | undefined {
  const images = chunks.filter(({ name }) => IMAGES.includes(name));
  const [{ name, data } = { name: '', data: new Uint8Array() }] = images;
  if (images.length !== 1 || data.length < 10) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (name === 'VP8 ') {
    if (view.getUint16(3) !== 0x9d01 || data[5] !== 0x2a) return undefined;
    return { size: [view.getUint16(6, true) & 0x3fff, view.getUint16(8, true) & 0x3fff], alpha: chunks.some((chunk) => chunk.name === 'ALPH' && chunk.data.length > 1) };
  }
  if (data[0] !== 0x2f) return undefined;
  const bits = view.getUint32(1, true);
  return { size: [(bits & 0x3fff) + 1, (bits >> 14 & 0x3fff) + 1], alpha: (bits & 0x10000000) !== 0 };
}

/** What is wrong with the portrait, or nothing. It is not decoded, so whether the corners are empty is for the page that draws it. */
export function portraitIssues(bytes: Uint8Array): string[] {
  const { kind, size } = readPicture(bytes) ?? {};
  const issues: string[] = [];
  const chunks = webpChunks(bytes) ?? [];
  const image = drawn(chunks);
  const others = [...new Set(chunks.map(({ name }) => name).filter((name) => !DRAWN.includes(name) && !ANIMATION.includes(name)))];
  if (kind !== 'WebP') issues.push(`is ${kind ? `a ${kind}` : 'no'} picture; it must be a WebP`);
  else if (chunks.some(({ name }) => ANIMATION.includes(name))) issues.push('is an animation; it must be one picture');
  // A page makes room for the size in the file, and a phone for that of the image.
  else if (!image || image.size.some((side, at) => side !== size![at])) issues.push('is damaged');
  else {
    if (!image.alpha) issues.push('has no transparent background');
    if (size![0] > MAX_PORTRAIT_WIDTH) issues.push(`is ${size![0]} pixels wide; the maximum is ${MAX_PORTRAIT_WIDTH}`);
    if (size![1] > MAX_PORTRAIT_HEIGHT) issues.push(`is ${size![1]} pixels high; the maximum is ${MAX_PORTRAIT_HEIGHT}`);
    if (Math.min(...size!) < 1) issues.push('is empty');
    if (others.length > 0) issues.push(`holds more than the picture: ${others.map((name) => JSON.stringify(name)).slice(0, 5).join(', ')}`);
  }
  if (bytes.length > MAX_PORTRAIT_BYTES) issues.push(`is ${bytes.length} bytes; the maximum is ${MAX_PORTRAIT_BYTES}`);
  return issues.map((issue) => `portrait.webp: ${issue}`);
}

/** What keeps these files from being published as the character of this folder, or nothing. */
export function publicationIssues(folder: string, source: unknown, portrait: Uint8Array, model?: Uint8Array): string[] {
  const issues = finalIssues(source);
  if ((source as { id?: unknown } | null)?.id !== folder) issues.push(`id: must be the name of its folder, ${folder}`);
  return [...issues, ...portraitIssues(portrait), ...(model ? characterModelIssues(model) : [])];
}

/** What to store for a character without issues: its portrait and its 3D model under names that follow from their content, and its entry in WORLD_DATA. */
export async function publication(source: ChatCharacter, portrait?: Uint8Array<ArrayBuffer>, model?: Uint8Array<ArrayBuffer>) {
  const [picture, figure] = await Promise.all([portrait && storedFile('character', 'portrait.webp', portrait), model && storedFile('character', MODEL_FILE, model)]);
  const value: PublishedCharacter = { ...source, portrait: picture ? `/r2/${picture.key}` : null, model: figure ? `/r2/${figure.key}` : null };
  return { files: [picture, figure].filter((file) => file !== undefined), entry: { key: characterKey(source.id), value: JSON.stringify(value) } };
}
