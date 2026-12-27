// The files that the website shows from /r2/. A list, kept with the world that uses them, names them as in the bucket behind GS_ASSETS.
// node scripts/public-files.ts <list> check <address of the website> | <list> upload <folder> [--write]
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, inParallel } from '../../ue/host/release.ts';

const root = join(import.meta.dirname, '..');
const bucket = 'anify';
const [list, step, target, flag, ...rest] = process.argv.slice(2);
const usage = 'Usage: node scripts/public-files.ts <list> check <address of the website> | <list> upload <folder> [--write]';
if (!list || !target) throw new Error(usage);
const files = JSON.parse(await readFile(list, 'utf8')) as Record<string, { size: number; sha256: string; type: string }>;
const paths = Object.keys(files);
const run = promisify(execFile);
const wrangler = (...args: string[]) => run(join(root, 'node_modules/.bin/wrangler'), ['r2', 'object', ...args, '--remote'], { cwd: tmpdir() });

async function findProblems(problemOf: (path: string) => Promise<string | null>) {
  const problems = new Map<string, string>();
  await inParallel([...paths], async (path) => {
    const problem = await problemOf(path);
    if (problem) problems.set(path, problem);
  });
  for (const path of paths) if (problems.has(path)) console.log(`${path}: ${problems.get(path)}`);
  return [...problems.keys()];
}

/** Reads every file as a browser does. A site without the file may answer with its page, and that with status 200. */
async function check(site: string) {
  const problems = await findProblems(async (path) => {
    try {
      const response = await fetch(new URL(`/r2/${path.split('/').map(encodeURIComponent).join('/')}`, site), { signal: AbortSignal.timeout(120_000) });
      const bytes = Buffer.from(await response.arrayBuffer());
      const type = response.headers.get('content-type')?.split(';')[0];
      if (!response.ok) return `status ${response.status}`;
      if (type !== files[path]!.type) return `${type} instead of ${files[path]!.type}`;
      return createHash('sha256').update(bytes).digest('hex') === files[path]!.sha256 ? null : `other content, ${bytes.length} instead of ${files[path]!.size} bytes`;
    } catch (error) {
      return `no answer, ${String(error)}`;
    }
  });
  if (problems.length > 0) throw new Error(`${problems.length} of ${paths.length} files are wrong on ${site}`);
  console.log(`${paths.length} files on ${site} match.`);
}

async function upload(folder: string, write: boolean) {
  const local = await findProblems(async (path) => {
    const found = await describe(join(folder, path)).catch(() => null);
    return !found ? `not in ${folder}` : found.sha256 === files[path]!.sha256 ? null : `other content in ${folder}`;
  });
  if (local.length > 0) throw new Error('The folder must hold every listed file. Nothing was uploaded.');

  const scratch = await mkdtemp(join(tmpdir(), 'anify-public-files-'));
  const compare = () => findProblems(async (path) => {
    const copy = join(scratch, createHash('sha256').update(path).digest('hex'));
    try {
      await wrangler('get', `${bucket}/${path}`, '--file', copy);
      return (await describe(copy)).sha256 === files[path]!.sha256 ? null : 'other content in the bucket';
    } catch (error) {
      // Only this answer means that the file is missing. Without access, everything would look missing.
      if (/The specified key does not exist/u.test(String((error as { stderr?: string }).stderr))) return 'not in the bucket';
      throw error;
    } finally {
      await rm(copy, { force: true });
    }
  });
  try {
    const wanted = await compare();
    if (!write || wanted.length === 0) {
      console.log(`${wanted.length} of ${paths.length} files to upload.${wanted.length > 0 ? ' Add --write to upload them.' : ''}`);
      return;
    }
    await inParallel([...wanted], async (path) => { await wrangler('put', `${bucket}/${path}`, '--file', join(folder, path), '--content-type', files[path]!.type); });
    if ((await compare()).length > 0) throw new Error('The bucket still differs after the upload.');
    console.log(`${wanted.length} files uploaded and read back.`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

if (step === 'check' && !flag) await check(target);
else if (step === 'upload' && (!flag || flag === '--write') && rest.length === 0) await upload(resolve(target), flag === '--write');
else throw new Error(usage);
