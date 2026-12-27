// The real Studio Worker, the Worker of the isolated game site and the page of Studio, all on this machine.
// Whoever starts Miniflare answers the outbound requests of both Workers.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { buildPage, galleryFile } from '../../../apps/studio/module-page/build.ts';
import { importWorldSql } from '../../../apps/studio/scripts/import-world.ts';
import type { LocalContext } from '../context.ts';
import type { Modules } from '../modules.ts';

const studioRequire = createRequire(new URL('../../../apps/studio/package.json', import.meta.url));
const { createServer } = studioRequire('vite');
// It ships both, which are no dependencies of their own here.
const wranglerRequire = createRequire(studioRequire.resolve('wrangler/package.json'));
const { build } = wranglerRequire('esbuild');
const { Response: RuntimeResponse } = wranglerRequire('miniflare');

async function worker({ root }: LocalContext, file: string) {
  const bundle = await build({
    entryPoints: [join(root, 'apps/studio/worker', file)],
    bundle: true, write: false, format: 'esm', target: 'es2022', conditions: ['workerd', 'worker', 'browser'],
    external: ['cloudflare:*', 'node:*'], logLevel: 'error',
  });
  return {
    modules: true,
    script: bundle.outputFiles[0].text as string,
    compatibilityDate: '2026-07-16',
    compatibilityFlags: ['nodejs_compat'],
    r2Buckets: { GAME_PACKAGES: 'local-games' },
  };
}

export const studioWorker = async (context: LocalContext, modules?: Modules['bindings']) => ({
  ...await worker(context, 'index.ts'),
  name: 'studio',
  // The bucket of Engine with the public files.
  r2Buckets: { GAME_PACKAGES: 'local-games', PUBLIC_FILES: 'local-public' },
  bindings: {
    // Studio opens its administration only in this environment.
    ENVIRONMENT: 'preview',
    FIREBASE_PROJECT_ID: context.projectId,
    HOME_WORLD_ID: context.homeWorldId,
    CORS_ORIGIN: context.origins.studio,
    GAME_ORIGIN: context.origins.games,
    GAME_URL_SECRET: context.secrets.games,
    STUDIO_ORIGIN: context.origins.studio,
    ...modules,
  },
  kvNamespaces: { WORLD_DATA: 'local-worlds' },
  d1Databases: { CONTENT_DB: 'local-content' },
  durableObjects: { WORLD_PUBLISHER: { className: 'WorldPublisher', useSQLite: true }, MODULE_DRAFT: { className: 'ModuleDraft', useSQLite: true }, MODULE_PUBLISHER: { className: 'ModulePublisher', useSQLite: true } },
  serviceBindings: {
    ANIFY_ENGINE: 'engine',
    // The Worker asks for nothing but the pages of drafts and the gallery.
    ASSETS: async ({ url }: Request) => {
      const { pathname } = new URL(url);
      if (pathname === '/room' || pathname === '/world') return new RuntimeResponse((await buildPage(pathname.slice(1) as 'room' | 'world', 'development')).html);
      const type = pathname.endsWith('.svg') ? 'image/svg+xml' : 'image/webp';
      return new RuntimeResponse(galleryFile(pathname.slice('/gallery'.length)), { headers: { 'Content-Type': type } });
    },
  },
});

/** Listens on its own address, because it serves nothing under any other. */
export const gamesWorker = async (context: LocalContext) => ({
  ...await worker(context, 'game-packages/origin.ts'),
  name: 'games',
  bindings: {
    GAME_ORIGIN: context.origins.games,
    GAME_URL_SECRET: context.secrets.games,
    GAME_PLAYER_ANCESTORS: context.origins.web,
    GAME_AUTHOR_ANCESTORS: context.origins.studio,
  },
  serviceBindings: { GAME_TICKETS: { name: 'studio', entrypoint: 'GameTicketEntrypoint' } },
  unsafeDirectSockets: [{ host: '127.0.0.1', port: Number(new URL(context.origins.games).port) }],
});

/** Creates the missing tables, lets the test account publish worlds and games and edit its own save, and gives it the home world to edit, unless it starts empty. */
export async function fillStudio({ root, account, homeWorldId, empty }: LocalContext, runtime: any) {
  const db = await runtime.getD1Database('CONTENT_DB', 'studio');
  await db.prepare('CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY)').run();
  const applied = new Set((await db.prepare('SELECT name FROM d1_migrations').all()).results.map(({ name }: { name: string }) => name));
  const folder = join(root, 'apps/studio/migrations');
  for (const name of readdirSync(folder).sort().filter((file) => !applied.has(file))) {
    await db.prepare(readFileSync(join(folder, name), 'utf8')).run();
    await db.prepare('INSERT INTO d1_migrations VALUES (?)').bind(name).run();
  }
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO users (uid, email, role) VALUES (?, ?, 'admin')").bind(account.uid, account.email),
    db.prepare('INSERT OR IGNORE INTO game_publisher_grants (uid) VALUES (?)').bind(account.uid),
    db.prepare('INSERT OR IGNORE INTO admin_test_players (uid) VALUES (?)').bind(account.uid),
  ]);
  if (empty || await db.prepare('SELECT 1 FROM worlds WHERE id = ?').bind(homeWorldId).first()) return;
  const sql = importWorldSql(join(root, 'worlds', homeWorldId, 'world.json'), account.uid);
  for (const line of sql.trim().split('\n')) await db.prepare(line).run();
}

/** The page of Studio, which reaches the API under its own address, as the deployed one does. Call it after the page of Web has set what both share. */
export async function startStudioPage({ root, origins }: LocalContext) {
  Object.assign(process.env, { VITE_STUDIO_API_URL: origins.studio, VITE_GAME_ORIGIN: origins.games });
  const app = join(root, 'apps/studio');
  const port = Number(new URL(origins.studio).port);
  const page = await createServer({
    root: app, configFile: join(app, 'vite.config.ts'), logLevel: 'warn', cacheDir: `node_modules/.cache/local-vite/${port}`,
    server: {
      host: 'localhost', port, strictPort: true, forwardConsole: false,
      // The Worker answers for other origins itself: the page of a room has the origin null.
      cors: false,
      proxy: Object.fromEntries(['/api', '/mcp', '/room/', '/world/'].map((path) => [path, { target: `${origins.api}/studio`, ws: true }])),
    },
  });
  await page.listen();
  return () => page.close();
}
