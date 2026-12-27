// The browser tests of a game at the table: the real page and the game, with the stand-in for the scene. A game uses it with
// `export { default } from "../playwright.table.ts"` in its own playwright.config.ts.
import { devices } from "@playwright/test";

import web from "../playwright.config.ts";

export default {
  ...web,
  testDir: "e2e",
  outputDir: "test-results",
  reporter: "list",
  workers: 1,
  webServer: [web.webServer!].flat().map((server) => ({ ...server, cwd: `${import.meta.dirname}/..` })),
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: ["--mute-audio"] } } },
    { name: "webkit", use: devices["iPhone 15"] },
  ],
};
