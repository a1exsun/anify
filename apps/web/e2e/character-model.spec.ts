import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

import { redPerson } from './fixtures/glb';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { e2eWorld, speakersOf } from './fixtures/world';

const MODEL = '/r2/person.glb';
const home = { initialSave: createBaseSave({ currentAreaId: 'town' }), characters: speakersOf(e2eWorld).map((character) => ({ ...character, model: MODEL })) };
const figure = (page: Page) => page.locator('.character-wrapper').getByRole('img', { name: 'Character portrait', exact: true });

/** Where the red person is on the screen, in pixels of the page. */
async function red(page: Page) {
  const { data, info } = await sharp(await page.screenshot({ scale: 'css' })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [xs, ys]: number[][] = [[], []];
  for (let index = 0; index < data.length; index += 3) {
    if (data[index] < 240 || data[index + 1] > 10 || data[index + 2] > 10) continue;
    xs.push(index / 3 % info.width);
    ys.push(Math.floor(index / 3 / info.width));
  }
  const ends = (all: number[]) => all.reduce(([low, high], at) => [Math.min(low, at), Math.max(high, at)], [Infinity, -Infinity]);
  const [[left, right], [top, bottom]] = [ends(xs), ends(ys)];
  return { top, bottom, width: right - left };
}

for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
  test(`a character with a model stands in 3D where the picture was, and turns, on ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installGameApiMock(page, home);
    await page.route(`**${MODEL}`, (route) => route.fulfill({ contentType: 'model/gltf-binary', body: redPerson() }));
    await page.goto('/');
    const canvas = page.locator('.character-wrapper canvas');
    await expect(canvas).toBeVisible();
    // The picture has faded away, so that the name is there once.
    await expect(figure(page)).toHaveCount(1);
    await expect(canvas).toHaveAccessibleName('Character portrait');
    await expect(canvas).toHaveCSS('opacity', '1');

    // The Dock lies over the feet, as it does over those of a picture.
    await page.addStyleTag({ content: '[data-testid="bottom-nav-root"] { display: none }' });
    const place = (await page.locator('.character-wrapper').boundingBox())!;
    const front = await red(page);
    // At its highest moment the person is 2 % higher than in the first one, which is the picture here.
    expect(Math.abs(front.top - place.y), 'head').toBeLessThan(place.height * 0.04);
    expect(Math.abs(front.bottom - place.y - place.height), 'feet').toBeLessThan(place.height * 0.02);
    expect(front.width / (front.bottom - front.top)).toBeCloseTo(0.5 / 1.8, 1);

    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 2 + 157, height / 2, { steps: 4 });
    await page.mouse.up();
    // A quarter of a turn shows the narrow side.
    await expect.poll(async () => (await red(page)).width / front.width).toBeLessThan(0.55);
  });
}

test('the picture stays when the model cannot be loaded, and the log says so once', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.text().startsWith('[CharacterModel]')) errors.push(message.text()); });
  await installGameApiMock(page, home);
  await page.route(`**${MODEL}`, (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await expect.poll(() => errors.length).toBe(1);
  await expect(page.locator('.character-wrapper img')).toBeVisible();
  await expect(figure(page)).toHaveCount(1);
  await expect(page.locator('.character-wrapper canvas')).toBeHidden();
  expect(errors).toHaveLength(1);
});

test('a character without a model is a picture, and the page does not load the code for 3D', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => scripts.push(request.url()));
  await installGameApiMock(page, { initialSave: home.initialSave });
  await page.goto('/');
  await expect(figure(page)).toBeVisible();
  await expect(page.locator('.character-wrapper canvas')).toHaveCount(0);
  expect(scripts.filter((url) => url.includes('character-scene'))).toEqual([]);
});
