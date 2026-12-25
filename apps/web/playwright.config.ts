import { defineConfig, devices } from '@playwright/test';

// Keep E2E isolated from the interactive local application on port 5174.
const port = Number(process.env.ANIFY_E2E_PORT ?? 5175);
const baseURL = `http://127.0.0.1:${port}`;
// Every proxy points at a closed port: an API call that a test does not answer must fail instead of leaving this machine.
const nowhere = 'http://127.0.0.1:9';

export default defineConfig({
  testDir: './e2e',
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
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: `./node_modules/.bin/vite --host 127.0.0.1 --port ${port}`,
    env: {
      TSR_ENABLE_ROUTE_GENERATION: 'false',
      VITE_CODEX_SHELL_PROXY_TARGET: nowhere,
      VITE_DEV_PROXY_TARGET: nowhere,
      VITE_E2E: '1',
      // Firebase refuses to start without these names. Any value will do, as E2E mode signs in a synthetic user.
      VITE_FIREBASE_API_KEY: 'placeholder',
      VITE_FIREBASE_APP_ID: 'placeholder',
      VITE_FIREBASE_AUTH_DOMAIN: 'placeholder.firebaseapp.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: 'placeholder',
      VITE_FIREBASE_PROJECT_ID: 'placeholder',
      VITE_FIREBASE_STORAGE_BUCKET: 'placeholder',
      VITE_WEB_WORKER_PROXY_TARGET: nowhere,
    },
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /mobile-layout\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'iphone',
      testMatch: /mobile-layout\.spec\.ts/,
      use: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'compact',
      testMatch: /mobile-layout\.spec\.ts/,
      use: { ...devices['Pixel 7'], viewport: { width: 320, height: 568 } },
    },
    {
      name: 'pixel',
      testMatch: /mobile-layout\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
    },
  ],
});
