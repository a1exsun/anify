import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

// NotSupportedError is a real failure. It shows that the warnings of the other two would be seen.
for (const [name, warns] of [['NotAllowedError', false], ['AbortError', false], ['NotSupportedError', true]] as const) {
  test(`background music that stops with ${name} logs ${warns ? 'a warning' : 'nothing'}`, async ({ page }) => {
    const logged: string[] = [];
    page.on('console', (message) => { if (message.text().includes('[BackgroundMusicPlayer]')) logged.push(message.text()); });
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town' }) });
    await page.addInitScript((errorName) => {
      HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('No playback.', errorName));
    }, name);
    await page.goto('/');
    const button = page.getByTestId('background-music-button');
    const blocked = name === 'NotAllowedError';
    await expect(button).toHaveAccessibleName(blocked ? 'Play background music' : 'Mute background music');

    // A blocked player offers to play. Otherwise the first click mutes and the second one plays again.
    await button.click();
    if (!blocked) await button.click();
    await expect(page.getByText('Play BGM?')).toHaveCount(blocked ? 1 : 0);
    await expect(button).toHaveAccessibleName(blocked ? 'Play background music' : 'Mute background music');
    // The console arrives in order, so nothing is still on its way after this.
    await page.evaluate(() => console.info('[BackgroundMusicPlayer] end'));
    await expect.poll(() => logged.at(-1)).toContain('end');
    expect(logged.some((text) => text.includes('Failed to start playback'))).toBe(warns);
  });
}
