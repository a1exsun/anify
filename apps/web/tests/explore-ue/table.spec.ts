import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { expect, test as base, type Page } from '@playwright/test';

import { AdventureBackend } from '../../e2e/fixtures/adventureEntryMock.ts';
import { storeLanguage } from '../../e2e/fixtures/page.ts';
import { model } from '../../games/stage.ts';

// The real page and the real packages of the games. Only the scene is the stand-in.
const GAMES = new URL('../../games/', import.meta.url);
const ID = 'a'.repeat(32);
const SMALL = model({ place: [{ size: [1, 0.1, 1], color: '#204030' }], tile: [{ size: [0.1, 0.1, 0.1], color: '#ffffff' }] });
const folder = `/player/${ID}.00000000-0000-4000-8000-000000000000.1.1999999999.${'S'.repeat(43)}/${'c'.repeat(64)}/`;

// The same short match every time. Only the clock of the game runs faster, and not so fast that its messages count as a flood.
// It goes into the file of the game, because an init script does not reach a sandboxed frame in WebKit.
const FAST = `{ const wait = setTimeout;
  window.setTimeout = (run, delay) => wait(run, delay / 6);
  crypto.getRandomValues = (values) => values.fill(62); }\n`;

const test = base.extend<{ game: string; script: string | undefined; language: 'zh' | 'en'; warnings: string[] }>({
  viewport: { width: 390, height: 844 },
  game: ['riichi-3d', { option: true }],
  script: [undefined, { option: true }],
  language: ['zh', { option: true }],
  warnings: [async ({ context, page, game, script, language }, use, testInfo) => {
    const { sceneOrigin, sceneGameOrigin: gameOrigin } = testInfo.config.metadata as Record<string, string>;
    const backend = new AdventureBackend();
    backend.player('player-a').save.language = language;
    await backend.install(context);
    await context.route((url) => url.origin === sceneOrigin, (route) => route.continue());
    await context.route((url) => url.hostname === '127.0.0.1' && !/\.\w+$|^\/(api|r2|@)/.test(url.pathname), (route) => (
      route.request().isNavigationRequest() ? route.continue() : route.fallback()
    ));
    await context.route('**/api/game-points', (route) => route.fulfill({ json: { points: [{ pointId: `game:${ID}`, kind: 'game', title: '桌上的游戏' }] } }));
    await context.route('**/api/game-points/launch', (route) => route.fulfill({ json: { entryUrl: `${gameOrigin}${folder}index.html` } }));
    // The files and headers as the game origin of Studio sends them.
    await context.route(`${gameOrigin}${folder}*`, (route) => {
      const file = route.request().url().split('/').at(-1)!;
      return route.fulfill({
        headers: {
          'content-security-policy': `sandbox allow-scripts; default-src 'none'; script-src ${gameOrigin}${folder}; img-src ${gameOrigin}${folder}; connect-src 'none'`,
          'content-type': file === 'index.html' ? 'text/html' : 'text/javascript',
          'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'cross-origin',
        },
        body: file === 'game.js' ? script ?? FAST + readFileSync(new URL(`${game}/dist/package/${file}`, GAMES), 'utf8') : readFileSync(new URL(`${game}/dist/package/${file}`, GAMES)),
      });
    });
    await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
    await storeLanguage(page, language);
    const warnings: string[] = [];
    page.on('console', (message) => { if (/game-host/.test(message.text())) warnings.push(message.text()); });
    await use(warnings);
    backend.assertIsolated();
  }, { auto: true }],
});

test.beforeAll(() => {
  for (const game of ['riichi-3d', 'tic-tac-toe']) execFileSync(process.execPath, ['--run', 'build'], { cwd: new URL(game, GAMES) });
});

const ue = (page: Page) => page.frameLocator('[data-testid="explore-ue"] iframe');
const button = (page: Page, name: string | RegExp) => page.getByTestId('game-host').getByRole('button', { name });
const received = (page: Page, type: string) => ue(page).locator('body').evaluate((_, name) => (
  window as unknown as { received: { type: string }[] }).received.filter((message) => message.type === `anify.scene.${name}`).length, type);

async function sitDown(page: Page) {
  await page.goto('/explore');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
  await ue(page).getByRole('button', { name: '桌上的游戏' }).click();
  await page.getByRole('alertdialog').getByRole('button').first().click();
  await expect(page.getByTestId('game-host')).toHaveAttribute('role', 'region');
}

async function standUp(page: Page, confirm: RegExp) {
  await page.getByRole('alertdialog').getByRole('button', { name: confirm }).click();
  await expect(page.getByTestId('game-host')).toHaveCount(0);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
  await expect(ue(page).locator('#table')).toBeHidden();
  await expect(page.getByTestId('game-top-nav-root')).toBeVisible();
}

test('plays a whole match of riichi at the table and returns to the apartment', async ({ page, warnings }, testInfo) => {
  await sitDown(page);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
  await expect(page.getByTestId('table-panel')).toContainText('一局东风');
  await page.screenshot({ path: testInfo.outputPath('welcome.png') });
  // The way out stays within reach over a panel.
  await button(page, '离开').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '继续游戏' }).click();
  await button(page, '规则').click();
  await expect(page.getByTestId('table-panel')).toContainText('再点一次就打出');
  await button(page, '关闭规则').click();
  await button(page, '开始对局').click();

  const hand = ue(page).locator('#table button.hand');
  await expect(button(page, /^不鸣牌/)).toBeVisible();
  await button(page, /^不鸣牌/).click();
  await expect(button(page, '不鸣牌：开')).toBeVisible();
  // The table gets every touch that no button of the page takes, at the real place on the screen.
  await expect(page.getByTestId('table-status')).toContainText('轮到你');
  const tile = (await hand.last().boundingBox())!;
  await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2);
  await expect(ue(page).locator('#table button.hand[aria-pressed=true]')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('table.png') });
  expect(await page.locator('[data-testid="explore-ue"] iframe').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  for (const box of await Promise.all((await page.getByTestId('game-host').getByRole('button').all()).map((each) => each.boundingBox()))) {
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }

  // From here on the player always discards the tile that was drawn, and goes on after each hand.
  await ue(page).locator('#table').evaluate((table) => {
    let last = '';
    setInterval(() => {
      const drawn = table.querySelector<HTMLElement>('button[data-hand="13"]');
      const now = drawn ? `${drawn.dataset.id} ${drawn.ariaPressed}` : '';
      if (now !== last) drawn?.click();
      last = now;
    }, 40);
  });
  const panel = page.getByTestId('table-panel');
  const final = panel.getByRole('heading', { name: /^终局：你是第 [1-4] 名$/ });
  for (let hand = 1; hand <= 4; hand += 1) {
    await expect(panel).toBeVisible({ timeout: 40_000 });
    await expect(panel.getByRole('row')).toHaveCount(5);
    if (hand === 1) await page.screenshot({ path: testInfo.outputPath('result.png') });
    await button(page, '继续').click();
    if (hand < 4) await expect(panel).toHaveCount(0);
  }
  await expect(final).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('final.png') });
  expect(warnings).toEqual([]);
  await button(page, /^离开$/).last().click();
  await standUp(page, /确认退出/);
});

test('a whole hand of riichi with nothing but the keyboard, up to the next one and out', async ({ page }, testInfo) => {
  await sitDown(page);
  const marked = page.getByTestId('game-host').locator('button[aria-current]');
  const panel = page.getByTestId('table-panel');
  const press = async (...keys: string[]) => { for (const key of keys) await page.keyboard.press(key); };
  await expect(panel).toBeVisible();
  // The first key marks the main button and presses nothing.
  await press('Enter');
  await expect(marked).toHaveText('开始对局');
  await press('ArrowRight');
  await expect(marked).toHaveText('规则');
  await press('Enter');
  await expect(panel).toContainText('再点一次就打出');
  await expect(marked).toHaveCount(0);
  await press('Enter', 'Enter');
  await expect(panel).toContainText('一局东风');
  await press('Enter', 'Enter');
  await expect(panel).toHaveCount(0);

  // Down to the buttons, so that nobody asks for a call, and up again.
  await expect(page.getByTestId('table-status')).toContainText('轮到你');
  await press('ArrowDown');
  await expect(marked).toHaveText('不鸣牌：关');
  await page.screenshot({ path: testInfo.outputPath('marked.png') });
  await press('ArrowUp');
  await expect(marked).toHaveCount(0);
  await press('ArrowDown', 'Enter');
  await expect(button(page, '不鸣牌：开')).toBeVisible();
  await expect(marked).toHaveCount(0);

  const table = ue(page).locator('#table');
  const pass = button(page, /^过$/);
  await expect(async () => {
    if (await panel.isVisible()) return;
    if (await pass.isVisible()) await press('ArrowDown', 'ArrowLeft', 'Enter');
    // To the tile that was drawn. Enter raises it, and once more discards it.
    else if (await table.locator('button[data-hand="13"]').count()) {
      await press('ArrowLeft');
      if (await table.locator('button[data-hand="13"][style*="solid"]').count()) await press('Enter', 'Enter');
    }
    throw new Error('The hand goes on.');
  }).toPass({ timeout: 60_000, intervals: [20] });
  await expect(panel.getByRole('row')).toHaveCount(5);
  await press('Enter', 'Enter');
  await expect(panel).toHaveCount(0);

  const send = (message: object) => ue(page).locator('body').evaluate((_, sent) => (window as unknown as { send: (message: object) => void }).send(sent), message);
  const dialog = page.getByRole('alertdialog');
  await send({ type: 'anify.scene.leave' });
  await expect(dialog).toBeVisible();
  await press('ArrowLeft');
  await expect(dialog.getByRole('button', { name: '确认退出' })).toBeFocused();
  await press('ArrowRight', 'Enter');
  await expect(dialog).toHaveCount(0);

  // The gamepad reaches the question before leaving through the paused scene.
  await send({ type: 'anify.scene.leave' });
  await expect(dialog).toBeVisible();
  await send({ type: 'anify.scene.button', key: 'press' });
  await expect(marked).toHaveText('继续游戏');
  await send({ type: 'anify.scene.button', key: 'press' });
  await expect(dialog).toHaveCount(0);
  await send({ type: 'anify.scene.leave' });
  await expect(dialog).toBeVisible();
  for (const key of ['next', 'previous', 'press']) await send({ type: 'anify.scene.button', key });
  await expect(page.getByTestId('game-host')).toHaveCount(0);
});

for (const [width, height] of [[844, 390], [667, 375], [390, 844], [320, 454]] as const) test(`no button covers the hand at ${width} x ${height}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height });
  await sitDown(page);
  await button(page, '开始对局').click();
  await expect(page.getByTestId('table-status')).toContainText('轮到你');
  await ue(page).locator('#table button.hand').first().click();
  await expect(ue(page).locator('#table button.hand[aria-pressed=true]')).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('hand.png') });
  const hand = await ue(page).locator('#table .hand').evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().toJSON() as DOMRect));
  const buttons = (await page.getByTestId('table-choices').boundingBox())!;
  // A phone held sideways has the middle of the table above the hand, and free room beside it.
  if (width > height) expect(buttons.x).toBeGreaterThanOrEqual(Math.max(...hand.map(({ right }) => right)));
  else expect(buttons.y + buttons.height).toBeLessThanOrEqual(Math.min(...hand.map(({ top }) => top)));
  expect(buttons.x + buttons.width).toBeLessThanOrEqual(width);
  expect(buttons.y + buttons.height).toBeLessThanOrEqual(height);
});

test.describe('the small example', () => {
  test.use({ game: 'tic-tac-toe', language: 'en', locale: 'zh-CN' });
  test('needs nothing new from the scene, and the way out asks first', async ({ page, warnings }, testInfo) => {
    await sitDown(page);
    const cells = ue(page).locator('#table button');
    await expect(cells).toHaveCount(9);
    // The words follow the page, not the browser. A single opponent sits opposite.
    await expect(page.getByTestId('table-status')).toHaveText('Your turn: tap an empty square.');
    expect((await ue(page).getByText('Computer', { exact: true }).boundingBox())!.y).toBeLessThan(844 * 0.15);
    await cells.first().click();
    // The computer answers on the clock of a frame that nobody sees.
    await expect(cells).toHaveCount(7);
    await page.screenshot({ path: testInfo.outputPath('table.png') });
    await ue(page).locator('body').evaluate(() => (window as unknown as { send: (message: object) => void }).send({ type: 'anify.scene.leave' }));
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Your progress in this game will be lost.');
    await page.screenshot({ path: testInfo.outputPath('leave.png') });
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'true');
    await dialog.getByRole('button', { name: 'Continue playing' }).click();
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
    await expect(async () => {
      if (await button(page, 'Play again').isVisible()) return;
      await cells.first().click({ timeout: 500 });
      throw new Error('The game goes on.');
    }).toPass({ timeout: 30_000, intervals: [100] });
    await button(page, 'Play again').click();
    await expect(cells).toHaveCount(9);
    expect(warnings).toEqual([]);
    await button(page, 'Leave').click();
    await standUp(page, /Confirm exit/);
    expect(await received(page, 'leave')).toBe(1);
  });

  test('a room still on its way does not arrive at the table, also when the list of the page opens the game', async ({ page }) => {
    const room = { schemaVersion: 1, id: 'attic', name: { zh: '阁楼', en: 'Attic' }, description: { zh: '', en: '' }, author: 'Test', spawn: { position: [0, 0, 1], yaw: 0 }, model: '/r2/modules/rooms/attic.glb', preview: '/r2/modules/rooms/attic.jpg' };
    await page.route('**/api/v1/rooms', (route) => route.fulfill({ json: { rooms: [room] } }));
    let answer: (() => void) | undefined;
    await page.route('**/r2/modules/rooms/attic.glb', async (route) => {
      await new Promise<void>((resolve) => { answer = resolve; });
      await route.fulfill({ body: Buffer.from([7]) }).catch(() => undefined);
    });
    await page.goto('/explore');
    await ue(page).getByRole('button', { name: 'Attic' }).click();
    await expect.poll(() => answer !== undefined).toBe(true);
    await page.getByTestId(`explore-point-game:${ID}`).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(ue(page).locator('#table button')).toHaveCount(9);
    answer!();
    await ue(page).locator('#table button').first().click();
    await expect(ue(page).locator('#table button')).toHaveCount(7);
    expect(await received(page, 'room')).toBe(0);
  });

  test('a scene that cannot build the table gives the apartment back', async ({ page }) => {
    await page.addInitScript(() => { (window as unknown as { behavior: string }).behavior = 'no-table'; });
    await page.goto('/explore');
    await ue(page).locator('body').evaluate(() => { (window as unknown as { behavior: string }).behavior = 'no-table'; });
    await ue(page).getByRole('button', { name: '桌上的游戏' }).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(page.getByRole('alert')).toContainText('interrupted');
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
  });
});

test.describe('a game that breaks the contract', () => {
  test.use({ script: `const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => { if (data.type === 'anify.game.start') port1.postMessage({ type: 'anify.game.stage', v: 1, model: new ArrayBuffer(8), seats: [] }); };
    parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [port2]);` });
  test('ends, and tells its author why', async ({ page, warnings }) => {
    await page.goto('/explore');
    await ue(page).getByRole('button', { name: '桌上的游戏' }).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await received(page, 'stage')).toBe(0);
    expect(warnings.join()).toContain('model is not a glb');
  });
});

test.describe('a game with a very long hint', () => {
  test.use({ viewport: { width: 320, height: 568 }, script: `const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => { if (data.type !== 'anify.game.start') return;
      port1.postMessage({ type: 'anify.game.stage', v: 1, model: Uint8Array.from(atob('${Buffer.from(SMALL).toString('base64')}'), (c) => c.charCodeAt(0)).buffer, seats: [] });
      port1.postMessage({ type: 'anify.game.show', v: 1, ms: 0, objects: [], seats: [], status: 'A' + '\\n'.repeat(70) + 'long hint '.repeat(8), choices: [] }); };
    parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [port2]);` });
  test('shows four lines of it, and the question before leaving stays on top', async ({ page }, testInfo) => {
    await sitDown(page);
    const hint = page.getByTestId('table-status');
    await expect(hint).toContainText('long hint');
    expect((await hint.boundingBox())!.height).toBeLessThanOrEqual(4 * 20 + 18);
    await button(page, '离开').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('leave.png') });
    const { x, y } = (await hint.boundingBox())!;
    // The shade of the question covers the hint, so nothing that a game writes lies above it. Inert elements would not be found.
    await page.evaluate(() => document.querySelectorAll('[inert]').forEach((element) => element.removeAttribute('inert')));
    expect(await page.evaluate(([left, top]) => document.elementsFromPoint(left, top).findIndex((element) => element.querySelector(':scope > [role=alertdialog]')), [x + 5, y + 5])).toBe(0);
    await dialog.getByRole('button', { name: /确认退出/ }).click();
    await expect(page.getByTestId('game-host')).toHaveCount(0);
  });
});

test.describe('a model that names files elsewhere', () => {
  // A whole small table whose button shows a picture of a piece, which is where the page itself reads the model.
  const file = Buffer.from(SMALL);
  const end = 20 + file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, end));
  const json = Buffer.from(JSON.stringify({ ...gltf, images: [{ uri: 'https://elsewhere.test/a.png' }, { uri: '/api/v1/elsewhere' }], textures: [{ source: 0 }, { source: 1 }],
    materials: gltf.materials.map((material: object) => ({ ...material, normalTexture: { index: 0 }, occlusionTexture: { index: 1 } })) }));
  const glb = Buffer.concat([file.subarray(0, 20), json, Buffer.alloc(-json.length & 3, ' '), file.subarray(end)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + (-json.length & 3), 12);
  test.use({ script: `const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => { if (data.type !== 'anify.game.start') return;
      port1.postMessage({ type: 'anify.game.stage', v: 1, model: Uint8Array.from(atob('${glb.toString('base64')}'), (c) => c.charCodeAt(0)).buffer, seats: [] });
      port1.postMessage({ type: 'anify.game.show', v: 1, ms: 0, objects: [], seats: [], status: '', choices: [{ id: 'a', label: 'A', pieces: ['tile'] }] }); };
    parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [port2]);` });
  test('is refused before anybody asks for them', async ({ page, warnings }) => {
    const asked: string[] = [];
    page.on('request', (request) => { if (request.url().includes('elsewhere')) asked.push(request.url()); });
    await page.goto('/explore');
    await ue(page).getByRole('button', { name: '桌上的游戏' }).click();
    await page.getByRole('alertdialog').getByRole('button').first().click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(asked).toEqual([]);
    expect(await received(page, 'stage')).toBe(0);
    expect(warnings.join()).toContain('outside the file');
  });
});
