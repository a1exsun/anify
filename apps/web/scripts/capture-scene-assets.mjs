#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { getProgressiveUrls } from '../src/lib/sceneUrlHelper.ts';

const manifest = JSON.parse(await readFile(process.argv[2] ?? 'docs/testing/2026-09-18-scene-asset-headers.json', 'utf8'));
const output = resolve(process.argv[3] ?? '/tmp/anify-scene-visual');
const limit = Number(process.argv[4] ?? Infinity);
await mkdir(join(output, 'assets'), { recursive: true });
await mkdir(join(output, 'screens'), { recursive: true });
const renderVersion = createHash('sha256');
for (const path of ['scripts/capture-scene-assets.mjs', 'src/lib/gaussSplattingRenderer.ts', 'src/lib/homeSceneCamera.ts', 'src/lib/splatViewSettled.ts', 'src/lib/previewPointModifier.ts', 'src/lib/radialTransitionModifier.ts', 'package.json']) renderVersion.update(await readFile(path));
const rendererHash = renderVersion.digest('hex');
const tasks = [];
for (const [id, scene] of Object.entries(manifest.scenes)) {
  const urls = getProgressiveUrls(scene.splatUrl);
  const levels = urls.preview === urls.full ? [['single', urls.full]] : Object.entries(urls);
  for (const [level, path] of levels) {
    const url = new URL(path, manifest.origin).href;
    const asset = manifest.results.find(entry => entry.url === url);
    const key = createHash('sha256').update(`${url}:${asset?.etag ?? ''}`).digest('hex').slice(0, 24);
    const renderKey = createHash('sha256').update(JSON.stringify({ id, level, key, scene })).digest('hex');
    tasks.push({ id, level, url, key, scene, renderKey });
  }
}
process.env.TSR_ENABLE_ROUTE_GENERATION = 'false';
const server = await createServer({ server: { host: '127.0.0.1', port: 5176, strictPort: true }, logLevel: 'error' });
let browser;
let results = [];
try {
  const previous = JSON.parse(await readFile(join(output, 'report.json'), 'utf8'));
  if (previous.rendererHash === rendererHash) results = previous.results.filter(entry => entry.ok && tasks.some(task => task.renderKey === entry.renderKey));
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const assetErrors = [];
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60000);
  await page.route('**/p06-assets/*', async route => {
    const key = new URL(route.request().url()).pathname.split('/').pop().replace('.spz', '');
    const task = tasks.find(entry => entry.key === key);
    const path = join(output, 'assets', `${key}.spz`);
    try {
      try { await access(path); } catch {
        const response = await fetch(task.url, { signal: AbortSignal.timeout(60000) });
        if (!response.ok) throw Error(`HTTP ${response.status}: ${task.url}`);
        await writeFile(path, Buffer.from(await response.arrayBuffer()));
      }
      await route.fulfill({ status: 200, contentType: 'application/octet-stream', body: await readFile(path) });
    } catch (error) { assetErrors.push(String(error)); await route.abort('failed'); }
  });
  await page.route('**/p06-viewer', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>html,body,#scene{margin:0;width:100%;height:100%;background:#000;overflow:hidden}</style><div id="scene"></div><script type="module">
    import { gaussSplattingRenderer as renderer } from '/src/lib/gaussSplattingRenderer.ts';
    renderer.setParallaxEnabled(false);
    const frames = () => new Promise(resolve => { let n=0; const next=()=>++n===8?resolve():requestAnimationFrame(next);requestAnimationFrame(next); });
    const settled = () => new Promise((resolve,reject) => { const until=performance.now()+5000;const check=()=>{if(!renderer.isRendering)resolve();else if(performance.now()>until)reject(Error('Renderer did not become idle after sorting'));else requestAnimationFrame(check)};requestAnimationFrame(check); });
    window.auditLoad = async (url, camera) => { renderer.setSceneCamera(camera);await new Promise((resolve,reject)=>renderer.loadDirectScene(url,{container:document.querySelector('#scene'),onLoad:resolve,onError:reject}));await frames();await settled(); };
    window.auditPose = async camera => { renderer.setSceneCamera(camera);await frames();await settled(); };
    window.auditReady=true;
  </script>` }));
  await page.goto('http://127.0.0.1:5176/p06-viewer');
  await page.waitForFunction(() => window.auditReady === true);
  for (const task of tasks.filter(task => !results.some(entry => entry.renderKey === task.renderKey)).slice(0, limit)) {
    const started = Date.now();
    const errors = [];
    const onError = error => errors.push(String(error));
    page.on('pageerror', onError);
    try {
      await page.evaluate(async ({ key, scene }) => {
        await Promise.race([window.auditLoad(`/p06-assets/${key}.spz`, scene), new Promise((_, reject) => setTimeout(() => reject(Error('Scene load deadline exceeded')), 60000))]);
      }, task);
      const loadMs = Date.now() - started;
      const gpu = await page.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); });
      const shots = [];
      for (const angle of [0, 90, 180, 270]) {
        if (angle !== 0) await page.evaluate(async ({ scene, angle }) => window.auditPose({ ...scene, spawnRotation: (scene.spawnRotation ?? 0) + angle }), { scene: task.scene, angle });
        const name = `${task.id.replace(/[^a-z0-9_-]/gi, '_')}-${task.level}-${angle}.jpg`;
        const file = join(output, 'screens', name);
        await page.screenshot({ path: file, type: 'jpeg', quality: 65 });
        const stats = await sharp(file).stats();
        const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
        let darkPixels = 0;
        for (let i = 0; i < data.length; i += info.channels) if (data[i] < 8 && data[i + 1] < 8 && data[i + 2] < 8) darkPixels++;
        shots.push({ angle, file, darkFraction: darkPixels / (info.width * info.height), nearBlank: Math.max(...stats.channels.slice(0, 3).map(channel => channel.stdev)) < 4 });
      }
      results.push({ renderKey: task.renderKey, id: task.id, level: task.level, url: task.url, ok: errors.length === 0, errors, gpu, loadMs, elapsedMs: Date.now() - started, shots });
    } catch (error) { results.push({ renderKey: task.renderKey, id: task.id, level: task.level, url: task.url, ok: false, errors: [...errors, String(error)] }); }
    finally { page.off('pageerror', onError); }
    await writeFile(join(output, 'report.json'), JSON.stringify({ rendererHash, planned: tasks.length, completed: results.length, assetErrors, results }, null, 2));
    console.log(JSON.stringify(results.at(-1)));
    if (!results.at(-1).ok) break; // Fix the first rendering failure before spending resources on the rest.
  }
} finally {
  await browser?.close();
  await server.close();
}
if (results.some(entry => !entry.ok) || assetErrors.length) process.exitCode = 1;
