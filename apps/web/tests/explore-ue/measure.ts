// Runs a real UE package inside the production build and records first frame, exits and process memory. Not part of CI.
// node_modules/.bin/tsx tests/explore-ue/measure.ts --scene <origin> --out <dir> [--shim] [--rounds 10] [--size 852x393]
// --shim is for a package without a bridge: a loopback proxy adds a script to index.html on the way, and the files stay as they
// are. It reports only what that page really announces (ready, first frame, error). It cannot activate points or pause UE.
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { parseArgs } from 'node:util';

import { chromium, type Page } from '@playwright/test';

import { installGameApiMock } from '../../e2e/fixtures/gameApiMock.ts';
import { createBaseSave } from '../../e2e/fixtures/save.ts';

const { values: args } = parseArgs({ options: {
  scene: { type: 'string' }, out: { type: 'string' }, shim: { type: 'boolean', default: false }, web: { type: 'string', default: 'http://localhost:5178' },
  rounds: { type: 'string', default: '10' }, size: { type: 'string', default: '852x393' }, settle: { type: 'string', default: '30' },
} });
const scene = new URL(args.scene!);
const out = args.out!;
const [width, height] = args.size.split('x').map(Number);
const PROXY_PORT = 19378;
await mkdir(out, { recursive: true });

const SHIM = `(() => {
const channel = new MessageChannel();
const send = (message) => channel.port1.postMessage({ v: 1, ...message });
let frame = false, ready = false, sent = false;
const check = () => { if (frame && ready && document.getElementById('cover').hidden && !sent) { sent = true; send({ type: 'anify.scene.playable' }); } };
addEventListener('ue-first-canvas-frame', () => { frame = true; check(); });
addEventListener('ue-ready', () => { ready = true; check(); });
addEventListener('ue-error', (event) => { console.log('SHIM ue-error ' + JSON.stringify(event.detail)); send({ type: 'anify.scene.failed', code: 'crashed' }); });
new MutationObserver(check).observe(document.getElementById('cover'), { attributes: true });
channel.port1.start();
parent.postMessage({ type: 'anify.scene.ready', v: 1 }, ${JSON.stringify(args.web)}, [channel.port2]);
})();`;
const proxy = args.shim ? createServer((request, response) => {
  if (request.url === '/__shim.js') return void response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cross-Origin-Resource-Policy': 'cross-origin' }).end(SHIM);
  const page = request.url === '/' || request.url === '/index.html';
  const headers = { ...request.headers, host: scene.host, ...(page && { 'accept-encoding': 'identity' }) };
  const upstream = httpRequest(scene, { path: request.url, method: request.method, headers }, (reply) => {
    if (!page) return void reply.pipe(response.writeHead(reply.statusCode!, reply.headers));
    const chunks: Buffer[] = [];
    reply.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => {
      const { 'content-length': _, ...rest } = reply.headers;
      response.writeHead(reply.statusCode!, rest).end(Buffer.concat(chunks).toString().replace('<script src="wasm-strings.js"></script>', '<script src="/__shim.js"></script>$&'));
    });
  });
  upstream.on('error', () => response.destroy());
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
}).listen(PROXY_PORT, '127.0.0.1') : null;

const browser = await chromium.launch({
  executablePath: process.env.ANIFY_CHROMIUM_PATH, headless: false,
  args: ['--headless=new', '--enable-unsafe-webgpu', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'],
});
const context = await browser.newContext({ viewport: { width, height } });
const page = await context.newPage();
const log: string[] = [];
page.on('console', (message) => { if (/PAGE |UE_RUN|SHIM|explore-ue|error/i.test(message.text())) log.push(`${Date.now()} ${message.text().slice(0, 300)}`); });
const cdp = await browser.newBrowserCDPSession();
const systemInfo = () => cdp.send('SystemInfo.getProcessInfo') as Promise<{ processInfo: { id: number; type: string }[] }>;
const browserPid = (await systemInfo()).processInfo.find(({ type }) => type === 'browser')!.id;

const toMiB = (value: string) => Math.round(Number.parseFloat(value) * ({ K: 1 / 1024, M: 1, G: 1024, B: 1 / 1048576 } as Record<string, number>)[value.at(-1)!.replace(/[+-]/, '') || 'M']);
/** RSS counts shared pages in every process, so a sum is an upper bound. `footprint` is what macOS charges to one process. */
async function snapshot(label: string, round: number) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((match) => match !== null)
    .map(([, pid, ppid, rss, command]) => ({ pid: Number(pid), ppid: Number(ppid), rss: Number(rss), command }));
  const tree = new Set([browserPid]);
  for (let size = 0; size !== tree.size;) { size = tree.size; for (const { pid, ppid } of rows) if (tree.has(ppid)) tree.add(pid); }
  const mem = new Map(execFileSync('top', ['-l', '1', '-stats', 'pid,mem'], { encoding: 'utf8' }).split('\n')
    .map((line) => /^(\d+)\*?\s+(\d+[KMGB])/.exec(line)).filter((match) => match !== null).map(([, pid, value]) => [Number(pid), toMiB(value)]));
  const processes = rows.filter(({ pid }) => tree.has(pid)).map(({ pid, rss, command }) => ({
    pid, role: (/--utility-sub-type=(\S+)/.exec(command) ?? /--type=(\S+)/.exec(command))?.[1] ?? 'browser',
    rssMiB: Math.round(rss / 1024), footprintMiB: mem.get(pid) ?? null,
  }));
  const { targetInfos } = await cdp.send('Target.getTargets') as { targetInfos: { type: string; url: string }[] };
  const targets: Record<string, number> = {};
  for (const { type, url } of targetInfos) { const key = `${type} ${url.startsWith('http') ? new URL(url).origin : url.split(':')[0]}`; targets[key] = (targets[key] ?? 0) + 1; }
  const renderers = processes.filter(({ role }) => role === 'renderer').map(({ rssMiB }) => rssMiB);
  const row = {
    round, label, at: Date.now(), maxRendererRssMiB: Math.max(...renderers), treeRssMiB: processes.reduce((sum, item) => sum + item.rssMiB, 0),
    treeFootprintMiB: processes.reduce((sum, item) => sum + (item.footprintMiB ?? 0), 0),
    iframes: await page.locator('iframe').count(), sameDocument: await page.evaluate(() => (window as { measured?: boolean }).measured === true), targets, processes,
  };
  records.push(row);
  console.log(`${round} ${label} max-renderer ${row.maxRendererRssMiB} tree ${row.treeRssMiB} footprint ${row.treeFootprintMiB} iframes ${row.iframes} targets ${JSON.stringify(targets)}`);
}
const records: object[] = [];
const entries: object[] = [];
const wait = (seconds: number) => page.waitForTimeout(seconds * 1000);
const navigate = (target: Page, path: string) => target.evaluate((to) => { history.pushState(null, '', to); }, path);

async function signIn() {
  const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }) });
  await page.route('https://identitytoolkit.googleapis.com/**', (route) => route.fulfill({ json: route.request().url().includes(':lookup')
    ? { users: [{ localId: 'e2e-user', email: 'player@example.test', emailVerified: true, providerUserInfo: [] }] }
    : { localId: 'e2e-user', email: 'player@example.test', idToken: `${segment({ alg: 'none' })}.${segment({ sub: 'e2e-user', user_id: 'e2e-user', iat: now, exp: now + 3600 })}.synthetic`, refreshToken: 'synthetic', expiresIn: '3600' } }));
  await page.goto(`${args.web}/login`);
  await page.locator('input[name="email"]').fill('player@example.test');
  await page.locator('input[name="password"]').fill('synthetic');
  await page.locator('input[name="password"]').press('Enter');
  await page.waitForFunction(() => crossOriginIsolated && location.pathname === '/');
}

try {
  await signIn();
  await navigate(page, '/settings');
  await page.evaluate(() => { (window as { measured?: boolean }).measured = true; });
  await wait(5);
  for (let round = 1; round <= Number(args.rounds); round += 1) {
    await snapshot('before', round);
    const startedAt = Date.now();
    await navigate(page, '/explore');
    await page.locator('[data-testid="explore-ue"][data-state="playable"], [data-testid="explore-ue-failed"]').waitFor({ timeout: 90_000 });
    const playableMs = Date.now() - startedAt;
    const failed = await page.getByTestId('explore-ue-failed').getAttribute('data-code', { timeout: 100 }).catch(() => null);
    entries.push({ round, playableMs, failed, cache: round === 1 ? 'cold' : 'warm' });
    console.log(`${round} playable ${playableMs} ms${failed ? ` failed ${failed}` : ''}`);
    if (failed) break;
    await wait(3);
    if (round === 1) await page.screenshot({ path: `${out}/first-frame.png` });
    await page.keyboard.down('KeyW'); await wait(2); await page.keyboard.up('KeyW'); await wait(1);
    if (round === 1) await page.screenshot({ path: `${out}/after-walking.png` });
    await wait(4);
    await snapshot('running', round);
    await navigate(page, '/settings');
    await page.locator('iframe').waitFor({ state: 'detached' });
    await wait(1.5);
    await snapshot('exit+1.5s', round);
    if (Number(args.settle) >= 10) { await wait(8.5); await snapshot('exit+10s', round); }
    if (Number(args.settle) >= 30) { await wait(20); await snapshot('exit+30s', round); }
  }
} finally {
  await writeFile(`${out}/memory.json`, JSON.stringify({ browser: browser.version(), size: args.size, shim: args.shim, entries, records }, null, 1));
  await writeFile(`${out}/console.log`, log.join('\n'));
  await browser.close();
  proxy?.close();
}
