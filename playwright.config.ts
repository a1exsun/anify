import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.ANIFY_E2E_PORT ?? 4318)
const baseURL = `http://127.0.0.1:${port}`
export const homeURL = `http://127.0.0.1:${port + 10}`
const chrome = { channel: 'chrome' }

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    // Anything that is not loopback goes to a closed port.
    proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' },
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: [[port, 'samples/verification-page'], [port + 10, 'apps/home']].map(([at, app]) => ({
    command: `node_modules/.bin/vite preview ${app} --port ${at}`,
    url: `http://127.0.0.1:${at}`,
    reuseExistingServer: false,
  })),
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } } },
    { name: 'compact', use: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } } },
    { name: 'pixel', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1280, height: 800 } } },
  ],
})
