// node test/browser.ts [screenshot folder outside the repository]
// Plays the simulated demo offline in Chrome and WebKit with touch, mouse and keys. No UE is involved.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, webkit} from '@playwright/test';
import type {Browser, BrowserContextOptions, Page} from '@playwright/test';
import {buildConsumer, E2E} from './consumer.ts';
import listed from './consumer/e2e-models.ts';

const shots = process.argv[2];
const PORT = Number(process.env.ANIFY_OVERLAY_PORT ?? 4378), HOST = `http://127.0.0.1:${PORT}`, GAME = `http://127.0.0.1:${PORT + 1}`;
const consumer = await buildConsumer(E2E);
const server = spawn(process.execPath, [fileURLToPath(new URL('../demo/serve.ts', import.meta.url)), String(PORT)], {stdio: ['ignore', 'pipe', 'inherit']});
await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', reject); });
const proxy = {server: 'http://127.0.0.1:9', bypass: '127.0.0.1'}; // anything else goes to a closed port
const [chrome, safari] = await Promise.all([chromium.launch({channel: 'chrome', proxy}), webkit.launch({proxy})]);

type Insets = Record<'top' | 'right' | 'bottom' | 'left', number>;
type Box = Record<'x' | 'y' | 'width' | 'height', number>;
type Point = [x: number, y: number];

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(name: string, probe: () => Promise<boolean>) {
  for (const end = Date.now() + 5000; Date.now() < end; await wait(50)) if (await probe()) return;
  assert.fail('timed out: ' + name);
}
const inside = (box: Box, width: number, height: number, {top, right, bottom, left}: Insets) => box.x >= left && box.y >= top &&
  box.x + box.width <= width - right && box.y + box.height <= height - bottom;

async function open(browser: Browser, name: string, options: BrowserContextOptions, insets?: Insets) {
  const context = await browser.newContext({serviceWorkers: 'block', ...options});
  const problems: string[] = [];
  await context.route(url => ![HOST, GAME].includes(url.origin), route => {
    problems.push('outside request ' + route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push('page error ' + error));
  const chromeOnly = browser === chrome;
  page.on('console', line => {
    // WebKit says this of its own range input and of Playwright's screenshots, on any page. Chrome checks our styles.
    if (!chromeOnly && line.text().startsWith('Refused to apply a stylesheet because its hash')) return;
    if (/Content.Security.Policy|Refused to/i.test(line.text())) problems.push(line.text());
  });
  const cdp = chromeOnly && await context.newCDPSession(page);
  const setInsets = async (value: Insets): Promise<void> => void await (cdp ? cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: value})
    // WebKit cannot fake env(). Feeding the probe tests the layout maths, not env() itself.
    : page.locator('.safe').evaluate((node, v) => { node.style.padding = `${v.top}px ${v.right}px ${v.bottom}px ${v.left}px`; }, value));
  if (chromeOnly && insets) await setInsets(insets);
  await page.goto(HOST);
  const at = (selector: string) => page.locator(selector);
  await at('.panel[data-phase=live]').waitFor();
  if (!chromeOnly && insets) await setInsets(insets);
  const game = page.frameLocator('#game');
  const row = (id: string) => at(`.row:has([id="${id}"])`);
  return {context, page, at, game, row, setInsets, problems, name,
    reads: (id: string, text: string) => until(`${id} reads ${text}`, async () => await row(id).locator('output').textContent() === text &&
      await row(id).locator('.note').textContent() === ''),
    seen: () => game.locator('body').evaluate(body => ({...body.dataset})),
    shot: async (suffix: string) => shots && page.screenshot({path: join(shots, `${name}-${suffix}.png`)}),
    async drag(points: [Point, ...Point[]]) { // a real touch in Chrome; Playwright offers WebKit a tap only, so a drag there is a mouse
      const [[x, y], ...rest] = points;
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
        for (const [x, y] of rest) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y}]});
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (const [x, y] of rest) await page.mouse.move(x, y);
        await page.mouse.up();
      }
      await wait(100);
    }};
}

async function phone(browser: Browser, name: string, width: number, height: number, insets: Insets) {
  const view = await open(browser, name, {viewport: {width, height}, deviceScaleFactor: 2, hasTouch: true, isMobile: true}, insets);
  const {page, at, game, row, reads, seen, shot, drag} = view;
  const panel = at('.panel'), grip = at('.grip');
  const bounds = async () => (await panel.boundingBox())!;
  const fits = async () => assert.ok(inside(await bounds(), width, height, insets), JSON.stringify(await bounds()));
  const group = (label: string) => page.getByRole('button', {name: label, exact: true}).tap();

  // Marked as simulated, inside the safe area; a touch beside the pill belongs to the game.
  assert.deepEqual([await at('.sim').textContent(), await at('.unit').textContent()], ['模拟数据', '模拟 FPS']);
  await until('safe area', async () => inside(await bounds(), width, height, insets));
  await shot('collapsed');
  const pill = await bounds();
  await page.touchscreen.tap(pill.x - 12, pill.y + 10);
  await page.touchscreen.tap(width / 2, height * .6);
  await until('two taps', async () => (await seen()).gestures === '2');

  // Dragged past every corner it stays in the safe area, stays folded and stays out of the game.
  for (const [x, y] of [[0, height - 1], [width - 1, height - 1], [0, 0], [width - 1, 0]] as Point[]) {
    const box = (await grip.boundingBox())!;
    await drag([[box.x + 20, box.y + 20], [width / 2, height / 2], [x, y]]);
    await fits();
    assert.equal(await grip.getAttribute('aria-expanded'), 'false');
  }
  assert.equal((await seen()).gestures, '2');

  await grip.tap();
  await fits();
  assert.equal(await at('.sim').textContent(), '模拟数据 · 非 UE 实测');
  const box = await bounds();
  assert.ok(box.height < height * .6);
  await page.touchscreen.tap(width / 2, box.y + box.height + 30);
  await until('tap below the open panel', async () => (await seen()).gestures === '3');

  // A multiplier is confirmed, then survives movement that changes the base light, then resets.
  const slider = at('[id="light.keyScale"]');
  // Target the range after the preceding touch, then confirm each step on the game side.
  for (let i = 1; i <= 10; i++) {
    await slider.press('ArrowRight');
    await reads('light.keyScale', (1 + i / 20).toFixed(2) + '×');
  }
  const base = (turn: number) => .8 + .3 * turn;
  const lit = async (scale: number) => {
    const {turn, keyLight} = await seen();
    assert.ok(Math.abs(Number(keyLight) - base(Number(turn)) * scale) < 1e-9, `${keyLight} at ${turn}`);
    return Number(turn);
  };
  const y = box.y + box.height + 40, turns = [await lit(1.5)];
  for (const to of [.9, .3, .6]) {
    await drag([[width / 2, y], [width * .6, y], [width * to, y]]);
    turns.push(await lit(1.5));
  }
  assert.equal(new Set(turns).size, turns.length); // it really moved each time
  await reads('light.keyScale', '1.50×');
  await shot('light');
  await row('light.keyScale').locator('.undo').tap();
  await reads('light.keyScale', '1.00×');
  await lit(1);

  await group('Shader');
  await shot('shader');
  await group('模型');
  assert.ok(await at('[id="model.character"]').isDisabled());
  assert.equal(await row('model.character').locator('.note').textContent(), '当前 UE 构建未接入');
  await shot('model');
  await group('运行');
  await at('[id="run.quality"]').selectOption('2');
  await reads('run.screenPercent', '100%'); // the game couples the two
  await at('[id="run.maxFps"]').selectOption('30');
  await until('30 fps', async () => Math.abs(parseFloat((await at('.fps').textContent())!) - 30) < 2);
  await shot('run');
  await page.getByRole('button', {name: '全部复位'}).tap();
  await reads('run.screenPercent', '75%');

  // Loss shows no number and no live control; recovery gives the focus back.
  const focused = () => at('.panel').evaluate(node => {
    const active = (node.getRootNode() as ShadowRoot).activeElement;
    return active?.id || active?.className;
  });
  await at('[id="run.screenPercent"]').focus();
  await game.locator('#stall').evaluate((button: HTMLButtonElement) => button.click());
  await at('.panel[data-phase=lost]').waitFor();
  assert.equal(await at('.fps').textContent(), '—');
  assert.equal(await at('.rows :is(input, select):enabled').count(), 0);
  assert.equal(await focused(), 'grip');
  await shot('lost');
  await game.locator('#stall').evaluate((button: HTMLButtonElement) => button.click());
  await at('.panel[data-phase=live]').waitFor();
  assert.equal(await focused(), 'run.screenPercent');

  const side = {top: 0, bottom: 21, left: 59, right: 59};
  await page.setViewportSize({width: height, height: width});
  await view.setInsets(side);
  await until('landscape fits', async () => inside(await bounds(), height, width, side));
  await shot('landscape');
  // Turning the phone over and back resizes the open panel. Any ResizeObserver loop is a page error, which fails the run.
  for (const next of [{...side, left: 0}, {top: 40, bottom: 40, left: 90, right: 90}, side]) {
    await view.setInsets(next);
    await until('new safe area fits', async () => inside(await bounds(), height, width, next));
  }
  return view;
}

async function desktop(browser: Browser, name: string) {
  const view = await open(browser, name, {viewport: {width: 1280, height: 800}});
  const {page, at, reads, seen, shot} = view;
  const keys = async (count: string) => until(count + ' keys', async () => (await seen()).keys === count);
  await page.mouse.click(300, 400);
  await page.keyboard.press('w');
  await keys('1');
  await at('.grip').focus();
  await page.keyboard.press('Enter');
  const {x} = (await at('.panel').boundingBox())!;
  await page.keyboard.press('ArrowLeft');
  assert.equal((await at('.panel').boundingBox())!.x, x - 16);
  await at('[id="light.bloom"]').focus();
  await page.keyboard.press('ArrowRight');
  await reads('light.bloom', '0.65');
  const plot = (await at('.plot').boundingBox())!;
  await page.mouse.move(plot.x + plot.width / 2, plot.y + 20);
  assert.match((await at('.caption').textContent())!, /帧前 · [\d.]+ ms/);
  await page.mouse.move(300, 400);
  await shot('open');
  assert.equal((await seen()).keys, '1');
  await page.keyboard.press('Escape');
  assert.equal(await at('.grip').getAttribute('aria-expanded'), 'false');
  await page.keyboard.press('w');
  await keys('2');
  return view;
}

/** The game page answers its listed host only, and the overlay ignores a ready message from the wrong window. */
async function strangers(browser: Browser, name: string) {
  const view = await open(browser, name, {viewport: {width: 800, height: 600}});
  const ask = async (page: Page, src: string) => page.evaluate(async src => {
    const frame = Object.assign(document.createElement('iframe'), {src});
    document.body.append(frame);
    await new Promise(resolve => { frame.onload = resolve; });
    return new Promise(resolve => {
      addEventListener('message', event => { if (event.source === frame.contentWindow) resolve(event.data.type); });
      frame.contentWindow!.postMessage({type: 'anify.e2e.hello', v: 1, session: 'a'.repeat(32)}, '*');
      setTimeout(() => resolve('no answer'), 800);
    });
  }, src);
  const game = GAME + '/demo/game.html';
  assert.equal(await ask(view.page, game), 'anify.e2e.ready');
  await view.page.evaluate(() => postMessage({type: 'anify.e2e.ready', v: 1, session: 'a'.repeat(32), source: 'ue', build: 'test', params: []}, '*'));
  await wait(300);
  assert.equal(await view.at('.unit').textContent(), '模拟 FPS');
  const other = await view.context.newPage();
  await other.goto(game); // framed by its own origin, which is not on its list
  assert.equal(await ask(other, game), 'no answer');
  return view;
}

/** The consumer page as a test build: its list comes in through the condition, and the listed model can be switched to and back. */
async function models(browser: Browser, name: string) {
  const view = await open(browser, name, {viewport: {width: 390, height: 844}});
  await view.page.route(HOST + '/consumer/**', route => route.fulfill({path: join(consumer.outDir, new URL(route.request().url()).pathname.slice('/consumer/'.length))}));
  await view.page.goto(HOST + '/consumer/index.html');
  assert.equal(await view.page.title(), 'enabled');
  await view.at('.panel[data-phase=live]').waitFor();
  await view.at('.grip').click();
  await view.page.getByRole('button', {name: '模型', exact: true}).click();
  const select = view.at('[id="model.character"]'), undo = view.row('model.character').locator('.undo');
  assert.deepEqual(await select.locator('option').allTextContents(), ['默认角色', ...Object.values(listed)]);
  const [model] = Object.keys(listed);
  await select.selectOption(model!);
  await until('model read back', async () => await select.inputValue() === model && await undo.isEnabled() &&
    await view.row('model.character').locator('.note').textContent() === '');
  await undo.click();
  await until('model reset', async () => await select.inputValue() === 'default' && await undo.isDisabled());
  return view;
}

const portrait: Insets = {top: 59, bottom: 34, left: 0, right: 0};
const runs: Record<string, (name: string) => ReturnType<typeof open>> = {
  'chrome-390x844': name => phone(chrome, name, 390, 844, portrait),
  'webkit-390x844': name => phone(safari, name, 390, 844, portrait),
  'webkit-320x568': name => phone(safari, name, 320, 568, {top: 20, bottom: 0, left: 0, right: 0}),
  'chrome-1280x800': name => desktop(chrome, name),
  'webkit-1280x800': name => desktop(safari, name),
  'chrome-strangers': name => strangers(chrome, name),
  'webkit-strangers': name => strangers(safari, name),
  'chrome-models': name => models(chrome, name),
  'webkit-models': name => models(safari, name),
};
try {
  // Each demo depends on live animation frames. Avoid competing tabs on small CI runners.
  for (const [name, run] of Object.entries(runs)) {
    try {
      const {problems} = await run(name);
      assert.deepEqual(problems, []);
      console.log('ok   ' + name);
    } catch (error) {
      console.error('FAIL ' + name, error);
      process.exitCode = 1;
    } finally {
      for (const browser of [chrome, safari]) {
        for (const context of browser.contexts()) await context.close();
      }
    }
  }
  console.log(`Chrome ${chrome.version()}, WebKit ${safari.version()}`);
} finally {
  await Promise.all([chrome.close(), safari.close()]);
  server.kill();
  consumer.remove();
}
