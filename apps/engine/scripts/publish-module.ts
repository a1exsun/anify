// Checks a room, a world or a character and publishes it, or takes one down. Players see the change with their next visit.
// node scripts/publish-module.ts <…/rooms/id, …/worlds/id or …/characters/id> [--write] | --remove <rooms/id, worlds/id or characters/id>
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { entryKey, KINDS, moduleIssues, modulePublication, type Files, type Kind } from '@anify/module-contract/modules';
import { describe } from '../../ue/host/release.ts';

const run = promisify(execFile);
const wrangler = (...args: string[]) => run(join(import.meta.dirname, '../node_modules/.bin/wrangler'), [...args, '--remote'], { cwd: tmpdir() });

function split(folder: string): [Kind, string] {
  const [all, id] = folder.split(sep).slice(-2);
  const kind = KINDS.find((one) => `${one}s` === all);
  if (!kind || !id) throw new Error(`${folder} must be a folder in rooms/, worlds/ or characters/.`);
  return [kind, id];
}

/** The checked files of the module in this folder. */
export async function readModule(folder: string) {
  const [kind, id] = split(resolve(folder));
  const files: Files = new Map(await Promise.all((await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => !entry.isDirectory()).map(async (entry) => {
    const path = join(entry.parentPath, entry.name);
    return [relative(folder, path).replaceAll(sep, '/'), new Uint8Array(await readFile(path))] as const;
  })));
  const issues = moduleIssues(kind, id, files);
  // A name from a stranger may hold a line break, and GitHub Actions takes some lines of a log for commands.
  if (issues.length > 0) throw new Error([`${folder} cannot be published:`, ...issues].map((line) => line.replace(/\s+/g, ' ')).join('\n'));
  return { kind, id, files };
}

function namespace(): string[] {
  const id = process.env.WORLD_DATA_ID;
  if (!id) throw new Error('Set WORLD_DATA_ID to the ID of the KV namespace for worlds.');
  return ['--namespace-id', id];
}

async function publish(folder: string, write: boolean) {
  const { kind, id, files: read } = await readModule(folder);
  if (!write) return console.log(`${folder} can be published. Add --write to do it.`);
  const target = namespace();
  const key = entryKey(kind, id);
  const listed = JSON.parse((await wrangler('kv', 'key', 'list', '--prefix', key, ...target)).stdout) as { name: string; metadata?: { revision?: number } }[];
  const revision = (listed.find(({ name }) => name === key)?.metadata?.revision ?? 0) + 1;
  const { files, entry } = await modulePublication(kind, read, revision);
  const scratch = await mkdtemp(join(tmpdir(), 'anify-publish-module-'));
  try {
    const copy = join(scratch, 'copy');
    for (const { name, key: stored, type, sha256 } of files) {
      await wrangler('r2', 'object', 'put', `anify/${stored}`, '--file', join(folder, name), '--content-type', type);
      await wrangler('r2', 'object', 'get', `anify/${stored}`, '--file', copy);
      if ((await describe(copy)).sha256 !== sha256) throw new Error(`The bucket holds other content under ${stored}. The ${kind} ${id} was not published.`);
    }
    await writeFile(copy, entry.value);
    await wrangler('kv', 'key', 'put', entry.key, '--path', copy, '--metadata', JSON.stringify({ revision }), ...target);
    console.log(`${entry.key} is published.`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [first, second, ...rest] = process.argv.slice(2);
  if (first === '--remove' && /^(rooms|worlds|characters)\/[A-Za-z0-9_-]+$/.test(second ?? '') && rest.length === 0) {
    const key = entryKey(...split(second!));
    await wrangler('kv', 'key', 'delete', key, ...namespace());
    console.log(`${key} is removed.`);
  } else if (first && !first.startsWith('--') && (!second || second === '--write') && rest.length === 0) await publish(resolve(first), second === '--write');
  else throw new Error('Usage: node scripts/publish-module.ts <rooms/id, worlds/id or characters/id> [--write] | --remove <rooms/id, worlds/id or characters/id>');
}
