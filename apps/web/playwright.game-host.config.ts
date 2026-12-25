import { defineConfig, devices } from '@playwright/test';

// Two real local origins on different hostnames, so cookies cannot be shared between the Web app and the games.
const webOrigin = `http://localhost:${process.env.ANIFY_GAME_WEB_PORT ?? 5173}`;
const backendPort = process.env.ANIFY_GAME_BACKEND_PORT ?? '8790';
const gatewayPort = process.env.ANIFY_GAME_GATEWAY_PORT ?? '8791';
const scenePort = process.env.ANIFY_UE_SCENE_PORT ?? '19178';
const gatewayOrigin = `http://localhost:${gatewayPort}`;
const engineOrigin = `http://localhost:${backendPort}`;

export default defineConfig({
  testDir: './tests/game-host',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  // One worker shares one synthetic Engine; shards need their own ports.
  fullyParallel: true,
  workers: 1,
  reporter: 'list',
  outputDir: `./node_modules/.cache/game-host-e2e-${new URL(webOrigin).port}`,
  use: { baseURL: webOrigin, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  metadata: { engineOrigin, gameOrigin: `http://127.0.0.1:${backendPort}` },
  webServer: [
    {
      command: 'node --experimental-strip-types tests/explore-ue/backend.ts',
      env: { ANIFY_UE_SCENE_PORT: scenePort, ANIFY_UE_WEB_ORIGIN: webOrigin },
      url: `http://localhost:${scenePort}/control`,
      reuseExistingServer: false,
    },
    {
      command: 'node --experimental-strip-types tests/game-host/backend.ts',
      env: { ANIFY_GAME_BACKEND_PORT: backendPort, ANIFY_GAME_GATEWAY_PORT: gatewayPort, ANIFY_GAME_WEB_ORIGIN: webOrigin },
      url: `${engineOrigin}/control`,
      reuseExistingServer: false,
    },
    {
      command: `./node_modules/.bin/vite --host localhost --port ${new URL(webOrigin).port} --strictPort`,
      // Every proxy ends at the test gateway, which forwards two exact routes to the synthetic Engine, so no test can reach preview or production.
      env: {
        TSR_ENABLE_ROUTE_GENERATION: 'false',
        VITE_CODEX_SHELL_PROXY_TARGET: gatewayOrigin,
        VITE_DEV_PROXY_TARGET: gatewayOrigin,
        VITE_E2E: '1',
        VITE_UE_SCENE_URL: `http://localhost:${scenePort}/index.html`,
        VITE_GAME_ORIGINS: `http://127.0.0.1:${backendPort}`,
        VITE_WEB_WORKER_PROXY_TARGET: gatewayOrigin,
      },
      url: webOrigin,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath: process.env.ANIFY_CHROMIUM_PATH } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], launchOptions: { executablePath: process.env.ANIFY_WEBKIT_PATH } } },
  ],
});
