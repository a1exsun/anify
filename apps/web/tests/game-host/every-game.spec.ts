import { extname } from 'node:path';
import { expect, test } from '@playwright/test';

import { buildGames } from '../../games/build.ts';

const ORIGIN = 'https://games.test';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const HOST = `<!doctype html><style>body { margin: 0 } iframe { display: block; border: 0; width: 100vw; height: 100vh }</style><script>
  onmessage = ({ ports: [port] }) => {
    port.postMessage({ type: 'anify.game.start', v: 1, language: location.hash.slice(1) });
    document.title = 'started';
  };
</script>`;

test.use({ viewport: { width: 390, height: 844 } });

test('every game of the repository starts on an upright phone and is not wider than it', async ({ page }) => {
  const files = await buildGames();
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    const file = origin === ORIGIN && files.get(pathname);
    return file
      // The site of the games allows no more than this, see apps/studio/worker/isolated.ts.
      ? route.fulfill({ body: Buffer.from(file), contentType: TYPES[extname(pathname)], headers: { 'content-security-policy': `default-src 'none'; script-src ${ORIGIN}; style-src ${ORIGIN}; img-src ${ORIGIN}` } })
      : route.fulfill({ body: HOST, contentType: 'text/html' });
  });
  const { games } = JSON.parse(Buffer.from(files.get('/games.json')!).toString()) as { games: { entry: string }[] };
  for (const { entry } of games) for (const language of ['zh', 'en']) {
    const name = `${entry.split('/')[1]} ${language}`;
    await page.goto('about:blank');
    await page.goto(`https://web.test/#${language}`);
    await page.evaluate((src) => { document.body.append(Object.assign(document.createElement('iframe'), { src, sandbox: 'allow-scripts' })); }, ORIGIN + entry);
    await expect(page, name).toHaveTitle('started');
    const width = await page.frames()[1]!.evaluate(() => new Promise<number>((resolve) => {
      // The game has drawn what it shows first.
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.documentElement.scrollWidth)));
    }));
    expect.soft(width, name).toBeLessThanOrEqual(390);
  }
});
