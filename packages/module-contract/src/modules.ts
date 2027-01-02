// The kinds of modules in the repository, each a folder of files. The command of Engine and the Worker of Studio publish both the same way.
import { isPicturePath } from './asset.ts';
import { MAX_MODEL_BYTES } from './check-room.ts';
import type { WorldSource } from './check.ts';
import { holdsEmail } from './email.ts';
import { CHARACTER_MODEL, MAX_PORTRAIT_BYTES } from './character-limits.ts';
import type { Character } from './character.ts';
import { MAX_DEPTH, readJson } from './json.ts';
import { CHARACTER_FILES, MODEL_FILE, publicationIssues as characterIssues, publication as characterPublication } from './publish-character.ts';
import { publicationIssues as roomIssues, publication as roomPublication, ROOM_FILES, roomKey } from './publish-room.ts';
import { MAX_PICTURE_BYTES, MAX_PICTURES, publicationIssues as worldIssues, publication as worldPublication } from './publish-world.ts';
import type { Room } from './room.ts';
import type { StoredFile } from './stored-file.ts';
import { characterKey, worldKey } from './trial.ts';

export const KINDS = ['room', 'world', 'character'] as const;
export type Kind = typeof KINDS[number];
/** The folder of a module in the repository. */
export const moduleFolder = (kind: Kind, id: string) => `${kind}s/${id}`;
/** The files of a module by their paths in its folder. */
export type Files = ReadonlyMap<string, Uint8Array<ArrayBuffer>>;
export interface Publication { files: readonly StoredFile[]; entry: { key: string; value: string } }

/** The entry of a module in WORLD_DATA. */
export const entryKey = (kind: Kind, id: string) => ({ room: roomKey, world: worldKey, character: characterKey })[kind](id);

/** The form in which a module keeps its data in the repository, easy to compare line by line. */
export const written = (data: unknown): Uint8Array<ArrayBuffer> => new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`);

const picturesOf = (files: Files) => new Map([...files].filter(([path]) => path !== 'world.json'));

/** What is wrong with the names and sizes of these files, or nothing. It needs none of their content, so ask before a download. */
export function folderIssues(kind: Kind, sizes: ReadonlyMap<string, number>): string[] {
  const names = [...sizes.keys()];
  if (kind !== 'world') {
    const wanted = kind === 'room' ? ROOM_FILES : CHARACTER_FILES;
    const optional = kind === 'character' && sizes.has(MODEL_FILE) ? 1 : 0;
    if (names.length !== wanted.length + optional || wanted.some((name) => !sizes.has(name))) return [`must hold exactly ${wanted.join(', ')}${kind === 'character' ? ` and, if there is a 3D model, ${MODEL_FILE}` : ''}`];
  } else {
    if (!sizes.has('world.json')) return ['must hold world.json'];
    const other = names.filter((name) => name !== 'world.json' && !isPicturePath(name));
    if (other.length) return [`must hold only world.json and pictures/<name>.jpg or .webp with lowercase names, not ${other.slice(0, 5).map((name) => JSON.stringify(name)).join(', ')}`];
    if (names.length > MAX_PICTURES + 1) return [`holds ${names.length - 1} pictures; the maximum is ${MAX_PICTURES}`];
  }
  return [...sizes].flatMap(([name, size]) => {
    // world.json is counted without its spaces later on.
    const maximum = kind === 'character' ? (name === MODEL_FILE ? CHARACTER_MODEL.bytes : MAX_PORTRAIT_BYTES) : isPicturePath(name) ? MAX_PICTURE_BYTES : MAX_MODEL_BYTES;
    return size > maximum ? [`${name}: is ${size} bytes; the maximum is ${maximum}`] : [];
  });
}

export const emailIssues = (path: string, bytes: Uint8Array): string[] =>
  holdsEmail(new TextDecoder('latin1').decode(bytes)) ? [`${path}: holds an email address; remove it, because everybody could read it`] : [];

/** What keeps this folder from being published, or nothing. */
export function moduleIssues(kind: Kind, id: string, files: Files): string[] {
  const wrong = folderIssues(kind, new Map([...files].map(([name, bytes]) => [name, bytes.length])));
  if (wrong.length) return wrong;
  const name = `${kind}.json`;
  const data = readJson(files.get(name)!);
  if (data === undefined) return [`${name}: is not JSON or nests more than ${MAX_DEPTH} levels`];
  return [
    ...(kind === 'room' ? roomIssues(id, data, files.get('room.glb')!, files.get('preview.jpg')!)
      : kind === 'world' ? worldIssues(id, data, picturesOf(files))
      : characterIssues(id, data, files.get('portrait.webp')!, files.get(MODEL_FILE))),
    // The checks of the repository would refuse the pull request, which the author does not see.
    ...[...files].flatMap(([path, bytes]) => emailIssues(path, bytes)),
  ];
}

/** What to store for a folder without issues. Only worlds count their revisions. */
export async function modulePublication(kind: Kind, files: Files, revision: number): Promise<Publication> {
  if (kind === 'room') return roomPublication(readJson(files.get('room.json')!) as Room, files.get('room.glb')!, files.get('preview.jpg')!);
  if (kind === 'character') return characterPublication(readJson(files.get('character.json')!) as Character, files.get('portrait.webp')!, files.get(MODEL_FILE));
  return worldPublication(readJson(files.get('world.json')!) as WorldSource, picturesOf(files), revision);
}
