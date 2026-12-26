import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: [
    'scripts/*.ts',
    'tests/fixtures/isolated-worker.ts',
    // Loaded by path: Workers by Wrangler, game packages by the browser.
    'tests/isolated-games/**',
    'tests/fixtures/minimal-game/**',
  ],
  // `cloudflare:workers` is built into the Workers runtime.
  ignoreDependencies: ['cloudflare'],
  // Comes with macOS, which the scripts need. CI runs on Linux, where it is missing.
  ignoreUnresolved: ['/usr/bin/sandbox-exec'],
};

export default config;
