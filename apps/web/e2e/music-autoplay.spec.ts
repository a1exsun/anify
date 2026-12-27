import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeSettings } from './fixtures/page';
import { createBaseSave } from './fixtures/save';

// For Chrome the snapshots of a trace are actions of the player, which let music start by itself.
test.use({ trace: 'off' });

test('a player who left the sound on hears nothing before the first touch of a new visit, and no track twice in a row', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
  await storeSettings(page, { soundEnabled: true });
  const downloads: string[] = [];
  // A tenth of a second of silence, so that one track soon follows another.
  const silence = Buffer.alloc(844);
  silence.write('RIFF', 0); silence.writeUInt32LE(836, 4); silence.write('WAVEfmt ', 8); silence.writeUInt32LE(16, 16);
  silence.writeUInt16LE(1, 20); silence.writeUInt16LE(1, 22); silence.writeUInt32LE(8000, 24); silence.writeUInt32LE(8000, 28);
  silence.writeUInt16LE(1, 32); silence.writeUInt16LE(8, 34); silence.write('data', 36); silence.writeUInt32LE(800, 40); silence.fill(128, 44);
  await page.route('**/*.mp3', (route) => {
    // The page asks once whether there is any music, which loads none.
    if (route.request().method() === 'HEAD') return route.fulfill();
    downloads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: 'audio/wav', body: silence });
  });
  await page.addInitScript(() => {
    const played: string[] = [];
    Object.assign(window, { playedTracks: played });
    const play = HTMLMediaElement.prototype.play;
    let waiting = 0;
    const settle = () => { waiting -= 1; if (waiting === 0) console.debug('music attempts settled'); };
    HTMLMediaElement.prototype.play = function () {
      played.push(this.src);
      waiting += 1;
      const attempt = play.call(this);
      attempt.then(settle, settle);
      return attempt;
    };
  });
  const played = () => page.evaluate(() => (window as unknown as { playedTracks: string[] }).playedTracks);

  // Every look at the page counts as an action of the player too, so the page tells by itself that the browser has answered.
  const settled = page.waitForEvent('console', (message) => message.text() === 'music attempts settled');
  await page.goto('/');
  await settled;
  const button = page.getByTestId('background-music-button');
  await expect(button).toHaveAccessibleName('Turn on sound');
  const attempts = (await played()).length;
  expect(attempts).toBeGreaterThan(0);
  expect(downloads).toEqual([]);

  await button.click();
  await expect.poll(async () => (await played()).length).toBeGreaterThan(attempts + 15);
  const tracks = (await played()).slice(attempts);
  expect(tracks.filter((track, index) => track === tracks[index - 1])).toEqual([]);
  expect(downloads[0]).toMatch(/^\/r2\/web\/v1\/music\/explore-0[1-4]\.mp3$/u);
});
