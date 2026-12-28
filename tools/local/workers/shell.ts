// The Shell Worker of apps/codex-shell without its container: src/index.ts runs as it is, but the library
// @cloudflare/containers is replaced by one that passes every request on to the container's server, which runs here as a process.

import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { startServerProcess } from '../../../apps/codex-shell/tests/helpers/serverProcess.ts'
import { runtimeService } from '../../../apps/engine/tests/helpers/local-engine.ts'
import type { LocalContext } from '../context.ts'

const NO_MODEL = '本机没有接入模型，只能用固定回复。请先打开调试模式，再发一次。\n\n'
  + 'There is no model on this machine, only fixed replies. Turn on debug mode and send your message again.'

const CONTAINERS = `
  import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
  /** Which container works on a run. */
  export const containers = new Map();
  export class ContainerProxy extends WorkerEntrypoint {}
  export const getContainer = (binding, name) => binding.get(binding.idFromName(name));
  export class Container extends DurableObject {
    async containerFetch(input, init) {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      // A run that asks for the model gets the explanation as its reply, so that the page shows it.
      if (pathname === '/internal/run-stream') {
        const { debug, ownModel, runId } = await request.clone().json();
        containers.set(runId, this.ctx.id.toString());
        if (!debug && !ownModel) return new Response([
          { type: 'thread.started', thread_id: runId },
          { type: 'item.completed', item: { id: runId, type: 'agent_message', text: ${JSON.stringify(NO_MODEL)} } },
          { type: 'turn.completed', usage: null },
        ].map((event) => JSON.stringify(event) + '\\n').join(''));
      }
      // One server for all users, so it knows only the token it was started with.
      request.headers.set('x-anify-shell-internal-token', this.env.SERVER_TOKEN);
      return this.env.SERVER.fetch(request);
    }
  }`

const ENTRY = `
  import { containers } from '@cloudflare/containers';
  import worker, { CodexShell as Shell } from './index.ts';
  export default {
    ...worker,
    // Stands in for the network of the containers, through which only the model of the player is asked here.
    fetch(request, env, ctx) {
      const { pathname } = new URL(request.url);
      if (!pathname.startsWith('/phone/')) return worker.fetch(request, env, ctx);
      const containerId = containers.get(pathname.slice('/phone/'.length));
      return containerId
        ? Shell.outboundByHost['phone.model'](new Request('http://phone.model/' + pathname.slice('/phone/'.length), request), env, { containerId })
        : new Response(null, { status: 404 });
    },
  };
  export class CodexShell extends Shell {
    constructor(ctx, env) {
      super(ctx, env);
      // The local queue forgets its messages when it stops, and a run that nobody delivers would block its user.
      ctx.blockConcurrencyWhile(async () => {
        for (const { run_id: runId } of ctx.storage.sql.exec("SELECT run_id FROM runs WHERE status = 'queued'").toArray()) {
          await env.CODEX_RUN_QUEUE.send({ version: 1, shard: ctx.id.name, runId });
        }
      });
    }
  }`

/** Codex keeps its home in the state directory and reaches Engine through the gateway. */
export async function shellWorker({ root, state, origins, projectId }: Pick<LocalContext, 'root' | 'state' | 'origins' | 'projectId'>) {
  const app = join(root, 'apps/codex-shell')
  const { build } = createRequire(createRequire(join(app, 'package.json')).resolve('wrangler/package.json'))('esbuild')
  const bundle = await build({
    stdin: { contents: ENTRY, resolveDir: join(app, 'src'), loader: 'ts' },
    bundle: true, write: false, format: 'esm', target: 'es2022', conditions: ['workerd', 'worker', 'browser'],
    external: ['cloudflare:*', 'node:*'], logLevel: 'error',
    plugins: [{
      name: 'local-container',
      setup(build: any) {
        build.onResolve({ filter: /^@cloudflare\/containers$/ }, () => ({ path: 'containers', namespace: 'local' }))
        build.onLoad({ filter: /.*/, namespace: 'local' }, () => ({ contents: CONTAINERS }))
      },
    }],
  })

  const token = randomUUID()
  const { child, exited, port } = await startServerProcess({ home: join(state, 'codex'), engineMcpUrl: `${origins.api}/engine/mcp`, internalToken: token, phoneUrl: `${origins.api}/shell/phone/` })

  return {
    name: 'shell',
    modules: true,
    script: bundle.outputFiles[0].text as string,
    compatibilityDate: '2026-07-09',
    compatibilityFlags: ['nodejs_compat'],
    bindings: {
      FIREBASE_PROJECT_ID: projectId,
      WEB_ORIGIN: origins.web,
      CODEX_SHELL_MAX_CONCURRENCY: '1',
      ANIFY_CODEX_RUN_DLQ_NAME: 'local-runs-dlq',
      SERVER_TOKEN: token,
      // Only checked for their form. No request leaves the replaced container.
      ANIFY_ENGINE_MCP_URL: 'https://engine.invalid/mcp',
      ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: 'https://model.invalid',
      ANIFY_CODEX_SHELL_MODEL: 'none',
      OIY_PREVIEW_API_KEY: 'none',
    },
    serviceBindings: {
      SERVER: { external: { address: `127.0.0.1:${port}`, http: {} } },
      ENGINE_PROMPTS: runtimeService(({ url, method }) => fetch(`${origins.api}/engine${new URL(url).pathname}`, { method })),
    },
    r2Buckets: { CODEX_SESSION_SNAPSHOTS: 'local-snapshots' },
    durableObjects: { CODEX_SHELL: { className: 'CodexShell', useSQLite: true } },
    queueProducers: { CODEX_RUN_QUEUE: { queueName: 'local-runs' } },
    queueConsumers: {
      'local-runs': { maxBatchSize: 1, maxBatchTimeout: 0, maxRetries: 5, retryDelay: 1, deadLetterQueue: 'local-runs-dlq' },
      'local-runs-dlq': { maxBatchSize: 1, maxBatchTimeout: 0 },
    },
    /** Ends the server at once. The Shell marks a run in progress as interrupted when it starts again. */
    close: async () => {
      if (child.connected) child.disconnect()
      await exited
    },
  }
}
