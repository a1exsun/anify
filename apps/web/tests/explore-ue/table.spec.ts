import { expect } from '@playwright/test';

import { connect, model as boxes } from '../../games/stage.ts';
import { button, ID, received, sitDown, standUp, test, ue } from './table.ts';

const MODEL = boxes({ place: [{ size: [1, 0.1, 1], color: '#204030' }], tile: [{ size: [0.1, 0.1, 0.1], color: '#ffffff' }] });

/** The files of a game that runs this code at its start. The games of the repository come and go, so none of them is used here. */
const scripted = (start: string, file: Uint8Array = new Uint8Array(MODEL)) => new Map([
  ['index.html', '<!doctype html><meta charset="utf-8"><script src="game.js"></script>'],
  ['game.js', `const model = Uint8Array.from(atob('${Buffer.from(file).toString('base64')}'), (c) => c.charCodeAt(0)).buffer;
    let onPick, onChoose;
    const table = (${connect.toString()})({ onStart(language) { ${start} }, onPick: (id) => onPick(id), onChoose: (id) => onChoose(id) });`],
]);

/** A round of three tiles: tap one to raise it, tap it again to put it away, and get another a moment later. */
const ROUND = `
  const say = (zh, en) => (language === 'zh' ? zh : en);
  const start = { title: say('开场', 'Welcome'), text: say('欢迎', 'Hello') };
  const rules = { title: say('怎么玩', 'How to play'), text: say('再点一次就放下', 'Tap it again') };
  const result = { title: say('结果', 'Result'), table: [['', '1', '2'], ['a', '3', '4'], ['b', '5', '6']] };
  let hand = [], next = 0, raised, played = 0, sorted = false, panel = start, reading = false;
  const show = () => {
    const turn = hand.length === 14 && !panel && !reading;
    table.show({
      ms: 0,
      objects: hand.map((id, at) => ({ id, piece: 'tile', hand: at, ...(turn && { touch: true }), ...(id === raised && { raised: true }) })),
      seats: [{ note: say('下家', 'Next') }, { say: String(played) }, {}],
      status: turn ? say('轮到你', 'Your turn') : say('请等一下', 'Please wait'),
      ...(reading ? { panel: rules, choices: [{ id: 'close', label: say('关闭', 'Close'), strong: true }] }
        : panel ? { panel, choices: [{ id: 'begin', label: panel === start ? say('开始', 'Start') : say('继续', 'Continue'), strong: true },
          panel === start ? { id: 'rules', label: say('规则', 'Rules') } : { id: 'leave', label: say('不玩了', 'Stop') }] }
        : { choices: [{ id: 'sort', label: say('自动整理：', 'Sort: ') + (sorted ? say('开', 'on') : say('关', 'off')) }, { id: 'rules', label: say('规则', 'Rules') }] }),
    });
  };
  const draw = () => { while (hand.length < 14) hand.push('tile-' + next++); };
  onPick = (id) => {
    if (raised !== id) raised = id;
    else {
      hand = hand.filter((other) => other !== id);
      played += 1;
      if (played === 3) panel = result;
      else setTimeout(() => { draw(); show(); }, 200);
    }
    show();
  };
  onChoose = (id) => {
    if (id === 'leave') return table.exit();
    if (id === 'begin') { hand = []; draw(); played = 0; panel = undefined; }
    if (id === 'sort') sorted = !sorted;
    if (id === 'rules' || id === 'close') reading = id === 'rules';
    show();
  };
  table.stage({ model, seats: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] });
  show();`;

test.use({ files: scripted(ROUND) });

test('a round with touches, from the first panel to the way back to the apartment', async ({ page, warnings }, testInfo) => {
  await sitDown(page);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
  const panel = page.getByTestId('table-panel'), status = page.getByTestId('table-status');
  await expect(panel).toContainText('欢迎');
  // The way out stays within reach over a panel.
  await button(page, '离开').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '继续游戏' }).click();
  await button(page, '规则').click();
  await expect(panel).toContainText('再点一次就放下');
  await button(page, '关闭').click();
  await expect(panel).toContainText('欢迎');
  await button(page, '开始').click();
  await expect(panel).toHaveCount(0);
  await button(page, '自动整理：关').click();
  await expect(button(page, '自动整理：开')).toBeVisible();
  await expect(ue(page).locator('#table p')).toHaveText(['A · 下家', 'B · 0', 'C']);

  // The table gets every touch that no button of the page takes, at the real place on the screen.
  const hand = ue(page).locator('#table button.hand');
  const tap = async () => {
    const tile = (await hand.last().boundingBox())!;
    await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2);
  };
  for (let turn = 0; turn < 3; turn += 1) {
    await expect(ue(page).locator('#table p').nth(1)).toHaveText(`B · ${turn}`);
    // The next tile comes on the clock of a frame that nobody sees.
    await expect(status).toHaveText('轮到你');
    await expect(hand).toHaveCount(14);
    await tap();
    await expect(ue(page).locator('#table button.hand[aria-pressed=true]')).toHaveCount(1);
    if (turn === 0) {
      await page.screenshot({ path: testInfo.outputPath('table.png') });
      expect(await page.locator('[data-testid="explore-ue"] iframe').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
      for (const box of await Promise.all((await page.getByTestId('game-host').getByRole('button').all()).map((each) => each.boundingBox()))) {
        expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
        expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      }
    }
    await tap();
  }
  await expect(panel.getByRole('row')).toHaveCount(3);
  await button(page, '继续').click();
  await expect(panel).toHaveCount(0);
  await expect(hand).toHaveCount(14);
  expect(warnings).toEqual([]);
  await button(page, '离开').click();
  await standUp(page, /确认退出/);
});

test('a round with nothing but the keys and the gamepad, up to the next one and out', async ({ page }, testInfo) => {
  await sitDown(page);
  const marked = page.getByTestId('game-host').locator('button[aria-current]');
  const panel = page.getByTestId('table-panel');
  const press = async (...keys: string[]) => { for (const key of keys) await page.keyboard.press(key); };
  await expect(panel).toBeVisible();
  // The first key marks the main button and presses nothing.
  await press('Enter');
  await expect(marked).toHaveText('开始');
  await press('ArrowRight');
  await expect(marked).toHaveText('规则');
  await press('Enter');
  await expect(panel).toContainText('再点一次就放下');
  await expect(marked).toHaveCount(0);
  await press('Enter', 'Enter');
  await expect(panel).toContainText('欢迎');
  await press('Enter', 'Enter');
  await expect(panel).toHaveCount(0);

  // Down to the buttons and up again.
  await expect(page.getByTestId('table-status')).toHaveText('轮到你');
  await press('ArrowDown');
  await expect(marked).toHaveText('自动整理：关');
  await page.screenshot({ path: testInfo.outputPath('marked.png') });
  await press('ArrowUp');
  await expect(marked).toHaveCount(0);
  await press('ArrowDown', 'Enter');
  await expect(button(page, '自动整理：开')).toBeVisible();
  await expect(marked).toHaveCount(0);

  for (let turn = 0; turn < 3; turn += 1) {
    await expect(ue(page).locator('#table button.hand')).toHaveCount(14);
    // To the last tile. Enter raises it, and once more puts it away.
    await press('ArrowLeft', 'Enter');
    await expect(ue(page).locator('#table button.hand').last()).toHaveAttribute('aria-pressed', 'true');
    await press('Enter');
    await expect(ue(page).locator('#table .hand[aria-pressed=true]')).toHaveCount(0);
  }
  await expect(panel.getByRole('row')).toHaveCount(3);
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
  await button(page, '开始').click();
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

test.describe('a page in English', () => {
  test.use({ language: 'en', locale: 'zh-CN' });
  test('tells the game its language, and pauses the scene for the question before leaving', async ({ page, warnings }, testInfo) => {
    await sitDown(page);
    // The words follow the page, not the browser.
    await expect(page.getByTestId('table-panel')).toContainText('Hello');
    await button(page, 'Start').click();
    await expect(page.getByTestId('table-status')).toHaveText('Your turn');
    await ue(page).locator('body').evaluate(() => (window as unknown as { send: (message: object) => void }).send({ type: 'anify.scene.leave' }));
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Your progress in this game will be lost.');
    await page.screenshot({ path: testInfo.outputPath('leave.png') });
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'true');
    await dialog.getByRole('button', { name: 'Continue playing' }).click();
    await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
    for (let turn = 0; turn < 3; turn += 1) {
      await expect(ue(page).locator('#table p').nth(1)).toHaveText(`B · ${turn}`);
      await expect(ue(page).locator('#table button.hand')).toHaveCount(14);
      await ue(page).locator('#table button.hand').last().click();
      await ue(page).locator('#table button.hand[aria-pressed=true]').click();
    }
    // The way out that the game offers asks the same question.
    await button(page, 'Stop').click();
    expect(warnings).toEqual([]);
    await standUp(page, /Confirm exit/);
    expect(await received(page, 'leave')).toBe(1);
  });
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
  await ue(page).getByRole('button', { name: '阁楼' }).click();
  await expect.poll(() => answer !== undefined).toBe(true);
  await page.getByTestId(`explore-point-game:${ID}`).click();
  await expect(page.getByTestId('table-panel')).toBeVisible();
  answer!();
  await button(page, '开始').click();
  await expect(ue(page).locator('#table button.hand')).toHaveCount(14);
  expect(await received(page, 'room')).toBe(0);
});

test('a scene that cannot build the table gives the apartment back', async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { behavior: string }).behavior = 'no-table'; });
  await page.goto('/explore');
  await ue(page).locator('body').evaluate(() => { (window as unknown as { behavior: string }).behavior = 'no-table'; });
  await ue(page).getByRole('button', { name: /^(桌上的游戏|Game at the table)$/ }).click();
  await expect(page.getByRole('alert')).toContainText('中断');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
});

test.describe('a game that breaks the contract', () => {
  test.use({ files: scripted(`table.stage({ model: new ArrayBuffer(8), seats: [] });`) });
  test('ends, and tells its author why', async ({ page, warnings }) => {
    await page.goto('/explore');
    await ue(page).getByRole('button', { name: /^(桌上的游戏|Game at the table)$/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await received(page, 'stage')).toBe(0);
    expect(warnings.join()).toContain('model is not a glb');
  });
});

test.describe('a game with a very long hint', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    files: scripted(`table.stage({ model, seats: [] });
      table.show({ ms: 0, objects: [], seats: [], status: 'A' + '\\n'.repeat(70) + 'long hint '.repeat(8), choices: [] });`),
  });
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
  const file = Buffer.from(MODEL);
  const end = 20 + file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, end));
  const json = Buffer.from(JSON.stringify({ ...gltf, images: [{ uri: 'https://elsewhere.test/a.png' }, { uri: '/api/v1/elsewhere' }], textures: [{ source: 0 }, { source: 1 }],
    materials: gltf.materials.map((material: object) => ({ ...material, normalTexture: { index: 0 }, occlusionTexture: { index: 1 } })) }));
  const glb = Buffer.concat([file.subarray(0, 20), json, Buffer.alloc(-json.length & 3, ' '), file.subarray(end)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + (-json.length & 3), 12);
  test.use({ files: scripted(`table.stage({ model, seats: [] });
    table.show({ ms: 0, objects: [], seats: [], status: '', choices: [{ id: 'a', label: 'A', pieces: ['tile'] }] });`, glb) });
  test('is refused before anybody asks for them', async ({ page, warnings }) => {
    const asked: string[] = [];
    page.on('request', (request) => { if (request.url().includes('elsewhere')) asked.push(request.url()); });
    await page.goto('/explore');
    await ue(page).getByRole('button', { name: /^(桌上的游戏|Game at the table)$/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(asked).toEqual([]);
    expect(await received(page, 'stage')).toBe(0);
    expect(warnings.join()).toContain('outside the file');
  });
});
