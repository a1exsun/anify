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
  ignoreDependencies: ['cloudflare', '@sentry/react', 'clsx', 'tailwind-merge'],
  // These come with macOS, which the scripts need. CI runs on Linux, where the last one is missing.
  ignoreBinaries: ['ps', 'lsof'],
  ignoreUnresolved: ['/usr/bin/sandbox-exec'],
};

export default config;
