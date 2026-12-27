import type { createTestHarness, TestHarnessOptions } from 'wrangler'

type Worker = Extract<TestHarnessOptions['workers'][number], { config: unknown }>

/** Where the tests pretend that Web is. On this machine, because a browser keeps pages from elsewhere away from it. */
export const WEB_ORIGIN = 'http://localhost:5999'

/**
 * Starts Studio, and the Worker of the isolated origin beside it: `localhost` and `127.0.0.1` on the same port are two sites.
 * Both have to know their addresses, which are known only once the server listens.
 */
export async function listenAsTwoOrigins(server: ReturnType<typeof createTestHarness>, options: { root: string; workers: [Worker, ...Worker[]] }) {
  const { config: studio } = options.workers[0]
  const isolated = (GAME_ORIGIN: string): Worker => ({
    config: {
      name: 'isolated-origin',
      main: 'worker/isolated.ts',
      compatibility_date: studio.compatibility_date,
      compatibility_flags: ['nodejs_compat'],
      routes: ['127.0.0.1/*'],
      vars: { GAME_ORIGIN, WEB_ORIGIN },
      services: [{ binding: 'DRAFTS', service: studio.name!, entrypoint: 'DraftEntrypoint' }],
    },
  })
  await server.update({ ...options, workers: [...options.workers, isolated('')] })
  const { port } = (await server.listen()).url
  const origins = { STUDIO_ORIGIN: `http://localhost:${port}`, GAME_ORIGIN: `http://127.0.0.1:${port}` }
  await server.update({
    ...options,
    // A Worker with an address of its own keeps it.
    workers: [...options.workers.map(({ config }) => ({ config: { ...config, vars: { ...origins, ...config.vars } } })), isolated(origins.GAME_ORIGIN)],
  })
  return { studio: origins.STUDIO_ORIGIN, isolated: origins.GAME_ORIGIN }
}
