import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.ANIFY_E2E_PORT ?? 4318)
const baseURL = `http://127.0.0.1:${port}`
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
  webServer: {
    command: `node_modules/.bin/vite preview apps/web --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } } },
    { name: 'compact', use: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } } },
    { name: 'pixel', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1280, height: 800 } } },
  ],
})
