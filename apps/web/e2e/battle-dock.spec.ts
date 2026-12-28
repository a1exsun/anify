import { expect, test } from '@playwright/test';

import { clickEnemy } from './fixtures/battle';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { expectLocatorInViewport, expectNoLocatorOverlap } from './mobile-layout-assertions';

test('the battle dock is visible while the portraits load and after they arrive', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  const { promise: released, resolve: releasePortraits } = Promise.withResolvers<void>();
  let heldPortraits = 0;
  await page.route('**/assets/characters/**', async (route) => {
    heldPortraits += 1;
    await released;
    await route.continue();
  });

  await page.goto('/battle');
  const dock = page.getByTestId('battle-top-nav-root');
  await expect(dock).toBeAttached();
  await expect.poll(() => heldPortraits).toBeGreaterThan(0);
  await expect(page.locator('canvas')).toBeAttached();
  // The scene needs a moment to ask for its portraits. Without a boundary it then hides the page, dock included.
  await page.waitForTimeout(1_000);
  await expect(dock).toBeVisible();

  releasePortraits();
  await expect(dock).toHaveCSS('opacity', '1');
  await expect(dock).toBeInViewport({ ratio: 1 });
});

for (const [list, name] of [['turn order', 'Turn order'], ['battle log', 'Battle log']] as const) {
  test(`the ${list} covers the name and bars of the enemy behind it`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const initialSave = createBattleSave();
    initialSave.battleState!.log = Array.from({ length: 12 }, (_, round) => `Round ${round + 1}: Training Wolf attacks you for 3 damage! (${40 - round}/40 HP)`);
    await installGameApiMock(page, { initialSave });
    await page.goto('/battle');
    const status = page.getByTestId('battle-enemy-status');
    // Looking at the enemy lifts its name up to the dock.
    await clickEnemy(page);
    await page.getByTestId('battle-top-nav-root').getByRole('button', { name }).click();
    const panel = page.getByTestId('battle-dock-list');
    await expect(panel).toHaveCSS('opacity', '1');
    await page.waitForTimeout(1_000);
    await expectLocatorInViewport(panel, list);
    await expectNoLocatorOverlap(panel, page.getByTestId('battle-action-grid'), `${list} and actions`);

    const [over, under] = [(await panel.boundingBox())!, (await status.boundingBox())!];
    const x = Math.max(over.x, under.x);
    const y = Math.max(over.y, under.y);
    const clip = { x, y, width: Math.min(over.x + over.width, under.x + under.width) - x, height: Math.min(over.y + over.height, under.y + under.height) - y };
    expect(Math.min(clip.width, clip.height), 'the list opens over the enemy').toBeGreaterThan(20);
    // Only the enemy's name and bars differ between the two pictures, so any difference shines through the list.
    await page.locator('canvas').evaluate((element) => { element.style.visibility = 'hidden'; });
    const withEnemy = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
    await status.evaluate((element) => { element.style.visibility = 'hidden'; });
    const alone = (await page.screenshot({ clip, animations: 'disabled' })).toString('base64');
    const strongest = await page.evaluate(async (pictures) => {
      const [first, second] = await Promise.all(pictures.map(async (picture) => {
        const image = new Image();
        image.src = `data:image/png;base64,${picture}`;
        await image.decode();
        const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      }));
      return first.reduce((most, value, index) => Math.max(most, Math.abs(value - second[index])), 0);
    }, [withEnemy, alone]);
    expect(strongest, 'out of 255').toBeLessThan(40);
  });
}

test('the Dock stays in one place between the apartment, the adventure and a battle', async ({ page }) => {
  const places = new Map<string, unknown[]>();
  for (const path of ['/explore', '/adventure', '/battle']) {
    // The forest has no shop, so the Dock has five icons everywhere.
    await installGameApiMock(page, { initialSave: path === '/battle' ? createBattleSave() : createBaseSave({ currentAreaId: 'forest' }) });
    await page.goto(path);
    const nav = page.getByTestId(/top-nav-root$/);
    await expect(nav).toHaveCSS('opacity', '1');
    for (const [width, height] of [[390, 844], [320, 568], [844, 390], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      // It slides in first.
      await expect(nav).toHaveCSS('transform', 'none');
      const size = `${width}x${height}`;
      places.set(size, [...places.get(size) ?? [], await nav.locator(':scope > div').boundingBox()]);
    }
  }
  for (const [size, [apartment, ...others]] of places) expect(others, size).toEqual([apartment, apartment]);
});
