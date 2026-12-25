"use strict";
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  timeout: 120_000,
  fullyParallel: true,
  reporter: "list",
  use: { browserName: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
  ],
});
