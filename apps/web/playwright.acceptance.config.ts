import { defineConfig } from '@playwright/test';

// The deployed Preview with a real account, Engine and scene. Debug mode answers with fixed replies, so no model runs.
export default defineConfig({
  testDir: './tests/acceptance',
  // Tests that open the scene have their own limit.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: './test-results/acceptance',
  use: {
    // The scene needs WebGPU, which the bundled headless browser does not offer.
    channel: 'chrome',
    headless: false,
    // The Linux runners of GitHub have no GPU, so Chrome renders the scene in software there. The page has to use the same
    // software Vulkan as WebGPU: with OpenGL the two cannot share the canvas, and Chrome drops WebGPU while the scene loads.
    launchOptions: { args: ['--mute-audio', ...(process.platform === 'linux' ? [
      '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
    ] : [])] },
    baseURL: 'https://preview.anify.ai',
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    // Logs and files of a run are public. A trace or a video would carry the account and every API answer.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
});
