import { expect, test } from '@playwright/test';

test('an installed app opens a picture or video from Engine in its own tab, not the app page', async ({ context, page }) => {
  await page.goto('/login');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The test server refuses both paths. An answer of 200 would be the kept app page.
  for (const path of ['/r2/intro/gen-1.png', '/api/v1/adventure-media/task/asset']) {
    // A tab of its own, as for a player. The app may still load another page in the first one, which would replace the file.
    const tab = await context.newPage();
    expect((await tab.goto(path))!.status(), path).toBe(501);
  }
  // Another address in a new tab does come from the service worker, so the two above went past it.
  const app = await context.newPage();
  expect((await app.goto('/landing'))!.fromServiceWorker()).toBe(true);
});
