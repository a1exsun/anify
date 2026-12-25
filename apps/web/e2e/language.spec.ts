import { expect, test } from '@playwright/test';

import { installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

for (const language of ['en', 'zh'] as const) {
  test(`the gallery describes its pictures in ${language}`, async ({ page }) => {
    const wrong = language === 'zh' ? /AI-generated|^Video$|^Close$/ : /\p{Script=Han}/u;
    await page.addInitScript((value) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 })), language);
    await installGameApiMock(page);
    await page.goto('/gallery');
    const pictures = page.locator('section img');
    await expect(pictures).toHaveCount(12);
    for (const picture of await pictures.all()) await expect(picture).toHaveAccessibleName(/^AI[- ]/);
    await pictures.first().click();
    await expect(page.getByRole('button', { name: language === 'zh' ? '关闭' : 'Close', exact: true })).toBeVisible();
    await expect(page.getByText(language === 'zh' ? '视频' : 'Video', { exact: true })).toBeVisible();
    await expect(page.getByAltText(wrong).or(page.getByLabel(wrong)).or(page.locator('main').getByText(wrong))).toHaveCount(0);
  });
}

test('English of the prologue fits a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, {
    codexOutput: `The forest trail opens again.\n[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: 'Wisdom (Perception)', description: '15 vs DC 12 — success.' })}]\n[CHOICES: ["Advance","Observe","Wait"]]`,
    initialSave: createBaseSave({ currentAreaId: 'town' }), introCompleted: false,
    prologue: createAdventureSession({ campaignZero: true, gmThreadId: null }),
  });
  await page.route('**/prologue/*.webp', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>' }));
  await page.goto('/explore');
  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();

  const music = page.getByRole('button', { name: /background music/ });
  await expectNoLocatorOverlap(page.getByText('1 / 9', { exact: true }), music, 'page and music');
  for (let picture = 1; picture <= 9; picture += 1) await page.getByRole('img', { name: `Anify intro ${picture}`, exact: true }).click();

  // The message comes and goes, so it is measured in one step.
  const [left, right] = await page.getByTestId('adventure-status-overlay').locator('p').first().evaluate((element) => {
    const box = element.getBoundingClientRect();
    return [box.left, box.right];
  });
  expect(left).toBeGreaterThanOrEqual(0);
  expect(right).toBeLessThanOrEqual(320);
  await page.getByRole('textbox').fill('inspect_tracks');
  await page.getByRole('textbox').press('Enter');
  expect((await page.getByText('D20 Check', { exact: true }).boundingBox())!.height, 'one row').toBeLessThan(40);
});

test('a card of the contacts shows the whole name of a character on a screen 320 pixels wide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installGameApiMock(page, { world: { ...e2eWorld, characters: e2eWorld.characters.map((character) => ({ ...character, name: 'Lyra Oravia' })) } });
  await page.goto('/');
  await page.getByText('Contacts', { exact: true }).locator('..').click();
  const name = page.getByTestId('game-overlay-panel').getByText('Lyra Oravia', { exact: true }).first();
  await expect(name).toBeVisible();
  expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});
