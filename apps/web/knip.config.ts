import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  // Knip would load vite.config.ts, which throws without the VITE_FIREBASE_* variables. It is still read as a file.
  vite: false,
  entry: [
    'src/main.tsx!',
    // The route generator loads every file in src/routes. That includes the /admin pages, which nothing links to:
    // they are opened by address and stay.
    'src/routes/**/*.tsx!',
    // The shop has no way in yet. The owner decides whether it gets one, so the panel and what it uses stay.
    'src/components/panels/ShopPanel.tsx!',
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
