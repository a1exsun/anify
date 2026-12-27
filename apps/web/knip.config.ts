import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  // Knip would load vite.config.ts, which throws without the VITE_FIREBASE_* variables. It is still read as a file.
  vite: false,
  entry: [
    'src/main.tsx!',
    // The route generator loads every file in src/routes.
    'src/routes/**/*.tsx!',
    // The conversation with the AI, for the creation page that comes next. Remove this line with that page.
    'src/create/agent.ts!',
    // The messages of a game at the table, which the games import. Games come and go, so none is counted on.
    'src/game-host/stage.ts!',
    'scripts/*.ts',
    'playwright.acceptance.config.ts',
    'tests/**/*.{test,spec}.ts',
    'e2e/**/*.spec.ts',
    // Started or served by path from the specs and the Playwright configs.
    'e2e/fixtures/adventure-entry-host.tsx',
    'tests/{explore-ue,game-host}/backend.ts',
    'tests/explore-ue-build/server.ts',
  ],
  project: ['{src,server,worker}/**/*.{ts,tsx}!', '{scripts,tests,e2e}/**/*.{ts,tsx}', '*.config.ts'],
  ignore: ['games/**'],
  // Built into the Workers runtime as cloudflare:workers.
  ignoreDependencies: ['cloudflare'],
};

export default config;
