import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeSettings } from './fixtures/page';
import { createBaseSave } from './fixtures/save';

test('music stops while the page is out of sight, and comes back only when the player has it on', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { calls });
    HTMLMediaElement.prototype.play = async () => { calls.push('play'); };
    HTMLMediaElement.prototype.pause = () => { calls.push('pause'); };
  });
  await page.goto('/');
  const button = page.getByTestId('background-music-button');
  // A page without a window never becomes hidden for real.
  const calls = (hidden: boolean) => page.evaluate((value) => {
    const { calls } = window as unknown as { calls: string[] };
    calls.length = 0;
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
    return [...calls];
  }, hidden);
  await expect(button).toHaveAccessibleName('Turn on sound');
  expect(await calls(false)).toEqual([]);
  await button.click();
  await expect(button).toHaveAccessibleName('Turn off sound');
  expect(await calls(true)).toEqual(['pause']);
  expect(await calls(false)).toEqual(['play']);
  await button.click();
  await expect(button).toHaveAccessibleName('Turn on sound');
  await calls(true);
  expect(await calls(false)).toEqual([]);
  // The next visit starts with the last choice.
  await button.click();
  await page.reload();
  await expect(button).toHaveAccessibleName('Turn off sound');
});

// NotSupportedError is a real failure. It shows that the warnings of the other two would be seen.
for (const [name, warns] of [['NotAllowedError', false], ['AbortError', false], ['NotSupportedError', true]] as const) {
  test(`background music that stops with ${name} logs ${warns ? 'a warning' : 'nothing'}`, async ({ page }) => {
    const logged: string[] = [];
    page.on('console', (message) => { if (message.text().includes('[BackgroundMusicPlayer]')) logged.push(message.text()); });
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
    await storeSettings(page, { soundEnabled: true });
    await page.addInitScript((errorName) => {
      HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('No playback.', errorName));
    }, name);
    await page.goto('/');
    // Only a browser that refuses changes the button, and it stays quiet until the next touch.
    await expect(page.getByTestId('background-music-button')).toHaveAccessibleName(name === 'NotAllowedError' ? 'Turn on sound' : 'Turn off sound');
    // The console arrives in order, so nothing is still on its way after this.
    await page.evaluate(() => console.info('[BackgroundMusicPlayer] end'));
    await expect.poll(() => logged.at(-1)).toContain('end');
    expect(logged.some((text) => text.includes('Failed to start playback'))).toBe(warns);
  });
}

test('an installation without music files shows no music button and asks for no track', async ({ page }) => {
  await storeSettings(page, { soundEnabled: true });
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
  const button = page.getByTestId('background-music-button');
  let status = 404;
  const methods: string[] = [];
  await page.route('**/*.mp3', (route) => {
    methods.push(route.request().method());
    return route.fulfill({ status });
  });
  const asked = page.waitForResponse((response) => response.request().method() === 'HEAD');
  await page.goto('/');
  await asked;
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(button).toHaveCount(0);
  // Coming back to the page starts the music where there is any.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#dock-explore')).toBeVisible();
  expect(methods).toEqual(['HEAD']);
  status = 200;
  await page.reload();
  await expect(button).toBeVisible();
});
