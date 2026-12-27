import { defineConfig, devices } from '@playwright/test';

// Keep E2E isolated from the interactive local application on port 5173.
const port = Number(process.env.ANIFY_E2E_PORT ?? 5175);
const baseURL = `http://127.0.0.1:${port}`;
// Synthetic pages of the scene and of games, 1000 ports apart so that runs on neighbouring ports do not meet. Another hostname makes them another site for the browser.
const sceneOrigin = `http://localhost:${port + 1000}`;
const gameOrigin = `http://localhost:${port + 2000}`;
// The tests control the server of the games through the other name.
const gameControl = `http://127.0.0.1:${port + 2000}/control`;
const buildDir = './node_modules/.cache/e2e-build';

const appEnv = {
  // Firebase refuses to start without these names. Any value will do, as nothing reaches it.
  VITE_FIREBASE_API_KEY: 'placeholder',
  VITE_FIREBASE_APP_ID: 'placeholder',
  VITE_FIREBASE_AUTH_DOMAIN: 'placeholder.firebaseapp.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'placeholder',
  VITE_FIREBASE_PROJECT_ID: 'placeholder',
  VITE_FIREBASE_STORAGE_BUCKET: 'placeholder',
  VITE_WEB_ORIGIN: baseURL,
  VITE_STUDIO_ORIGIN: 'https://studio.test',
  // The synthetic pictures and videos of Engine. The page may load from no other site.
  VITE_ADVENTURE_MEDIA_ORIGIN: 'https://assets.test',
  VITE_GAME_ORIGIN: gameOrigin,
  VITE_UE_SCENE_URL: `${sceneOrigin}/index.html`,
};
const sceneServer = {
  command: 'node tests/explore-ue/backend.ts',
  env: { ANIFY_UE_SCENE_PORT: String(port + 1000), ANIFY_UE_WEB_ORIGIN: baseURL },
  url: `${sceneOrigin}/control`,
};
const gameServer = {
  command: 'node tests/game-host/backend.ts',
  env: { ANIFY_GAME_PORT: String(port + 2000), ANIFY_GAME_WEB_ORIGIN: baseURL },
  url: gameControl,
};
// Only Chromium can be muted, so a test in WebKit must never turn the sound on.
const muted = { launchOptions: { args: ['--mute-audio'] } };
const mobile = { testDir: './e2e', testMatch: /mobile-layout\.spec\.ts/ };

// `test:e2e:build` runs production builds with the real Firebase SDK, everything else runs the development server.
const onBuild = {
  webServer: [
    sceneServer,
    gameServer,
    {
      // A build without a scene comes first in the life of an installed app. Verify has already made one.
      command: `${process.env.ANIFY_E2E_PLAIN_BUILD ? '' : `VITE_UE_SCENE_URL= VITE_SENTRY_DSN= ./node_modules/.bin/vite build --outDir ${buildDir}/old && `}./node_modules/.bin/vite build --outDir ${buildDir}/new && exec node tests/explore-ue-build/server.ts`,
      env: {
        ...appEnv,
        // The server of the builds also stands for Sentry.
        VITE_SENTRY_DSN: `http://public@127.0.0.1:${port}/1`,
        ANIFY_E2E_NEW_BUILD: `${buildDir}/new`,
        ANIFY_E2E_OLD_BUILD: process.env.ANIFY_E2E_PLAIN_BUILD ?? `${buildDir}/old`,
        ANIFY_E2E_PORT: String(port),
      },
      url: baseURL,
      timeout: 120_000,
    },
  ],
  // One server switches between two builds.
  workers: 1,
  projects: [
    {
      name: 'build',
      testDir: './tests/explore-ue-build',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'] },
      },
    },
    { name: 'build-webkit', testDir: './tests/explore-ue-build', testMatch: /reports\.spec\.ts/, use: { ...devices['iPhone 15'] } },
  ],
};

const onDevServer = {
  webServer: [
    sceneServer,
    gameServer,
    {
      command: `./node_modules/.bin/vite --host 127.0.0.1 --port ${port} --strictPort`,
      env: {
        ...appEnv,
        // Vite refuses a second server on one dependency cache, because each may replace the files of the other.
        ANIFY_VITE_CACHE_DIR: `node_modules/.cache/e2e-vite/${port}`,
        // An API call that a test does not answer must fail instead of leaving this machine. The scene server refuses it, as Vite logs every call to a closed port.
        VITE_CODEX_SHELL_PROXY_TARGET: sceneOrigin,
        VITE_DEV_PROXY_TARGET: sceneOrigin,
        VITE_E2E: '1',
        VITE_WEB_WORKER_PROXY_TARGET: sceneOrigin,
      },
      url: baseURL,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'chromium', testDir: './e2e', testIgnore: mobile.testMatch, use: { ...devices['Desktop Chrome'], ...muted } },
    {
      name: 'scene',
      testDir: './tests',
      testMatch: /(explore-ue|game-host)\/[^/]+\.spec\.ts/,
      // The synthetic scene and games keep one state for everybody.
      workers: 1,
      use: { ...devices['Desktop Chrome'], ...muted },
    },
    { name: 'scene-webkit', testDir: './tests/explore-ue', testMatch: /table\.spec\.ts/, workers: 1, use: { ...devices['iPhone 15'] } },
    { name: 'iphone', ...mobile, use: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } } },
    // The tests with sizes of their own need one phone only, and the others have run on the smallest one.
    { name: 'compact', ...mobile, grepInvert: /@own-size/, use: { ...devices['Pixel 7'], ...muted, viewport: { width: 320, height: 568 } } },
    { name: 'pixel', ...mobile, grep: /@own-size/, use: { ...devices['Pixel 7'], ...muted } },
  ],
};

export default defineConfig({
  // Only a guard against a hang: the longest flows take 45 s on a CI machine. Every single expectation has its own limit below.
  timeout: 120_000,
  expect: {
    timeout: 10_000,
  },
  // Every test brings its own page and backend, so shards can split single files.
  fullyParallel: true,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  // Playwright empties this folder at the start, so parallel runs need their own.
  outputDir: `test-results/${port}`,
  metadata: { sceneOrigin, gameOrigin, gameControl },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  ...(process.env.ANIFY_E2E_BUILD ? onBuild : onDevServer),
});
