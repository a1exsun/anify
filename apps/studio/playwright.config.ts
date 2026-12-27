import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.ANIFY_STUDIO_E2E_PORT ?? 5176)
const baseURL = `http://127.0.0.1:${port}`
// Drawn without a graphics card in CI, which is slow.
const modulePage = { testDir: './module-page', use: devices['iPhone 15'], timeout: 90_000 }
const outDir = `node_modules/.cache/e2e-dist-${port}`

export default defineConfig({
  testDir: './e2e',
  // Vitest claims *.test.ts and *.spec.ts.
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  reporter: 'list',
  outputDir: 'node_modules/.cache/e2e-results',
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'studio', use: devices['Desktop Chrome'] },
    { ...modulePage, name: 'page-webkit' },
    { ...modulePage, name: 'page-chromium', use: { ...modulePage.use, browserName: 'chromium' } },
  ],
  webServer: {
    // The built app, because the development server never reads data again when the window regains focus.
    command: `./node_modules/.bin/vite build --outDir ${outDir} && ./node_modules/.bin/vite preview --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort`,
    env: {
      VITE_FIREBASE_API_KEY: 'placeholder',
      VITE_FIREBASE_APP_ID: 'placeholder',
      VITE_FIREBASE_AUTH_DOMAIN: 'placeholder.firebaseapp.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: 'placeholder',
      VITE_FIREBASE_PROJECT_ID: 'placeholder',
      VITE_FIREBASE_STORAGE_BUCKET: 'placeholder',
      // A closed port: a call that a test does not answer must not leave this machine.
      VITE_STUDIO_API_URL: 'http://127.0.0.1:9',
      VITE_WEB_ORIGIN: 'https://web.test',
      // Even with this address, a build must not contain the sign-in of the local start.
      VITE_AUTH_EMULATOR: 'http://auth-emulator.test',
    },
    url: baseURL,
    reuseExistingServer: false,
  },
})
