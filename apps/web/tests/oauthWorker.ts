import { registerHooks } from 'node:module';

// The real Worker entry and the real OAuth library run in this process; the runtime module, the bindings and Firebase are stand-ins.
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:workers'
    ? { url: `data:text/javascript,${encodeURIComponent('export const env = { FIREBASE_API_KEY: "key" }; export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')}`, shortCircuit: true }
    : next(specifier, context)),
});
export const { default: worker } = await import(new URL('../worker/anify-worker.ts', import.meta.url).href);
const runtime = 'cloudflare:workers';
export const { env: workerEnv } = await import(runtime) as { env: Record<string, unknown> };

/** A KV namespace that keeps its values in memory and only notes their expiry. */
export function memory() {
  const values = new Map<string, string>();
  const lifetimes = new Map<string, number | undefined>();
  return {
    lifetimes,
    get: async (key: string, options?: { type?: string }) => {
      const value = values.get(key);
      return value === undefined ? null : options?.type === 'json' ? JSON.parse(value) : value;
    },
    put: async (key: string, value: string, options?: { expirationTtl?: number }) => { values.set(key, value); lifetimes.set(key, options?.expirationTtl); },
    delete: async (key: string) => void values.delete(key),
    list: async ({ prefix = '' } = {}) => ({ keys: [...values.keys()].filter((name) => name.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
}
