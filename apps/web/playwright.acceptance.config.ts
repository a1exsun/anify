import { defineConfig } from '@playwright/test';

/** The address of the deployed Web, for the short check of Preview. Without it, the whole game is played on this machine. */
const deployed = process.env.ACCEPTANCE_URL;

/** The Linux runners of GitHub draw the scene in software, where one frame can take seconds. */
const noGpu = process.platform === 'linux';

// Debug mode answers with fixed replies in both, so no model runs.
export default defineConfig({
  testDir: './tests/acceptance',
  outputDir: './test-results/acceptance',
  reporter: 'list',
  retries: 0,
  expect: { timeout: 20_000 },
  ...(deployed ? {
    testMatch: 'preview.spec.ts',
    timeout: 90_000,
    workers: 1,
  } : {
    projects: [
      { name: 'chromium', testMatch: /(local|create)\.spec\.ts/ },
      // It has no switch that turns the sound off, so it never plays on the computer of a person.
      ...(process.env.CI ? [{ name: 'webkit', testMatch: 'create.spec.ts', use: { browserName: 'webkit' as const, launchOptions: { args: [] } } }] : []),
    ],
    // The first tests also wait until their states are made.
    timeout: 180_000,
    fullyParallel: true,
    workers: 2,
  }),
  use: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    navigationTimeout: 30_000,
    launchOptions: { args: ['--mute-audio'] },
    ...(deployed && {
      baseURL: deployed,
      // The scene needs WebGPU, which the bundled headless browser does not offer.
      channel: 'chrome',
      headless: false,
      // The page has to use the same software Vulkan as WebGPU: with OpenGL the two cannot share the canvas, and Chrome drops
      // WebGPU while the scene loads.
      launchOptions: { args: ['--mute-audio', ...(noGpu ? [
        '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
      ] : [])] },
      // A quarter of the pixels to draw.
      deviceScaleFactor: noGpu ? 1 : 2,
    }),
    // A click waits until its target has kept its place for two frames.
    actionTimeout: deployed && noGpu ? 60_000 : 20_000,
    // Logs and files of a run are public. A trace or a video would carry the account and every API answer.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
});
