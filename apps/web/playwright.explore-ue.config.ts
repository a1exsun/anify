import { defineConfig, devices } from '@playwright/test';

// The Web app and the synthetic scene use different hostnames, so the browser treats them as different sites.
const webPort = Number(process.env.ANIFY_UE_WEB_PORT ?? 5188);
const scenePort = Number(process.env.ANIFY_UE_SCENE_PORT ?? 19288);
const webOrigin = `http://127.0.0.1:${webPort}`;
const sceneOrigin = `http://localhost:${scenePort}`;
const gameOrigin = `http://localhost:${scenePort + 1}`;
// Every proxy points at a closed port: an API call that a test does not answer must fail instead of leaving this machine.
const nowhere = 'http://127.0.0.1:9';

export default defineConfig({
  testDir: './tests/explore-ue',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  // One worker shares one synthetic scene server.
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  outputDir: `./node_modules/.cache/explore-ue-e2e-${webPort}`,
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
      command: `./node_modules/.bin/vite --host 127.0.0.1 --port ${webPort} --strictPort`,
      env: {
        TSR_ENABLE_ROUTE_GENERATION: 'false',
        VITE_CODEX_SHELL_PROXY_TARGET: nowhere,
        VITE_DEV_PROXY_TARGET: nowhere,
        VITE_E2E: '1',
        VITE_GAME_ORIGINS: gameOrigin,
        VITE_UE_SCENE_URL: `${sceneOrigin}/index.html`,
        VITE_WEB_WORKER_PROXY_TARGET: nowhere,
      },
      url: webOrigin,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium', launchOptions: { executablePath: process.env.ANIFY_CHROMIUM_PATH } } },
    { name: 'mobile', grep: /@mobile/, use: { ...devices['Pixel 7'], channel: 'chromium', launchOptions: { executablePath: process.env.ANIFY_CHROMIUM_PATH } } },
  ],
});
