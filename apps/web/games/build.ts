// Builds every game of this folder as static files for the isolated origin, each below the hash of its content, and `games.json`, which lists them.
// node apps/web/games/build.ts <folder>
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = import.meta.dirname;
const { build } = createRequire(join(root, 'riichi/package.json'))('esbuild') as typeof import('./riichi/node_modules/esbuild/lib/main.js');
const hash = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex');

/** The files of one game: its page, its script and maybe its style. */
export async function buildGame(id: string): Promise<Map<string, Uint8Array>> {
  const folder = join(root, id);
  const files = new Map<string, Uint8Array>([['index.html', readFileSync(join(folder, 'static/index.html'))]]);
  const options = { absWorkingDir: folder, minify: true, write: false } as const;
  const { outputFiles: [script], metafile } = await build({
    ...options,
    entryPoints: ['src/main.ts'],
    bundle: true, metafile: true, format: 'iife', charset: 'utf8', legalComments: 'inline', target: 'es2019',
    loader: { '.glb': 'binary' },
    tsconfigRaw: { compilerOptions: { strict: true } }, // keeps the bundle in strict mode
  });
  files.set('game.js', script!.contents);
  if (Object.keys(metafile.inputs).some((file) => file.includes('majiang-core'))) {
    const license = readFileSync(join(root, 'riichi/node_modules/@kobalab/majiang-core/LICENSE'), 'utf8');
    files.set('game.js', Buffer.from(`/*! @kobalab/majiang-core 1.4.1\n${license}*/\n${Buffer.from(script!.contents)}`));
  }
  if (existsSync(join(folder, 'static/game.css'))) {
    const { outputFiles: [style] } = await build({ ...options, entryPoints: ['static/game.css'], target: ['chrome80', 'safari14', 'firefox78'] });
    files.set('game.css', style!.contents);
  }
  return files;
}

/** All files by their address on the isolated origin. */
export async function buildGames(): Promise<Map<string, Uint8Array>> {
  const ids = readdirSync(root).filter((name) => existsSync(join(root, name, 'package.json'))).sort();
  const files = new Map<string, Uint8Array>();
  const games = await Promise.all(ids.map(async (id) => {
    const { title } = JSON.parse(readFileSync(join(root, id, 'package.json'), 'utf8')) as { title?: { zh?: string; en?: string } };
    if (!/^[a-z][a-z0-9-]*$/.test(id) || !title?.zh || !title.en) throw new Error(`games/${id}: package.json needs a title with zh and en, and the folder a name of a-z, 0-9 and -.`);
    const built = await buildGame(id);
    const folder = `/${id}/${hash([...built].map(([name, content]) => `${name} ${hash(content)}`).join('\n'))}/`;
    for (const [name, content] of built) files.set(folder + name, content);
    // The scene knows a game only by an ID of this form. It stays the same in every version.
    return { pointId: `game:${hash(id).slice(0, 32)}`, title: { zh: title.zh, en: title.en }, entry: `${folder}index.html` };
  }));
  return files.set('/games.json', Buffer.from(JSON.stringify({ games })));
}

if (import.meta.main) {
  const out = process.argv[2];
  if (!out) throw new Error('Usage: node apps/web/games/build.ts <folder>');
  rmSync(out, { recursive: true, force: true });
  for (const [path, content] of await buildGames()) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), content);
    console.log(`${String(content.length).padStart(8)}  ${path}`);
  }
}
