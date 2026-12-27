// Everything the product needs, on this machine only: the real Workers on one Miniflare, the login emulator, the gateway in
// front of them and the page of Web. No request leaves the machine, because every Worker gets its outside from engineWorker.

import { join } from 'node:path';
import { createServer } from 'vite';
import { convertV4MiniflareOptions, Log, LogLevel, Miniflare } from '../../apps/engine/tests/helpers/local-engine.ts';
import { createSigner, startAuth } from './auth.ts';
import type { LocalContext } from './context.ts';
import { createGateway } from './gateway.ts';
import { engineWorker, fillEngine } from './workers/engine.ts';

export async function startLocal(context: LocalContext, print: (line: string) => void = console.log) {
  const { origins, state } = context;
  const signer = await createSigner();
  const gateway = createGateway(signer.sign, context.account);

  async function startBackend() {
    const engine = await engineWorker(context, signer.jwk);
    const workers = [engine].map((worker) => ({
      unsafeDirectSockets: [{ host: '127.0.0.1', port: 0 }],
      ...worker,
      outboundService: engine.outboundService,
    }));
    const runtime = new Miniflare(convertV4MiniflareOptions({
      cf: false, host: '127.0.0.1', port: 0, log: new Log(LogLevel.WARN), resourcePersistencePath: join(state, 'workers'), workers,
    }));
    await runtime.ready;
    await fillEngine(context, runtime);
    const auth = await startAuth(context, print);
    gateway.connect({
      auth: auth.handle,
      workers: Object.fromEntries(await Promise.all(workers.map(async ({ name }) => [name, await runtime.unsafeGetDirectURL(name)]))),
    });
    await auth.load();
    return async () => {
      gateway.connect(null);
      await runtime.dispose();
    };
  }

  const closeGateway = await gateway.listen(origins.api);
  let stopBackend = await startBackend();
  const closeWeb = await startWeb(context);
  return {
    /** Stops everything that has files open in the folder of the data, lets `change` replace them, and starts again. */
    async restart(change: () => Promise<void>) {
      await stopBackend();
      await change();
      stopBackend = await startBackend();
    },
    async close() {
      await closeWeb();
      closeGateway();
      await stopBackend();
    },
  };
}

async function startWeb({ root, origins, projectId }: LocalContext) {
  const app = join(root, 'apps/web');
  const port = Number(new URL(origins.web).port);
  // Vite prefers these to the .env files of the app.
  Object.assign(process.env, {
    VITE_FIREBASE_API_KEY: 'local',
    VITE_FIREBASE_APP_ID: 'local',
    VITE_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
    VITE_FIREBASE_MESSAGING_SENDER_ID: 'local',
    VITE_FIREBASE_PROJECT_ID: projectId,
    VITE_FIREBASE_STORAGE_BUCKET: `${projectId}.appspot.com`,
    VITE_AUTH_EMULATOR: origins.api,
    VITE_WEB_ORIGIN: origins.web,
    VITE_STUDIO_ORIGIN: origins.studio,
    VITE_ADVENTURE_MEDIA_ORIGIN: origins.web,
    VITE_GAME_ORIGINS: origins.games,
    VITE_UE_SCENE_URL: '',
    VITE_DEV_PROXY_TARGET: `${origins.api}/engine`,
    VITE_CODEX_SHELL_PROXY_TARGET: `${origins.api}/shell`,
    VITE_WEB_WORKER_PROXY_TARGET: '',
    VITE_E2E: '',
    VITE_SENTRY_DSN: '',
    // Two sets of data may run at once, and Vite refuses two servers on one cache.
    ANIFY_VITE_CACHE_DIR: `node_modules/.cache/local-vite/${port}`,
  });
  const web = await createServer({
    root: app, configFile: join(app, 'vite.config.ts'), logLevel: 'warn',
    // The terminal stays readable for the mails, and the browser has a console of its own.
    server: { host: 'localhost', port, strictPort: true, forwardConsole: false },
  });
  await web.listen();
  return () => web.close();
}
