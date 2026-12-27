import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: [
    'module-page/{room,world,chat}.ts',
    'module-page/*.e2e.ts',
    'scripts/*.ts',
    'tests/fixtures/isolated-worker.ts',
    // The Worker of wrangler.games.preview.jsonc.
    'worker/isolated.ts',
  ],
  // `cloudflare:workers` is built into the Workers runtime.
  ignoreDependencies: ['cloudflare'],
};

export default config;
