import { expect } from '@playwright/test';

import { createCompanion, enterWorld } from '../../e2e/fixtures/adventureEntry.ts';
import { buildGame } from '../../games/build.ts';
import { test, ue } from './table.ts';

// Riichi is the only game with sounds.
test.use({ files: async ({}, use) => { await use(await buildGame('riichi')); }, language: 'en' });

test('nothing sounds on the way of a new player through home, the apartment, a game and an adventure', async ({ context, page }) => {
  await context.route('**/*.mp3', (route) => route.fulfill());
  const heard: string[] = [];
  await page.exposeFunction('heard', (what: string) => { heard.push(what); });
  await page.addInitScript(() => {
    const { heard } = window as unknown as { heard: (what: string) => void };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { heard(this.src); return play.call(this); };
    window.AudioContext = class extends AudioContext { constructor() { super(); heard('AudioContext'); } };
    // What the earlier setting left behind, which was on for everybody.
    if (window === window.top) localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: 'en' }, audio: { masterVolume: 80, musicEnabled: true, musicVolume: 70 } }, version: 0 }));
  });
  const button = page.getByTestId('background-music-button');

  await page.goto('/');
  await expect(button).toHaveAccessibleName('Turn on sound');
  // Any touch lets a page play.
  await page.mouse.click(5, 5);

  await page.goto('/explore');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
  await expect(button).toHaveAccessibleName('Turn on sound');
  await ue(page).getByRole('button', { name: 'Game at the table' }).click();
  const game = page.getByTestId('game-host').frameLocator('iframe');
  await expect(game.locator('#sound')).toHaveAttribute('aria-pressed', 'false');
  await game.locator('#begin').click();
  // A tile that is drawn or put down has a sound.
  await expect(game.locator('#log li[data-event=zimo], #log li[data-event=dapai]').first()).toBeAttached();

  await page.goto('/explore');
  await ue(page).getByRole('button', { name: 'Art adventure' }).click();
  await createCompanion(page, 'Mira');
  await enterWorld(page, 'sky');
  await page.getByRole('button', { name: 'Practice Forest' }).click();
  await page.getByTestId('adventure-quick-actions-toggle').click();
  const quickAction = page.getByTestId('adventure-quick-actions').getByRole('button', { name: 'Turn on sound' });
  await expect(quickAction).toBeVisible();
  expect(heard).toEqual([]);

  // The same ears hear the music once the player wants it.
  await quickAction.click();
  await expect.poll(() => heard).toContainEqual(expect.stringMatching(/\/music\/explore-0[1-4]\.mp3$/u));
});
