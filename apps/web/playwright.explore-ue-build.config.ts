import { defineConfig, devices } from '@playwright/test';

// Production builds with the real Firebase SDK. Every identity answer is synthetic and nothing but loopback resolves.
const webPort = Number(process.env.ANIFY_UE_WEB_PORT ?? 5190);
const scenePort = Number(process.env.ANIFY_UE_SCENE_PORT ?? 19290);
const webOrigin = `http://127.0.0.1:${webPort}`;
const sceneOrigin = `http://localhost:${scenePort}`;
const gameOrigin = `http://localhost:${scenePort + 1}`;
const dir = './node_modules/.cache/explore-ue-build';

export default defineConfig({
  testDir: './tests/explore-ue-build',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  outputDir: `./node_modules/.cache/explore-ue-build-e2e-${webPort}`,
  use: { baseURL: webOrigin, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  metadata: { sceneOrigin, gameOrigin },
  webServer: [
    {
      command: 'node --experimental-strip-types tests/explore-ue/backend.ts',
      env: { ANIFY_UE_SCENE_PORT: String(scenePort), ANIFY_UE_WEB_ORIGIN: webOrigin },
      url: `${sceneOrigin}/control`,
      reuseExistingServer: false,
    },
    {
      command: `VITE_UE_SCENE_URL= ./node_modules/.bin/vite build --outDir ${dir}/old & ./node_modules/.bin/vite build --outDir ${dir}/new && wait && exec node --experimental-strip-types tests/explore-ue-build/server.ts`,
      env: {
        ANIFY_UE_BUILD_DIR: dir,
        ANIFY_UE_WEB_PORT: String(webPort),
        TSR_ENABLE_ROUTE_GENERATION: 'false',
        VITE_GAME_ORIGINS: gameOrigin,
        VITE_UE_SCENE_URL: `${sceneOrigin}/index.html`,
      },
      url: webOrigin,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [{
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      channel: 'chromium',
      launchOptions: {
        args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'],
        executablePath: process.env.ANIFY_CHROMIUM_PATH,
      },
    },
  }],
});
