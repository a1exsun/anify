import { defineConfig, devices } from '@playwright/test';

// Keep E2E isolated from the interactive local application on port 5174.
const port = Number(process.env.ANIFY_E2E_PORT ?? 5175);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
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
    env: { ...process.env, VITE_E2E: '1', TSR_ENABLE_ROUTE_GENERATION: 'false' },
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
