// What becomes of world.json and its pictures when a world is published, for the command of Engine, the Worker of Studio and the page on the phone.
import { isPicturePath } from './asset.ts';
import { checkWorld, type WorldSource } from './check.ts';
import { isRecord, join } from './issues.ts';
import { readPicture } from './picture.ts';
import { MODULE_ID, MODULE_ID_HINT } from './room.ts';
import { storedFile } from './stored-file.ts';

export const MAX_PICTURES = 60;
export const MAX_PICTURE_BYTES = 200_000;
export const MAX_PICTURE_SIDE = 1536;
/** Worlds that somebody tries out before they are submitted. */
export const TRIAL = 'draft-';

/** The pictures of a world by their paths, such as pictures/cover.jpg. */
export type Pictures = ReadonlyMap<string, Uint8Array<ArrayBuffer>>;

/** The entry of a world in WORLD_DATA. */
export const worldKey = (id: string) => `worlds:${id}:published`;

/** What is wrong with one picture, or nothing. */
export function pictureIssues(path: string, bytes: Uint8Array): string[] {
  if (!isPicturePath(path)) return [`${JSON.stringify(path)}: must be pictures/<name>.jpg or pictures/<name>.webp, where the name has 1-40 lowercase letters, digits or hyphens and does not start with a hyphen`];
  const issues: string[] = [];
  const { kind, size } = readPicture(bytes) ?? {};
  const expected = path.endsWith('.webp') ? 'WebP' : 'JPEG';
  if (kind !== expected) issues.push(`${path}: is ${kind ? `a ${kind}` : 'no JPEG or WebP'} picture; its name says ${expected}`);
  else if (Math.max(...size!) > MAX_PICTURE_SIDE || Math.min(...size!) < 1) issues.push(`${path}: is ${size!.join('×')} pixels; each side must be 1 to ${MAX_PICTURE_SIDE}`);
  if (bytes.length > MAX_PICTURE_BYTES) issues.push(`${path}: is ${bytes.length} bytes; the maximum is ${MAX_PICTURE_BYTES}`);
  return issues;
}

/** Every picture that the world names, with the first place where it does. */
function used(value: unknown, place = '', found = new Map<string, string>()): Map<string, string> {
  if (typeof value === 'string') {
    if (isPicturePath(value) && !found.has(value)) found.set(value, place);
  } else if (Array.isArray(value)) value.forEach((entry, at) => used(entry, join(place, at, entry), found));
  else if (isRecord(value)) for (const [key, entry] of Object.entries(value)) used(entry, join(place, key, entry), found);
  return found;
}

/** What keeps these files from being published as the world of this folder, or nothing. */
export function publicationIssues(folder: string, world: unknown, pictures: Pictures): string[] {
  const issues = checkWorld(world, { publication: true });
  const id = isRecord(world) ? world.worldId : undefined;
  if (typeof id === 'string' && !MODULE_ID.test(id)) issues.push(`worldId: ${MODULE_ID_HINT}`);
  if (typeof id === 'string' && id.startsWith(TRIAL)) issues.push(`worldId: must not start with ${TRIAL}`);
  if (id !== folder) issues.push(`worldId must be the name of its folder, ${folder}`);
  const places = used(world);
  for (const [path, place] of places) if (!pictures.has(path)) issues.push(`${place} names ${path}, which does not exist`);
  return [
    ...issues.map((issue) => `world.json: ${issue}`),
    ...(pictures.size > MAX_PICTURES ? [`pictures: are ${pictures.size}; the maximum is ${MAX_PICTURES}`] : []),
    ...[...pictures].flatMap(([path, bytes]) => [...pictureIssues(path, bytes), ...(places.has(path) || !isPicturePath(path) ? [] : [`${path}: is not used in world.json; use it or remove it`])]),
  ];
}

/** What to store for a world without issues: its pictures under names that follow from their content, and its entry in WORLD_DATA. */
export async function publication(world: WorldSource, pictures: Pictures, revision: number) {
  const files = await Promise.all([...pictures].map(([path, bytes]) => storedFile('worlds', path, bytes)));
  const addresses = new Map(files.map(({ name, key }) => [name, `/r2/${key}`]));
  const value = JSON.stringify({ ...world, revision }, (_, entry: unknown) => typeof entry === 'string' ? addresses.get(entry) ?? entry : entry);
  return { files, entry: { key: worldKey(world.worldId), value } };
}
