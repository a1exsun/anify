import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: [
    'module-page/{room,world,chat}.ts',
    'module-page/*.e2e.ts',
    'scripts/*.ts',
    'tests/fixtures/isolated-worker.ts',
    // Loaded by path into a package.
    'tests/fixtures/minimal-game/**',
  ],
  // `cloudflare:workers` is built into the Workers runtime.
  ignoreDependencies: ['cloudflare'],
};

export default config;
