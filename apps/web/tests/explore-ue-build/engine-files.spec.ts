import { expect, test } from '@playwright/test';

test('an installed app opens a picture or video from Engine in its own tab, not the app page', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first page asks for the service worker only once it is loaded, so the next one is certain to go through it.
  await page.goto('/landing');
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  // The test server refuses both paths. An answer of 200 would be the kept app page.
  for (const path of ['/r2/intro/gen-1.png', '/api/v1/adventure-media/task/asset']) {
    expect((await page.goto(path))!.status(), path).toBe(501);
  }
});
