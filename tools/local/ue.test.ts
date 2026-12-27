import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium, expect, webkit, type Page } from '@playwright/test';
import { convertV4MiniflareOptions, Miniflare } from '../../apps/engine/tests/helpers/local-engine.ts';
import { ueWorker } from './workers/ue.ts';

const root = join(import.meta.dirname, '../..');
const ISOLATED = { 'Content-Type': 'text/html', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
const listen = (server: Server) => new Promise<number>((resolve) => { server.listen(0, 'localhost', () => resolve((server.address() as AddressInfo).port)); });

/** The scene Worker next to a page that is isolated like Web, on two ports of localhost. */
async function start(folder: string) {
  const web = createServer((_, response) => void response.writeHead(200, ISOLATED).end('<!doctype html>'));
  const free = createServer();
  const [webPort, port] = [await listen(web), await listen(free)];
  await new Promise((resolve) => { free.close(resolve); });
  const origins = { web: `http://localhost:${webPort}`, ue: `http://localhost:${port}`, studio: '', api: '', games: '' };
  const engine = { name: 'engine', modules: true, compatibilityDate: '2026-07-16', script: `export default {
    fetch: (request) => Response.json({}, { status: request.headers.get('Authorization') === 'Bearer a.b.c' ? 200 : 401 }) }` };
  const scene = await ueWorker({ root, origins, secrets: { media: '', games: '', session: 'test' } }, folder);
  const runtime = new Miniflare(convertV4MiniflareOptions({ cf: false, host: '127.0.0.1', port, workers: [scene, engine] }));
  await runtime.ready;
  return { origins, async close() { await runtime.dispose(); web.close(); web.closeAllConnections(); } };
}

const signIn = (page: Page, scene: string, token: string) => page.evaluate(async ([url, bearer]) => (
  await fetch(`${url}/session`, { method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${bearer}` } })
).status, [scene, token]);

/** Mounts the scene as UeScene of Web does and keeps what reaches the page. */
const mount = (page: Page, scene: string) => page.evaluate((url) => {
  const seen: unknown[] = [];
  Object.assign(window, { seen });
  window.addEventListener('message', ({ data, origin, ports: [port] }) => {
    seen.push({ ...data, origin });
    if (!port) return;
    port.onmessage = (event) => seen.push(event.data);
    port.postMessage({ type: 'anify.scene.start', v: 1, points: [], anchorId: null });
  });
  const frame = document.createElement('iframe');
  frame.allow = 'cross-origin-isolated; autoplay; gamepad';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock');
  frame.src = `${url}/?sw=0`;
  document.body.append(frame);
}, scene);
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Array<Record<string, unknown>> }).seen);

for (const engine of [chromium, webkit]) {
  const browse = async (run: (page: Page) => Promise<void>) => {
    const browser = await engine.launch(engine === chromium ? { args: ['--mute-audio'] } : {});
    try { await run(await browser.newPage()); } finally { await browser.close(); }
  };

  test(`${engine.name()}: two ports of localhost are two isolated origins, and only a signed-in page gets the scene`, async () => {
    const { origins, close } = await start('');
    try {
      await browse(async (page) => {
        await page.goto(origins.web);
        assert.equal(await signIn(page, origins.ue, 'x.y.z'), 401);
        assert.equal((await page.request.get(origins.ue)).status(), 401);
        assert.equal(await signIn(page, origins.ue, 'a.b.c'), 204);
        await mount(page, origins.ue);
        await expect.poll(() => seen(page)).toEqual([{ type: 'anify.scene.ready', v: 1, origin: origins.ue }, { type: 'anify.scene.playable', v: 1 }]);
        await expect(page.frameLocator('iframe').getByText('替代画面，不是真的公寓')).toBeVisible();
        assert.deepEqual(await page.evaluate(() => [crossOriginIsolated, document.querySelector('iframe')!.contentDocument]), [true, null]);
        assert.deepEqual(await page.frames()[1]!.evaluate(() => [crossOriginIsolated, new SharedArrayBuffer(8).byteLength]), [true, 8]);
      });
    } finally { await close(); }
  });

  test(`${engine.name()}: a built package is served instead, and Web hears how many frames its engine drew`, async () => {
    const folder = mkdtempSync(join(tmpdir(), 'anify-scene-'));
    // This engine draws in every third frame of the page and asks for the texture twice.
    writeFileSync(join(folder, 'index.html'), `<html><head></head><body><canvas id="canvas"></canvas><script>
      const context = Object.create(GPUCanvasContext.prototype, { canvas: { value: document.getElementById('canvas') } });
      let count = 0;
      (function tick() {
        if (!window.stopped && count++ % 3 === 0) { window.texture = {}; context.getCurrentTexture(); context.getCurrentTexture(); }
        requestAnimationFrame(tick);
      })();
      setInterval(() => { window.pageFps = count; count = 0; }, 1000);
    </script></body></html>`);
    const { origins, close } = await start(folder);
    try {
      await browse(async (page) => {
        // The browsers of the tests have no GPU.
        await page.addInitScript(() => {
          class GPUCanvasContext { getCurrentTexture() { return (window as unknown as { texture: object }).texture; } }
          Object.defineProperty(window, 'GPUCanvasContext', { value: GPUCanvasContext, configurable: true });
        });
        await page.goto(origins.web);
        await signIn(page, origins.ue, 'a.b.c');
        await mount(page, origins.ue);
        await expect.poll(async () => (await seen(page)).length).toBeGreaterThan(2);
        const message = (await seen(page)).at(-1)!;
        assert.deepEqual(message, { type: 'anify.scene.frames', fps: message.fps, longestMs: message.longestMs, origin: origins.ue });
        const pageFps = await page.frames()[1]!.evaluate(() => (window as unknown as { pageFps: number }).pageFps);
        expect(message.fps).toBeGreaterThan(0);
        expect(message.fps).toBeLessThan(pageFps / 2);
        await page.frames()[1]!.evaluate(() => { Object.assign(window, { stopped: true }); });
        await expect.poll(async () => (await seen(page)).at(-1)!.fps).toBe(0);
        expect((await seen(page)).at(-1)!.longestMs).toBeGreaterThan(900);
      });
    } finally {
      await close();
      rmSync(folder, { recursive: true });
    }
  });
}
