import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { fakeModel } from '../../../tools/local/models';
import type { drawPortrait, measurePortrait } from '../src/create/portrait';

const file = (name: string) => readFileSync(new URL(`../../../tools/local/${name}.webp`, import.meta.url));
const figure = { x: expect.closeTo(300 / 1024, 2), y: expect.closeTo(180 / 1536, 2), width: expect.closeTo(424 / 1024, 2), height: expect.closeTo(1200 / 1536, 2) };
/** In the middle of the upper quarter of the figure. */
const face = { x: expect.closeTo(418 / 1024, 2), y: expect.closeTo(236 / 1536, 2), width: expect.closeTo(187.5 / 1024, 2), height: expect.closeTo(187.5 / 1536, 2) };

/** A page of nothing, because each of the real ones plays music. */
async function openBlank(page: Page): Promise<void> {
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/blank');
}

test('a portrait tells where its figure is and why it can not stay', async ({ page }) => {
  await openBlank(page);
  const measured = await page.evaluate(async ([good, opaque]) => {
    const path = '/src/create/portrait.ts';
    const { measurePortrait: measure } = await import(path) as { measurePortrait: typeof measurePortrait };
    const webp = (base64: string, more = 0) => new Blob([Uint8Array.from(atob(base64), (byte) => byte.charCodeAt(0)), new Uint8Array(more)], { type: 'image/webp' });
    const drawn = async (height: number, box: [number, number, number, number], width = 100) => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width, height });
      canvas.getContext('2d')!.fillRect(...box);
      const result = await measure(await new Promise<Blob>((resolve) => { canvas.toBlob((blob) => resolve(blob!)); }));
      return 'failed' in result ? result.failed : result.flaw;
    };
    return {
      good: await measure(webp(good!)),
      opaque: await measure(webp(opaque!)),
      heavy: await measure(webp(good!, 1_000_000)),
      high: await drawn(1537, [10, 10, 50, 1000]),
      wide: await drawn(150, [10, 10, 50, 100], 1537),
      small: await drawn(150, [10, 10, 50, 74]),
      half: await drawn(150, [10, 10, 50, 75]),
      empty: await drawn(150, [0, 0, 0, 0]),
      left: await drawn(150, [0, 10, 50, 100]),
      right: await drawn(150, [50, 10, 50, 100]),
    };
  }, [file('figure').toString('base64'), file('figure-opaque').toString('base64')]);
  expect(measured).toEqual({
    good: { figure, face, flaw: null },
    opaque: { failed: 'opaque' }, heavy: { failed: 'large' }, high: 'large', wide: 'large', small: 'small', half: null, empty: 'empty', left: 'cropped', right: 'cropped',
  });
});

test('one drawing sends one request with the rules of a portrait, and ends with a picture or a reason', async ({ page }) => {
  const prompts: string[] = [];
  await page.route('https://own.test/**', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') prompts.push(request.postDataJSON().prompt);
    // A webp by its first bytes only.
    if (request.postDataJSON()?.model === 'broken') return route.fulfill({ json: { data: [{ b64_json: 'UklGRgAA' }] }, headers: { 'access-control-allow-origin': '*' } });
    const answer = await fakeModel(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }));
    await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) });
  });
  await openBlank(page);
  const models = ['fixed-figure', 'fail-402', 'fail-refused', 'fail-opaque', 'broken'];
  const drawn = await page.evaluate(async (names) => {
    const path = '/src/create/portrait.ts';
    const { drawPortrait: draw } = await import(path) as { drawPortrait: typeof drawPortrait };
    const results = [];
    for (const model of names) {
      const result = await draw({ connection: { using: 'custom', baseUrl: 'https://own.test/v1', key: 'synthetic', model }, description: ' A sailor with a red scarf. ' });
      results.push('picture' in result ? { ...result, picture: result.picture.size } : result);
    }
    return results;
  }, models);
  expect(drawn).toEqual([{ picture: file('figure').length, figure, face, flaw: null }, { failed: 'credit' }, { failed: 'refused' }, { failed: 'opaque' }, { failed: 'service' }]);
  expect(prompts).toHaveLength(models.length);
  expect(prompts[0]).toMatch(/^A sailor with a red scarf\.\n\nDraw exactly one person.*adult.*full body.*fully transparent/u);
});

test('a portrait is shown without the empty space around, and its head in a square', async ({ page }) => {
  await page.route('**/portrait-for-tests.webp', (route) => route.fulfill({ contentType: 'image/webp', body: file('figure') }));
  await page.route('**/src/main.tsx*', (route) => route.fulfill({ contentType: 'text/javascript', body: "import '/e2e/fixtures/portrait-host.tsx';" }));
  await page.goto('/');
  const frame = (alt: string) => page.getByAltText(alt, { exact: true }).locator('..');
  await expect.poll(() => page.getByAltText('whole').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1024);
  const size = async (alt: string) => { const box = (await frame(alt).boundingBox())!; return [Math.round(box.width), Math.round(box.height)]; };
  expect(await size('figure')).toEqual([Math.round(384 * 424 / 1200), 384]);
  expect(await size('whole')).toEqual([256, 384]);
  expect(await size('head by face')).toEqual([96, 96]);
  expect(await size('head by figure')).toEqual([96, 96]);
  // The figure fills its frame from edge to edge.
  const [image, box] = [(await page.getByAltText('figure', { exact: true }).boundingBox())!, (await frame('figure').boundingBox())!];
  expect(box.y - image.y).toBeCloseTo(image.height * 180 / 1536, 0);
  expect(box.x - image.x).toBeCloseTo(image.width * 300 / 1024, 0);
  const shots = process.env.ANIFY_CONNECTION_SCREENSHOTS;
  if (shots) await page.screenshot({ path: `${shots}/portrait.png` });
});
