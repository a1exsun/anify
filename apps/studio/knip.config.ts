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
  // Both come with macOS, which the script needs anyway.
  ignoreBinaries: ['ps', 'lsof'],
};

export default config;
