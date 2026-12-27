// The two kinds of modules in the repository, each a folder of files. The command of Engine and the Worker of Studio publish both the same way.
import { isPicturePath } from './asset.ts';
import { MAX_MODEL_BYTES } from './check-room.ts';
import type { WorldSource } from './check.ts';
import { holdsEmail } from './email.ts';
import { MAX_DEPTH, readJson } from './json.ts';
import { publicationIssues as roomIssues, publication as roomPublication, ROOM_FILES, roomKey } from './publish-room.ts';
import { MAX_PICTURE_BYTES, MAX_PICTURES, publicationIssues as worldIssues, publication as worldPublication, worldKey } from './publish-world.ts';
import type { Room } from './room.ts';
import type { StoredFile } from './stored-file.ts';

export type Kind = 'room' | 'world';
/** The folder of a module in the repository. */
export const moduleFolder = (kind: Kind, id: string) => `${kind}s/${id}`;
/** The files of a module by their paths in its folder. */
export type Files = ReadonlyMap<string, Uint8Array<ArrayBuffer>>;
export interface Publication { files: readonly StoredFile[]; entry: { key: string; value: string } }

/** The entry of a module in WORLD_DATA. */
export const entryKey = (kind: Kind, id: string) => kind === 'room' ? roomKey(id) : worldKey(id);

/** The form in which a module keeps its data in the repository, easy to compare line by line. */
export const written = (data: unknown): Uint8Array<ArrayBuffer> => new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`);

const picturesOf = (files: Files) => new Map([...files].filter(([path]) => path !== 'world.json'));

/** What is wrong with the names and sizes of these files, or nothing. It needs none of their content, so ask before a download. */
export function folderIssues(kind: Kind, sizes: ReadonlyMap<string, number>): string[] {
  const names = [...sizes.keys()];
  if (kind === 'room' && (names.length !== ROOM_FILES.length || ROOM_FILES.some((name) => !sizes.has(name)))) return [`must hold exactly ${ROOM_FILES.join(', ')}`];
  if (kind === 'world') {
    if (!sizes.has('world.json')) return ['must hold world.json'];
    const other = names.filter((name) => name !== 'world.json' && !isPicturePath(name));
    if (other.length) return [`must hold only world.json and pictures/<name>.jpg or .webp with lowercase names, not ${other.slice(0, 5).map((name) => JSON.stringify(name)).join(', ')}`];
    if (names.length > MAX_PICTURES + 1) return [`holds ${names.length - 1} pictures; the maximum is ${MAX_PICTURES}`];
  }
  return [...sizes].flatMap(([name, size]) => {
    // world.json is counted without its spaces later on.
    const maximum = isPicturePath(name) ? MAX_PICTURE_BYTES : MAX_MODEL_BYTES;
    return size > maximum ? [`${name}: is ${size} bytes; the maximum is ${maximum}`] : [];
  });
}

/** What keeps this folder from being published, or nothing. */
export function moduleIssues(kind: Kind, id: string, files: Files): string[] {
  const wrong = folderIssues(kind, new Map([...files].map(([name, bytes]) => [name, bytes.length])));
  if (wrong.length) return wrong;
  const name = `${kind}.json`;
  const data = readJson(files.get(name)!);
  if (data === undefined) return [`${name}: is not JSON or nests more than ${MAX_DEPTH} levels`];
  return [
    ...(kind === 'room' ? roomIssues(id, data, files.get('room.glb')!, files.get('preview.jpg')!) : worldIssues(id, data, picturesOf(files))),
    // The checks of the repository would refuse the pull request, which the author does not see.
    ...[...files].flatMap(([path, bytes]) => holdsEmail(new TextDecoder('latin1').decode(bytes)) ? [`${path}: holds an email address; remove it, because everybody could read it`] : []),
  ];
}

/** What to store for a folder without issues. Only worlds count their revisions. */
export async function modulePublication(kind: Kind, files: Files, revision: number): Promise<Publication> {
  return kind === 'room'
    ? roomPublication(readJson(files.get('room.json')!) as Room, files.get('room.glb')!, files.get('preview.jpg')!)
    : worldPublication(readJson(files.get('world.json')!) as WorldSource, picturesOf(files), revision);
}
