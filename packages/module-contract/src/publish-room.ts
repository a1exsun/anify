// What becomes of the three files of a room when it is published. The command of Engine and the Worker of Studio both use this.
import { checkRoom, previewIssues } from './check-room.ts';
import type { PublishedRoom, Room } from './room.ts';

export const ROOM_FILES = ['room.json', 'room.glb', 'preview.jpg'] as const;

/** The entry of a room in WORLD_DATA. */
export const roomKey = (id: string) => `rooms:${id}`;

/** What keeps these files from being published as the room of this folder, or nothing. */
export function publicationIssues(folder: string, room: unknown, model: Uint8Array, preview: Uint8Array): string[] {
  const issues = checkRoom(room, model);
  if ((room as Partial<Room> | null)?.id !== folder) issues.push(`room.json: id must be the name of its folder, ${folder}`);
  return [...issues, ...previewIssues(preview)];
}

/** What to store for a room without issues: its files under a name that follows from their content, and its entry in WORLD_DATA. */
export async function publication(room: Room, model: Uint8Array<ArrayBuffer>, preview: Uint8Array<ArrayBuffer>) {
  const fileOf = async (name: string, bytes: Uint8Array<ArrayBuffer>, type: string) => {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return { name, bytes, type, sha256, key: `modules/rooms/${sha256}.${name.split('.')[1]}` };
  };
  const files = [await fileOf('room.glb', model, 'model/gltf-binary'), await fileOf('preview.jpg', preview, 'image/jpeg')] as const;
  const value: PublishedRoom = { ...room, model: `/r2/${files[0].key}`, preview: `/r2/${files[1].key}` };
  return { files, entry: { key: roomKey(room.id), value: JSON.stringify(value) } };
}
