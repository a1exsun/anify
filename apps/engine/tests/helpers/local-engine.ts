// A disposable Engine on the real workerd runtime, for HTTP and browser tests.
// It never reads wrangler.jsonc, so no remote binding can exist: storage lives in a new
// temporary directory and every outbound request is answered or refused in this process.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { companionWorld, publishedWorld } from './companion-worlds.ts';
import { engineClient, type Account } from './engine-client.ts';
import { KEEP_FIRST_REVISION, promptValues, PUBLISH_PROMPTS } from './prompt-fixture.ts';

// Both ship inside wrangler, which is the declared dependency.
const wranglerRequire = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'));
export const { Miniflare, convertV4MiniflareOptions, Log, LogLevel, Response: RuntimeResponse } = wranglerRequire('miniflare');
export const { build } = wranglerRequire('esbuild');

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const PROJECT = 'anify-local-fixture';
const MEDIA_ORIGIN = 'https://media.fixture.invalid';
// C starts without a save, for first-time setup.
const ACCOUNTS: Record<Account, string> = { A: 'fixture-user-a', B: 'fixture-user-b', C: 'fixture-user-c' };
const SAMPLES = { png: readFileSync(new URL('sample.png', import.meta.url)), mp4: readFileSync(new URL('sample.mp4', import.meta.url)) };
// The public files that the prologue of a test world shows instead of rendering.
const FIXED_ASSETS = ['intro/immersive-1.png', 'intro/immersive-2.png', 'intro/immersive-3.png', 'intro/gen-1.png', 'intro/gen-1.mp4'];

/** Refuse to start, before anything is written, unless every binding is local to this process. */
export function assertLocalOnly(options: Record<string, unknown>): void {
  const allowed = new Set(['cf', 'host', 'port', 'modules', 'script', 'compatibilityDate', 'compatibilityFlags', 'bindings',
    'kvNamespaces', 'r2Buckets', 'd1Databases', 'durableObjects', 'resourcePersistencePath', 'outboundService']);
  for (const key of Object.keys(options)) assert.ok(allowed.has(key), `Local fixture refuses the non-local option "${key}".`);
  assert.equal(options.cf, false, 'Miniflare must not fetch request metadata.');
  assert.equal(options.host, '127.0.0.1');
  assert.equal(typeof options.outboundService, 'function', 'Outbound requests must be intercepted.');
  assert.ok(String(options.resourcePersistencePath).startsWith(join(tmpdir(), 'anify-local-engine-')), 'Storage must be a new temporary directory.');
  for (const kind of ['kvNamespaces', 'r2Buckets', 'd1Databases'] as const) {
    for (const id of Object.values(options[kind] as Record<string, unknown>)) {
      assert.ok(typeof id === 'string' && id.startsWith('local-'), `Local fixture refuses the ${kind} binding ${JSON.stringify(id)}.`);
    }
  }
  for (const binding of Object.values(options.durableObjects as Record<string, { className?: string; scriptName?: string }>)) {
    assert.ok(binding.className && !binding.scriptName, 'Durable Objects must run in this Worker.');
  }
}

/** Miniflare expects its own Response class from a function service. */
export function runtimeService(answer: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    const response = await answer(request);
    return new RuntimeResponse(await response.arrayBuffer(), { status: response.status, headers: Object.fromEntries(response.headers) });
  };
}

/** The real Engine Worker, with an answer for every request it sends out. `node --run dev` of the repository runs the same one. */
export async function engineWorker(bindings: Record<string, string>, jwk: object, refused: string[] = [], renders: Array<Record<string, any>> = []) {
  const bundle = await build({
    // Shell runs here without its Worker, which answers this path through its binding to PublishedPrompts.
    stdin: { resolveDir: new URL('../../worker', import.meta.url).pathname, loader: 'ts', contents: `
      import engine, { PublishedPrompts } from './entrypoint.ts';
      export * from './entrypoint.ts';
      export default { fetch: (request, env, ctx) => new URL(request.url).pathname === '/api/v1/prompts/latest'
        ? new PublishedPrompts(ctx, env).fetch(request) : engine.fetch(request, env, ctx) };` },
    bundle: true, write: false, format: 'esm', target: 'es2022', conditions: ['workerd', 'worker', 'browser'],
    external: ['cloudflare:*', 'node:*'], jsx: 'automatic', jsxImportSource: 'hono/jsx', logLevel: 'error',
  });
  return {
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-07-14',
    compatibilityFlags: ['nodejs_compat'],
    bindings: {
      ENVIRONMENT: 'development',
      OIY_API_KEY: 'synthetic',
      OIY_IMAGE_MODEL: 'image-model.gguf',
      OIY_IMAGE_ENDPOINT: `${MEDIA_ORIGIN}/endpoints/local/00000000-0000-4000-8000-000000000001/`,
      OIY_VIDEO_ENDPOINT: `${MEDIA_ORIGIN}/endpoints/local/00000000-0000-4000-8000-000000000002/`,
      ...bindings,
    },
    kvNamespaces: { WORLD_DATA: 'local-worlds' },
    r2Buckets: { GS_ASSETS: 'local-public', ANIFY_MEDIA_ASSETS: 'local-media' },
    d1Databases: { PROMPT_DB: 'local-content' },
    durableObjects: {
      USER_STATE: { className: 'UserStateDO', useSQLite: true },
      ADVENTURE_MEDIA: { className: 'AdventureMedia', useSQLite: true },
    },
    outboundService: runtimeService(async (request: Request) => {
      const url = new URL(request.url);
      if (request.url === JWKS_URL) return Response.json({ keys: [jwk] });
      if (url.origin === MEDIA_ORIGIN) {
        if (url.pathname.endsWith('/anify/runtime')) return Response.json({ protocol: 1, durablePrompts: true, queueProtection: true });
        if (url.pathname.endsWith('/prompt')) {
          const body = await request.json() as Record<string, any>;
          renders.push(body);
          return Response.json({ prompt_id: body.prompt_id });
        }
        // Every submitted render is done by the next poll, so the real alarm stores a sample file in local R2.
        const extension = url.pathname.includes('000000000001/') ? 'png' : 'mp4';
        const [, rendered] = /\/history\/([^/]+)$/.exec(url.pathname) ?? [];
        if (rendered && renders.some(({ prompt_id }) => prompt_id === rendered)) {
          return Response.json({ [rendered]: { status: { status_str: 'success' }, outputs: { 1: { images: [{ filename: `sample.${extension}`, type: 'output' }] } } } });
        }
        if (url.pathname.endsWith('/view')) return new Response(SAMPLES[extension]);
        return Response.json({});
      }
      refused.push(url.origin);
      return new Response('Outbound network is disabled in the local fixture.', { status: 599 });
    }),
  };
}

/** The current prompts and the public files of the test prologue. Safe to repeat on storage that has them. */
export async function seedEngine(runtime: any, worker?: string): Promise<void> {
  const db = await runtime.getD1Database('PROMPT_DB', worker);
  if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'prompt_registry'").first()) {
    await db.prepare(readFileSync(new URL('../../migrations/0006_prompt_registry.sql', import.meta.url), 'utf8')).run();
  }
  const [[key, documents]] = Object.entries(promptValues) as [[string, string]];
  await (await runtime.getKVNamespace('WORLD_DATA', worker)).put(key, documents);
  await db.batch([db.prepare(PUBLISH_PROMPTS).bind(documents, key.split(':').at(-1)), db.prepare(KEEP_FIRST_REVISION)]);
  const scenes = await runtime.getR2Bucket('GS_ASSETS', worker);
  for (const file of FIXED_ASSETS) {
    const video = file.endsWith('.mp4');
    await scenes.put(file, video ? SAMPLES.mp4 : SAMPLES.png, { httpMetadata: { contentType: video ? 'video/mp4' : 'image/png' } });
  }
}

export async function startLocalEngine(options: { port?: number; corsOrigin?: string; worlds?: Array<{ key: string; value: string }> } = {}) {
  const storage = mkdtempSync(join(tmpdir(), 'anify-local-engine-'));
  const removeStorage = () => rmSync(storage, { recursive: true, force: true });
  // Miniflare handles termination signals itself and then exits, so cleanup belongs to the exit event.
  process.once('exit', removeStorage);
  const keys = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(keys.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' };
  const tokens = Object.fromEntries(await Promise.all(Object.entries(ACCOUNTS).map(async ([account, uid]) => [account,
    await new SignJWT({ email: `${uid}@fixture.invalid`, email_verified: true }).setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
      .setSubject(uid).setIssuer(`https://securetoken.google.com/${PROJECT}`).setAudience(PROJECT)
      .setIssuedAt().setExpirationTime('12h').sign(keys.privateKey),
  ]))) as Record<Account, string>;

  const mediaSigningKey = crypto.randomUUID() + crypto.randomUUID();
  const refused: string[] = [];
  const renders: Array<Record<string, any>> = [];
  const config = {
    cf: false,
    host: '127.0.0.1',
    port: options.port ?? 0,
    resourcePersistencePath: storage,
    ...await engineWorker({
      FIREBASE_PROJECT_ID: PROJECT,
      HOME_WORLD_ID: 'anthromyth',
      CORS_ORIGIN: options.corsOrigin ?? 'http://127.0.0.1:5173',
      ANIFY_MEDIA_SIGNING_KEY: mediaSigningKey,
    }, jwk, refused, renders),
  };
  assertLocalOnly(config);

  const runtime = new Miniflare(convertV4MiniflareOptions(config));
  const dispose = async () => {
    await runtime.dispose();
    removeStorage();
    process.off('exit', removeStorage);
  };
  try {
    const url: URL = await runtime.ready;
    const publish = async (key: string, value: string): Promise<void> => (await runtime.getKVNamespace('WORLD_DATA')).put(key, value);
    const unpublish = async (key: string): Promise<void> => (await runtime.getKVNamespace('WORLD_DATA')).delete(key);
    const worlds = [
      publishedWorld(companionWorld('anthromyth')),
      publishedWorld(companionWorld('world-one')),
      publishedWorld(companionWorld('world-two', { prologue: true })),
      ...(options.worlds ?? []).map(({ key, value }) => [key, value] as const),
    ];
    for (const [key, value] of worlds) await publish(key, value);
    await seedEngine(runtime);

    const { request, tool, save } = engineClient(url, tokens);

    /** Give an account a reality save with real progress: a purchase, a running adventure and one committed GM turn. */
    const seedReality = async (account: Account) => {
      const created = await request(account, 'POST', '/api/v1/player/save', { name: `Player ${account}`, worldId: 'anthromyth', language: 'en' });
      assert.equal(created.status, 200, await created.clone().text());
      const thread = `gm:reality-${account}`;
      await tool(account, 'anify_game_action', { operation_id: `seed-drop-${account}`, command: 'inventory.drop potion 1' });
      await tool(account, 'anify_game_action', { operation_id: `seed-enter-${account}`, command: 'explore.enter wilds' });
      await tool(account, 'anify_start_adventure', { operation_id: `seed-start-${account}`, session_intent: 'new', area_id: 'wilds' }, { thread });
      await tool(account, 'anify_apply_gm_resolution', { operation_id: `seed-start-${account}`,
        resolution: { type: 'adventure', narrative: `Reality opening ${account}.`, choices: ['One', 'Two', 'Three'] } }, { thread });
      await tool(account, 'anify_memory_remember', { operation_id: `seed-memory-${account}`, character: 'lynn_tale', memory: `Reality memory ${account}.` });
      return save(account);
    };

    return {
      url, storage, tokens, mediaSigningKey, uids: ACCOUNTS, refused, renders, request, tool, save, seedReality, publish, unpublish, dispose,
      /** Delete the stored files of finished media while their tasks remain. */
      loseAssets: async (bucket: 'ANIFY_MEDIA_ASSETS' | 'GS_ASSETS', keys: string[]): Promise<void> => (await runtime.getR2Bucket(bucket)).delete(keys),
      /** Overwrite one private media file, as a damaged or foreign upload would. */
      storeMedia: async (key: string, bytes: Uint8Array, httpMetadata: Record<string, string>): Promise<void> => {
        await (await runtime.getR2Bucket('ANIFY_MEDIA_ASSETS')).put(key, bytes, { httpMetadata });
      },
      /** Restart workerd on the same storage, as an eviction or redeploy would. */
      reload: async () => { await runtime.setOptions(convertV4MiniflareOptions({ ...config, port: Number(url.port) })); await runtime.ready; },
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

if (import.meta.main) {
  const worldsFile = process.env.FIXTURE_WORLDS;
  const engine = await startLocalEngine({
    port: Number(process.env.FIXTURE_PORT ?? 18979),
    corsOrigin: process.env.FIXTURE_CORS_ORIGIN,
    worlds: worldsFile ? JSON.parse(readFileSync(worldsFile, 'utf8')) : [],
  });
  const original = { A: await engine.seedReality('A'), B: await engine.seedReality('B') };
  const session = join(engine.storage, 'session.json');
  // Tokens are valid only for this process, but they still go to a private file instead of the console.
  writeFileSync(session, JSON.stringify({ url: engine.url.origin, uids: ACCOUNTS, tokens: engine.tokens, original }), { mode: 0o600 });
  console.log(JSON.stringify({ ready: true, url: engine.url.origin, session }));
}
