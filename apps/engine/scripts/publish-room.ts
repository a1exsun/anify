// Checks a room and publishes it, or takes one down. Players see the change with their next visit to the apartment.
// node scripts/publish-room.ts <folder> [--write] | --remove <id>
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { publication, publicationIssues, ROOM_FILES, roomKey } from '@anify/module-contract/publish-room';
import type { Room } from '@anify/module-contract/room';
import { describe } from '../../ue/host/release.ts';

const run = promisify(execFile);
const wrangler = (...args: string[]) => run(join(import.meta.dirname, '../node_modules/.bin/wrangler'), [...args, '--remote'], { cwd: tmpdir() });

/** What to store for the room in this folder. */
export async function readRoom(folder: string) {
  const [text, model, preview] = await Promise.all(ROOM_FILES.map((name) => readFile(join(folder, name)))) as [Buffer<ArrayBuffer>, Buffer<ArrayBuffer>, Buffer<ArrayBuffer>];
  const room = JSON.parse(text.toString()) as Room;
  const issues = publicationIssues(basename(folder), room, model, preview);
  if (issues.length > 0) throw new Error(`${folder} cannot be published:\n${issues.join('\n')}`);
  return publication(room, model, preview);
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
    for (const { name, key, type, sha256 } of files) {
      await wrangler('r2', 'object', 'put', `anify/${key}`, '--file', join(folder, name), '--content-type', type);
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
    await wrangler('kv', 'key', 'delete', roomKey(second!), ...namespace());
    console.log(`${roomKey(second!)} is removed.`);
  } else if (first && !first.startsWith('--') && (!second || second === '--write') && rest.length === 0) await publish(resolve(first), second === '--write');
  else throw new Error('Usage: node scripts/publish-room.ts <folder> [--write] | --remove <id>');
}
