import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import type { measurePortrait } from '../src/create/portrait';

const figure = (name: string) => readFileSync(new URL(`../../../tools/local/${name}.webp`, import.meta.url)).toString('base64');

test('a portrait tells where its figure is and why it can not stay', async ({ page }) => {
  // A page of nothing, because each of the real ones plays music.
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/blank');
  const measured = await page.evaluate(async ([good, opaque]) => {
    const path = '/src/create/portrait.ts';
    const { measurePortrait: measure } = await import(path) as { measurePortrait: typeof measurePortrait };
    const webp = (base64: string, more = 0) => new Blob([Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0)), new Uint8Array(more)], { type: 'image/webp' });
    const drawn = async (height: number, ...box: [number, number, number, number]) => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: 100, height });
      canvas.getContext('2d')!.fillRect(...box);
      return (await measure(await new Promise<Blob>((resolve) => { canvas.toBlob((blob) => resolve(blob!)); }))).problem;
    };
    return {
      good: await measure(webp(good!)),
      opaque: (await measure(webp(opaque!))).problem,
      heavy: (await measure(webp(good!, 1024 * 1024))).problem,
      high: await drawn(1537, 10, 10, 50, 1000),
      small: await drawn(150, 10, 10, 50, 74),
      half: await drawn(150, 10, 10, 50, 75),
      empty: await drawn(150, 0, 0, 0, 0),
      left: await drawn(150, 0, 10, 50, 100),
      right: await drawn(150, 50, 10, 50, 100),
    };
  }, [figure('figure'), figure('figure-opaque')]);
  expect(measured).toEqual({
    good: { problem: null, figure: { x: expect.closeTo(300 / 1024, 2), y: expect.closeTo(180 / 1536, 2), width: expect.closeTo(424 / 1024, 2), height: expect.closeTo(1200 / 1536, 2) } },
    opaque: 'opaque', heavy: 'large', high: 'large', small: 'small', half: null, empty: 'small', left: 'cropped', right: 'cropped',
  });
});
