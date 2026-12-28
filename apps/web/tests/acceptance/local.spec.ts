import { existsSync } from 'node:fs';

import type { Page } from '@playwright/test';

import { ACCOUNT, expect, test } from './local.ts';
import { createPlayer, path } from './player.ts';

// The whole game on this machine, as `node --run dev` starts it. Each test begins in the state nearest to what it checks,
// so none needs another. They stand in the order in which the states are made.
// They play the example world and enter the example room by name, so an installation without these has nothing to check here.
const has = (file: string) => existsSync(new URL(`../../../../${file}`, import.meta.url));
test.skip(!has('worlds/lantern-bay/world.json'), 'The example world is not in this checkout.');

test('a wrong password is explained, and the right one leads to a new save that begins in debug mode', async ({ page, player, request }) => {
  // Without opening its page, which would sign the account in.
  await expect(await request.post('/__local/states/new', { timeout: 150_000 })).toBeOK();
  await player.signIn(ACCOUNT[0], 'not-the-password');
  await expect(page.locator('form [aria-live]').getByText(/密码/)).toBeVisible();
  await expect(page).toHaveURL(path('/login'));

  await player.signIn(...ACCOUNT);
  await page.waitForURL(path('/landing'));
  await player.createSave();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
});

test('the world can be reset, and a new save begins', async ({ player, go }) => {
  await go('home');
  await player.resetSave();
  await player.createSave();
});

test('another character can be chosen on the home page, answers in chat and remembers it after a reload', async ({ page, player, go }) => {
  await go('home');
  await player.menu('通讯录').click();
  const card = player.panel().locator('[data-ui-feedback=glass]').last();
  // The author stands under it.
  const [name] = (await card.innerText()).trim().split('\n');
  await card.click();
  await expect(page.locator('.home-container').getByText(name, { exact: true })).toBeVisible();

  await player.menu('对话').click();
  const reply = await player.chat('你好，今天过得怎么样？');
  const answer = await reply.innerText();
  // The open chat is still open after the reload.
  await page.reload();
  await expect(page.getByText('你好，今天过得怎么样？', { exact: true })).toBeVisible();
  await expect(reply).toHaveText(answer);
  await player.menu('关闭').click();
  await expect(page.locator('#dock-explore')).toBeVisible();
});

test('the apartment opens from the home page, its four panels work, a room can be visited and its painting starts the prologue', async ({ page, player, go }) => {
  await go('home');
  await player.apartment(() => page.locator('#dock-explore').click());
  for (const name of ['角色', '背包', '任务', '地图']) {
    await player.button(name).click();
    const opened = name === '地图' ? page.getByTestId('map-panel') : player.panel();
    await expect(opened).toBeVisible();
    await opened.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(opened).toHaveCount(0);
  }
  if (has('rooms/pink-room/room.json')) await test.step('into a room and back', async () => {
    const scene = page.frameLocator('[data-testid=explore-ue] iframe');
    const model = page.waitForResponse(/\/r2\/modules\/rooms\/[0-9a-f]{64}\.glb$/);
    await scene.getByRole('button', { name: '粉色房间' }).click();
    expect((await model).headers()['content-type']).toBe('model/gltf-binary');
    await expect(scene.getByRole('status')).toHaveText('在房间里');
    await scene.getByRole('button', { name: '回公寓' }).click();
    await expect(scene.getByRole('button', { name: '粉色房间' })).toBeVisible();
  });
  await player.button('绘画冒险').click();
  await player.button('开始序章').click();
  await player.watchOpening();
});

test('a room that a program built is visited as a draft, stands at the door once it is merged and is gone after a revert', async ({ page, player, go, origin, request }) => {
  test.skip(!has('rooms/pink-room/room.json'), 'The example room is not in this checkout.');
  const studio = `http://localhost:${Number(new URL(origin).port) + 1}`;
  const headers = { Authorization: 'Bearer local' };
  const call = async (name: string, args: object) => {
    const answer = await request.post(`${studio}/mcp`, { headers, maxRetries: 1, data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });
    return (await answer.json()).result;
  };
  const tool = async (name: string, args: object) => {
    const { isError, content } = await call(name, args);
    expect(isError, content[0].text).toBe(false);
    return JSON.parse(content[0].text);
  };
  const published = async () => (await (await request.get('/api/v1/rooms', { headers, maxRetries: 1 })).json()).rooms.map(({ id }: { id: string }) => id).sort();
  const doors = (visitor: Page) => visitor.frameLocator('[data-testid=explore-ue] iframe');
  const visit = async (visitor: Page, name: string) => {
    const scene = doors(visitor);
    await createPlayer(visitor).apartment(() => visitor.waitForURL(path('/explore')));
    await scene.getByRole('button', { name, exact: true }).click();
    await expect(scene.getByRole('status')).toHaveText('在房间里');
  };
  await go('home');

  const { draft, link } = await tool('open', { kind: 'room' });
  const phone = await page.context().newPage();
  await phone.goto(link);
  await expect(phone.getByRole('status')).toHaveText('已连接，等 AI 动手');
  /** What the AI reads after a run, and how many photos it got. */
  const run = async (code: string) => {
    const { content } = await call('run', { draft, code });
    return { ...JSON.parse(content[0].text), photos: content.length - 1 };
  };
  await test.step('the program builds, makes a mistake, corrects it and takes the cover', async () => {
    const built = await run(`
      const add = (name, geometry, color, ...at) => {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }))
        mesh.name = name
        mesh.position.set(...at)
        scene.add(mesh)
      }
      add('floor', new THREE.BoxGeometry(4, 0.1, 4), '#445', 0, -0.05, 0)
      add('wall back', new THREE.BoxGeometry(4, 2.8, 0.1), '#223', 0, 1.4, -2)
      add('bed', new RoundedBoxGeometry(1.5, 0.5, 2, 4, 0.1), '#88a', 0, 0.25, -0.9)
      Object.assign(room, { id: 'night-room', author: '旅人', name: { zh: '夜房间', en: 'Night room' }, description: { zh: '测试', en: 'Test' } })
      room.spawn.position = [1.5, 0, 1.5]
      look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6] })`);
    expect(built).toMatchObject({ issues: [], photos: 1 });

    expect((await run(`const bed = scene.getObjectByName('bed')\nbed.position.x = -1\nscene.getObjectByName('lamp').position.y = 1`)).error).toMatch(/^line 3: TypeError: /);
    await expect(phone.getByRole('status')).toHaveText('AI 写错了一处，正在改');

    const corrected = await run(`
      const lamp = new THREE.PointLight('#ffd9b0', 6)
      lamp.name = 'lamp'
      lamp.position.y = 1
      scene.add(lamp)
      look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6], cover: true })
      return scene.children.map(({ name }) => name)`);
    expect(corrected).toMatchObject({ value: ['floor', 'wall back', 'bed', 'lamp'], issues: [], photos: 1 });
    expect(corrected.error).toBeUndefined();
    await expect(phone.getByRole('status')).toHaveText('已更新');
  });
  await test.step('the button of the page leads into the draft', async () => {
    const opened = phone.waitForEvent('popup');
    await phone.getByRole('link', { name: '进公寓试玩' }).click();
    const trial = await opened;
    await createPlayer(trial).apartment(() => trial.waitForURL(path('/explore')));
    await expect(doors(trial).getByRole('status')).toHaveText('在房间里');
    await trial.close();
    await phone.close();
  });

  const { pullRequest } = await tool('submit', { draft, licence: 'CC-BY-4.0' });
  expect(await published()).toEqual(['pink-room']);
  await expect(await request.get(`/__local/merge/${/\d+$/.exec(pullRequest)![0]}`, { maxRetries: 1 })).toBeOK();
  await expect.poll(published).toEqual(['night-room', 'pink-room']);
  await page.goto('/explore');
  await visit(page, '夜房间');

  await expect(await request.get('/__local/revert/night-room', { maxRetries: 1 })).toBeOK();
  await expect.poll(published).toEqual(['pink-room']);
  await player.apartment(() => page.goto('/explore'));
  await expect(doors(page).getByRole('button', { name: /房间/ })).toHaveText(['粉色房间', '做一间自己的房间']);
});

test('the prologue goes through the seven steps of its world to its ending', async ({ page, player, go }) => {
  await go('prologue');
  await player.watchOpening();
  // The opening of the story comes once, also for a page that is loaded anew.
  await page.reload();
  await player.canChoose();
  await expect(player.story()).toHaveCount(1);

  await test.step('step 1 offers a quest', async () => {
    await player.turn();
    await player.acceptQuest();
  });
  await test.step('step 2 gives an item and gold', async () => {
    await player.turn();
    await expect(player.story().getByText('获得道具', { exact: true })).toHaveCount(1);
    await player.openPanel('背包');
    await expect(player.panel().getByTestId('inventory-gold')).toContainText(/[1-9]/);
    await player.closePanel();
  });
  await test.step('step 3 paints the gate behind the story and completes the quest', async () => {
    await player.turn();
    await player.openActions();
    await page.getByTestId('adventure-immersive-mode-toggle').click();
    const painting = page.locator('img[src$="/worlds/lantern-bay/tide-gate.svg"]');
    await expect(painting).toBeVisible();
    await expect.poll(() => painting.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await player.canChoose();
    await player.openPanel('任务');
    await expect(player.panel().getByText('已完成 (1)', { exact: true })).toBeVisible();
    await player.closePanel();
  });
  await test.step('step 4 unlocks the video of the story', async () => {
    await player.turn();
    await player.remember('video');
  });
  await test.step('step 5 unlocks the album of the story', async () => {
    await player.turn();
    await player.remember('image');
  });
  await test.step('step 6 is a battle', async () => {
    await player.act();
    await player.winBattle();
  });
  await test.step('step 7 ends the story', async () => {
    await player.act();
    await expect(player.button('回到公寓')).toBeVisible();
  });
});

test('an adventure goes on when a character of the party is taken down, and one begins without it', async ({ page, player, go, request }) => {
  await go('adventure');
  await player.turn();
  await expect(await request.get('/__local/revert/lyra', { maxRetries: 1 })).toBeOK();
  await expect.poll(async () => (await (await request.get('/api/v1/characters', { headers: { Authorization: 'Bearer local' }, maxRetries: 1 })).json()).characters.map(({ id }: { id: string }) => id)).not.toContain('lyra');
  await player.turn();
  await page.reload();
  await player.canChoose();
  await player.turn();

  await player.resetSave();
  await player.createSave();
  await page.goto('/explore');
  await player.button('绘画冒险').click();
  await player.button('开始序章').click();
  await player.watchOpening();
  await player.turn();
});

test('a battle can be won, and its gold is in the bag', async ({ page, player, go }) => {
  await go('battle');
  await page.waitForURL(path('/battle'));
  const gold = async () => Number((await page.getByTestId('inventory-gold').innerText()).replace(/\D/g, ''));
  await page.goto('/me?cat=inventory');
  const before = await gold();
  await page.goto('/battle');
  await player.winBattle();
  await player.openPanel('背包');
  expect(await gold()).toBeGreaterThan(before);
});

test('the ending stays until the player returns to the apartment, where a companion then finds a prologue of its own', async ({ page, player, go }) => {
  await go('won');
  await player.act();
  const leave = player.button('回到公寓');
  await expect(leave).toBeVisible();
  await expect(player.response().getByText('调试回复：', { exact: false })).toBeVisible();
  await player.apartment(async () => {
    await leave.click();
    await page.waitForURL(path('/explore'));
  });

  await player.button('绘画冒险').click();
  const entry = page.getByTestId('adventure-entry');
  await expect(entry.getByTestId(/^adventure-entry-world-/).first()).toBeVisible();
  // The prologue of the player is over, so it can neither go on nor start again.
  await expect(entry.getByTestId(/^adventure-entry-(continue|prologue)$/)).toHaveCount(0);
  await entry.getByTestId('adventure-entry-create').getByRole('textbox').first().fill('小满');
  await entry.getByTestId('adventure-entry-create').getByRole('textbox').last().fill('冷静的向导，说话简短。');
  await page.getByTestId('adventure-entry-create-submit').click();
  await entry.getByTestId(/^adventure-entry-companion-/).filter({ hasText: '小满' }).click();
  await entry.getByTestId(/^adventure-entry-world-/).first().click();
  await page.getByTestId('adventure-entry-enter').click();
  await page.waitForURL(path('/adventure'));
  await expect(page.getByTestId('adventure-companion')).toContainText('小满');
  await player.canChoose();
});

test('an item of the story lands in the bag, and a quest can be accepted', async ({ page, player, go }) => {
  await go('adventure');
  await player.turn('给我道具');
  const name = await player.response().getByRole('heading').last().innerText();
  const item = player.panel().getByTestId(/^inventory-item-/).filter({ hasText: name });
  await player.openPanel('背包');
  for (const kind of await player.panel().getByTestId(/^inventory-panel-subtab-/).all()) {
    await kind.click();
    if (await item.count()) break;
  }
  await expect(item).toBeVisible();
  await player.closePanel();

  await player.turn('给我任务');
  await player.acceptQuest();
  await expect(page).toHaveURL(path('/adventure'));
});

test('the story can be illustrated and filmed', async ({ player, go }) => {
  await go('adventure');
  await player.remember('image');
  await player.remember('video');
});

test('a turn that is still running continues after a reload and counts once', async ({ page, player, go }) => {
  await go('adventure');
  await player.act('模拟慢回复');
  await page.reload();
  const line = player.story().getByText('模拟慢回复', { exact: true });
  await expect(line).toHaveCount(1);
  // The page waits for the run it finds instead of offering the turn again.
  await expect(player.words()).toBeDisabled();
  await expect(player.choices().and(page.locator(':enabled'))).toHaveCount(0);
  await player.answered(45_000);
  await expect(line).toHaveCount(1);
});

test('a failed turn is explained and the next one works', async ({ player, go }) => {
  await go('adventure');
  await player.act('模拟失败');
  await player.failed();
  await player.turn('继续向前');
});

test('signing out closes the account, and the adventure is still there after signing in again', async ({ page, player, go }) => {
  await go('adventure');
  await player.canChoose();
  const last = await player.story().last().innerText();
  await player.signOut();
  await page.goto('/settings');
  await page.waitForURL(path('/login'));
  await expect(player.button('中文')).toBeVisible();

  await player.signIn(...ACCOUNT);
  await page.waitForURL(path('/'));
  await expect(page.locator('#dock-explore')).toBeVisible();
  await page.goto('/adventure');
  await expect(player.story().last()).toHaveText(last);
  await player.turn('继续向前');
});

test('a companion plays its prologue, wins the battle, and an ending it was not there for leads to the next area', async ({ page, player, go }) => {
  await go('companion');
  await expect(page.getByTestId('adventure-companion')).toContainText('小满');
  for (let step = 1; step <= 5; step++) await player.turn();
  await player.act();
  await player.winBattle();

  const ended = page.waitForResponse(async (answer) => (
    /\/runs\/[^/]+$/.test(new URL(answer.url()).pathname) && (await answer.json()).status === 'completed'
  ), { timeout: 60_000 });
  // The slow reply leaves time to go. A player who stays reads the ending first.
  await player.act('模拟慢回复');
  await page.goto('/');
  await ended;
  await page.goto('/adventure');
  await page.getByTestId('adventure-destination').getByTestId(/^adventure-destination-(?!leave|empty)/).first().click();
  await expect(player.story().first()).toBeVisible();
  await player.canChoose();
});

test('a request that leaves this machine and a run without a fixed reply are noticed', async ({ page, player, untrusted }) => {
  await page.goto('/login');
  await expect(player.button('中文')).toBeVisible();
  await page.evaluate(async () => {
    await fetch('https://outside.test/').catch(() => undefined);
    await fetch('/api/codex/v1/runs', { method: 'POST', body: '{"input":"hello"}' });
  });
  expect(untrusted).toEqual(['outside: outside.test', 'no fixed reply: hello']);
  untrusted.length = 0;
});
