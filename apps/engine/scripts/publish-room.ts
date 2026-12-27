// Checks a room and publishes it, or takes one down. Players see the change with their next visit to the apartment.
// node scripts/publish-room.ts <folder> [--write] | --remove <id>
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { checkRoom } from '@anify/module-contract/check';
import type { PublishedRoom, Room } from '@anify/module-contract/room';
import { describe } from '../../ue/host/release.ts';

const MAX_PREVIEW_BYTES = 100_000;
const run = promisify(execFile);
const wrangler = (...args: string[]) => run(join(import.meta.dirname, '../node_modules/.bin/wrangler'), [...args, '--remote'], { cwd: tmpdir() });

/** What to store for the room in this folder: its files under a name that follows from their content, and its entry in WORLD_DATA. */
export async function readRoom(folder: string) {
  const [text, model, preview] = await Promise.all(['room.json', 'room.glb', 'preview.jpg'].map((name) => readFile(join(folder, name)))) as [Buffer, Buffer, Buffer];
  const room = JSON.parse(text.toString()) as Room;
  const issues = checkRoom(room, model);
  if (room.id !== basename(folder)) issues.push(`room.json: id must be the name of its folder, ${basename(folder)}`);
  if (preview.readUInt16BE() !== 0xffd8) issues.push('preview.jpg: is not a JPEG picture');
  if (preview.length > MAX_PREVIEW_BYTES) issues.push(`preview.jpg: is ${preview.length} bytes; the maximum is ${MAX_PREVIEW_BYTES}`);
  if (issues.length > 0) throw new Error(`${folder} cannot be published:\n${issues.join('\n')}`);
  const fileOf = (name: string, bytes: Buffer, type: string) => {
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { path: join(folder, name), bytes, type, sha256, key: `modules/rooms/${sha256}.${name.split('.')[1]}` };
  };
  const files = [fileOf('room.glb', model, 'model/gltf-binary'), fileOf('preview.jpg', preview, 'image/jpeg')] as const;
  const value: PublishedRoom = { ...room, model: `/r2/${files[0].key}`, preview: `/r2/${files[1].key}` };
  return { files, entry: { key: `rooms:${room.id}`, value: JSON.stringify(value) } };
}

function namespace(): string[] {
  const id = process.env.WORLD_DATA_ID;
  if (!id) throw new Error('Set WORLD_DATA_ID to the ID of the KV namespace for worlds.');
  return ['--namespace-id', id];
}

async function publish(folder: string, write: boolean) {
  const { files, entry } = await readRoom(folder);
  if (!write) return console.log(`${folder} can be published. Add --write to do it.`);
  const target = namespace();
  const scratch = await mkdtemp(join(tmpdir(), 'anify-publish-room-'));
  try {
    const copy = join(scratch, 'copy');
    for (const { path, key, type, sha256 } of files) {
      await wrangler('r2', 'object', 'put', `anify/${key}`, '--file', path, '--content-type', type);
      await wrangler('r2', 'object', 'get', `anify/${key}`, '--file', copy);
      if ((await describe(copy)).sha256 !== sha256) throw new Error(`The bucket holds other content under ${key}. The room was not published.`);
    }
    await writeFile(copy, entry.value);
    await wrangler('kv', 'key', 'put', entry.key, '--path', copy, ...target);
    console.log(`${entry.key} is published.`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [first, second, ...rest] = process.argv.slice(2);
  if (first === '--remove' && /^[a-z0-9-]+$/.test(second ?? '') && rest.length === 0) {
    await wrangler('kv', 'key', 'delete', `rooms:${second}`, ...namespace());
    console.log(`rooms:${second} is removed.`);
  } else if (first && !first.startsWith('--') && (!second || second === '--write') && rest.length === 0) await publish(resolve(first), second === '--write');
  else throw new Error('Usage: node scripts/publish-room.ts <folder> [--write] | --remove <id>');
}
