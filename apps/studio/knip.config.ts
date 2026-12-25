import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: [
    'src/main.tsx',
    'worker/index.ts',
    'scripts/*.ts',
    'tests/fixtures/isolated-worker.ts',
    // Loaded by path: Workers by Wrangler, game packages by the browser.
    'tests/isolated-games/**',
    'tests/fixtures/minimal-game/**',
  ],
  ignore: [
    'src/components/ui/**',
    'src/routeTree.gen.ts',
    'worker-configuration.d.ts',
  ],
  // `cloudflare:workers` is built into the Workers runtime.
  ignoreDependencies: ['cloudflare', '@sentry/react', 'clsx', 'tailwind-merge'],
};

export default config;
