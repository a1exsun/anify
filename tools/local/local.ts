// Everything the product needs, on this machine only: the real Workers on one Miniflare, the login emulator, the gateway in
// front of them and the page of Web. No request leaves the machine, because every Worker gets its outside from engineWorker.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setDefaultAutoSelectFamily } from 'node:net';
import { join } from 'node:path';
import { convertV4MiniflareOptions, Log, LogLevel, Miniflare } from '../../apps/engine/tests/helpers/local-engine.ts';
import { createSigner, startAuth } from './auth.ts';
import type { LocalContext } from './context.ts';
import { createGateway } from './gateway.ts';
import { startModules } from './modules.ts';
import { engineWorker, fillEngine } from './workers/engine.ts';
import { shellWorker } from './workers/shell.ts';
import { fillStudio, gamesWorker, startStudioPage, studioWorker } from './workers/studio.ts';
import { ueWorker } from './workers/ue.ts';

// localhost has two addresses, and the servers here listen on the first one. Node gives a connection 250 ms before it tries the
// other one, and counts the time in which its own thread is busy. A start is that busy, and nobody listens on the other one.
setDefaultAutoSelectFamily(false);

export async function startLocal(context: LocalContext, print: (line: string) => void = console.log, pages = true) {
  const { origins, state } = context;
  const signer = await createSigner(context);
  const gateway = createGateway(signer.sign, context.account);

  async function startBackend() {
    const modules = await startModules();
    const engine = await engineWorker(context, signer.jwk, modules.origin);
    const { close: closeShell, ...shell } = await shellWorker(context);
    const workers = [engine, shell, await studioWorker(context, modules.bindings), await gamesWorker(context), await ueWorker(context, process.env.ANIFY_LOCAL_SCENE)].map((worker) => ({
      unsafeDirectSockets: [{ host: '127.0.0.1', port: 0 }],
      ...worker,
      outboundService: engine.outboundService,
    }));
    const runtime = new Miniflare(convertV4MiniflareOptions({
      cf: false, host: '127.0.0.1', port: 0, log: new Log(LogLevel.WARN), resourcePersistencePath: join(state, 'workers'), workers,
    }));
    await runtime.ready;
    await fillStudio(context, runtime);
    await fillEngine(context, runtime);
    await modules.fill(runtime);
    const auth = await startAuth(context, print);
    gateway.connect({
      auth: auth.handle,
      changeModules: modules.change,
      workers: Object.fromEntries(await Promise.all(workers.map(async ({ name }) => [name, await runtime.unsafeGetDirectURL(name)]))),
    });
    await auth.load();
    return async () => {
      gateway.connect(null);
      await runtime.dispose();
      modules.close();
      await closeShell();
    };
  }

  const closeGateway = await gateway.listen(origins.api);
  const closeScene = await gateway.listenFor('ue', origins.ue);
  // A start that takes long then shows what it waits for.
  print('  启动 Workers 和登录');
  let stopBackend = await startBackend();
  Object.assign(process.env, sharedVariables(context));
  if (pages) print('  启动网页');
  const closeWeb = pages ? await startWeb(context) : undefined;
  if (pages) print('  启动 Studio');
  const closeStudio = pages ? await startStudioPage(context) : undefined;
  return {
    serveStates: gateway.serveStates,
    serveChatGPT: gateway.serveChatGPT,
    /** Stops everything that has files open in the folder of the data, lets `change` replace them, and starts again. */
    async restart(change: () => Promise<void>) {
      await stopBackend();
      await change();
      stopBackend = await startBackend();
    },
    async close() {
      await closeWeb?.();
      await closeStudio?.();
      closeGateway();
      closeScene();
      await stopBackend();
    },
  };
}

/** What both pages read. Vite prefers these to the .env files of an app. */
const sharedVariables = ({ origins, projectId }: LocalContext) => ({
  VITE_FIREBASE_API_KEY: 'local',
  VITE_FIREBASE_APP_ID: 'local',
  VITE_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'local',
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_STORAGE_BUCKET: `${projectId}.appspot.com`,
  VITE_AUTH_EMULATOR: origins.api,
  VITE_WEB_ORIGIN: origins.web,
});

/** The page of Web, as a process of its own because its plugins look for routes and styles in the folder they are started in. */
async function startWeb({ root, origins }: LocalContext) {
  const { port } = new URL(origins.web);
  // It ends with its input, and so with this process, however this one ends.
  const endWithInput = 'data:text/javascript,process.stdin.on("end",()=>process.exit()).resume()';
  const child = spawn(process.execPath, ['--no-network-family-autoselection', '--import', endWithInput, 'node_modules/vite/bin/vite.js', '--host', 'localhost', '--port', port, '--strictPort', '--logLevel', 'warn'], {
    cwd: join(root, 'apps/web'),
    stdio: ['pipe', 'inherit', 'inherit'],
    env: {
      ...process.env,
      VITE_STUDIO_ORIGIN: origins.studio,
      VITE_ADVENTURE_MEDIA_ORIGIN: origins.web,
      VITE_GAME_ORIGIN: origins.games,
      VITE_UE_SCENE_URL: `${origins.ue}/`,
      VITE_DEV_PROXY_TARGET: `${origins.api}/engine`,
      VITE_CODEX_SHELL_PROXY_TARGET: `${origins.api}/shell`,
      VITE_WEB_WORKER_PROXY_TARGET: '',
      VITE_E2E: '',
      VITE_SENTRY_DSN: '',
      // Two sets of data may run at once, and Vite refuses two servers on one cache.
      ANIFY_VITE_CACHE_DIR: `node_modules/.cache/local-vite/${port}`,
    },
  });
  const exited = once(child, 'exit');
  while (!await fetch(origins.web).then(() => true, () => false)) {
    if (child.exitCode !== null) throw new Error('The page of Web did not start.');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return async () => {
    child.kill();
    await exited;
  };
}
