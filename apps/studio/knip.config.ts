import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  entry: ['src/main.tsx', 'worker/index.ts', 'scripts/*.ts', 'tests/fixtures/isolated-worker.ts'],
  ignore: [
    'src/components/ui/**',
    'src/routeTree.gen.ts',
    'worker-configuration.d.ts',
  ],
  ignoreDependencies: ['@sentry/react', 'clsx', 'tailwind-merge'],
};

export default config;
