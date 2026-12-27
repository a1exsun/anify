import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { withDescendants } from '../../apps/codex-shell/tests/helpers/serverProcess.ts';
import { createContext } from './context.ts';
import { startLocal } from './local.ts';
import { createStates, STATES } from './states.ts';

const PORT = Number(process.env.ANIFY_STATES_TEST_PORT ?? 6160);
const web = `http://localhost:${PORT}`;
// The steps below are told in the words of the example world. An installation may have other worlds.
const skip = !existsSync(new URL('../../worlds/lantern-bay/world.json', import.meta.url));
let local: ChildProcess;
let browser: Browser;

before(async () => {
  if (skip) return;
  // Starting inside a state, before any copy may exist.
  local = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), '--port', String(PORT), '--reset', '--at', 'home'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    // Always the stand-in page, because this browser cannot draw a web package that was built here.
    env: { ...process.env, ANIFY_LOCAL_SCENE: fileURLToPath(new URL('scene', import.meta.url)) },
  });
  browser = await chromium.launch({ args: ['--mute-audio'] });
  let output = '';
  for await (const chunk of local.stdout!) if ((output += chunk).includes('Ctrl+C')) break;
  assert.match(output, /打开 {6}\S+\/\?__state=home/);
});
after(async () => {
  if (skip) return;
  await browser?.close();
  local.kill('SIGINT');
  if (local.exitCode === null) await once(local, 'exit');
});

const story = (page: Page) => page.getByTestId('adventure-message');
const response = (page: Page) => page.getByTestId('adventure-response');
const choices = (page: Page) => page.getByTestId(/^adventure-choice-/);
const words = (page: Page) => page.getByTestId('adventure-chat-input').locator('input');
const FAILED = /AI (服务|响应).*(请重试|已取消)/;

async function canChoose(page: Page) {
  await expect(choices(page)).toHaveCount(3);
  await expect(choices(page).first()).toBeEnabled();
}
async function turn(page: Page, said?: string) {
  const before = await story(page).count();
  if (said) {
    await words(page).fill(said);
    await words(page).press('Enter');
  } else await choices(page).first().click();
  await expect.poll(() => story(page).count()).toBeGreaterThan(before);
  await expect(response(page).getByText('D20', { exact: false })).toBeVisible();
  await canChoose(page);
}

const inScene = (page: Page) => expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable', { timeout: 30_000 });

/** The page each state opens, and one step on from there. */
const STEPS: Record<string, { page: string; go: (page: Page) => Promise<void> }> = {
  new: { page: '/landing', async go(page) {
    await page.getByRole('button', { name: /中文/ }).click();
    await page.getByRole('button', { name: '确认', exact: true }).click();
    await expect(page.locator('form input')).toBeVisible();
  } },
  home: { page: '/', async go(page) {
    await expect(page.locator('#dock-explore')).toBeVisible();
    await page.getByText('对话', { exact: true }).click();
    await expect(page.locator('#anify-chat-message')).toBeEnabled();
  } },
  chat: { page: '/', async go(page) {
    await expect(page.getByText('记住我喜欢热可可', { exact: true })).toBeVisible();
    await page.locator('#anify-chat-message').fill('热可可');
    await page.locator('#anify-chat-message').press('Enter');
    await expect(page.locator('p.text-slate-900').last()).toContainText('我还记得：我喜欢热可可');
  } },
  apartment: { page: '/explore', go: inScene },
  prologue: { page: '/intro', async go(page) {
    for (const picture of ['1 / 2', '2 / 2']) {
      await expect(page.getByText(picture, { exact: true })).toBeVisible();
      await page.mouse.click(195, 300);
    }
    await page.waitForURL(`${web}/adventure*`);
    await canChoose(page);
  } },
  door: { page: '/adventure', async go(page) {
    await canChoose(page);
    await turn(page);
  } },
  battle: { page: '/battle', async go(page) {
    const attack = page.locator('[data-testid=battle-action-attack]:not(.pointer-events-none)');
    await attack.click();
    const name = page.getByTestId('battle-enemy-status');
    await expect(name).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
    const { x, y, width, height } = (await name.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(page.getByTestId('battle-target-hint')).toHaveCount(0);
    await expect(attack).toHaveCount(0);
    await expect(attack.or(page.getByTestId('battle-victory'))).toBeVisible();
  } },
  won: { page: '/adventure', async go(page) {
    await expect(choices(page)).toHaveText(['继续前进']);
    await choices(page).click();
    await page.getByRole('button', { name: '回到公寓', exact: true }).click();
    await page.waitForURL(`${web}/explore`);
  } },
  ending: { page: '/explore', async go(page) {
    await inScene(page);
    await page.getByRole('button', { name: '绘画冒险', exact: true }).click();
    await page.getByTestId(/^adventure-entry-own-/).first().click();
    await page.waitForURL(`${web}/adventure*`);
    await canChoose(page);
  } },
  adventure: { page: '/adventure', async go(page) {
    await canChoose(page);
    await turn(page, '给我道具');
  } },
  album: { page: '/cg', async go(page) {
    await expect(page.getByTestId('memory-count')).toContainText('2');
    await page.getByTestId(/^cg-(?!lightbox)/).first().click();
    await expect(page.getByTestId('cg-lightbox')).toBeVisible();
  } },
  failed: { page: '/adventure', async go(page) {
    await expect(response(page).getByText(FAILED)).toBeVisible();
    await turn(page, '继续向前');
  } },
  companion: { page: '/adventure', async go(page) {
    await expect(page.getByTestId('adventure-companion')).toContainText('小满');
    await canChoose(page);
    await turn(page);
  } },
  running: { page: '/adventure', async go(page) {
    await expect(story(page).getByText('模拟慢回复', { exact: true })).toHaveCount(1);
    await expect(words(page)).toBeDisabled();
    await page.getByRole('button', { name: /停止/ }).click();
    await turn(page, '继续向前');
  } },
};

test('every state opens its page for a browser that has never been here, and the game goes on from it', { skip }, async (suite) => {
  assert.deepEqual(Object.keys(STEPS).sort(), STATES.map(({ id }) => id).sort());
  for (const { id } of STATES) await suite.test(id, async (each) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    page.setDefaultTimeout(15_000);
    try {
      const jump = page.waitForResponse((answer) => answer.url().includes(`/__local/go/${id}`));
      const started = performance.now();
      await page.goto(`${web}/__local/go/${id}`);
      await (await jump).finished();
      await page.waitForURL((url) => url.pathname === STEPS[id]!.page && !url.search.includes('__state'));
      each.diagnostic(`page after ${Math.round(performance.now() - started)} ms`);
      await expect(page.locator('body')).not.toHaveText('');
      if (process.env.ANIFY_STATES_SCREENSHOTS) await page.waitForTimeout(1500).then(() => page.screenshot({ path: `${process.env.ANIFY_STATES_SCREENSHOTS}/${id}.png` }));
      await STEPS[id]!.go(page);
    } catch (error) {
      await page.screenshot({ path: `${tmpdir()}/anify-state-${id}.png` });
      throw error;
    } finally {
      await page.close();
    }
  });
});

test('a won battle and a quest bring a level that teaches a skill, and the next battle uses it', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  page.setDefaultTimeout(15_000);
  await page.goto(`${web}/__local/go/adventure`);
  await canChoose(page);
  const ready = (action: string) => page.locator(`[data-testid=battle-action-${action}]:not(.pointer-events-none)`);
  const fight = async () => {
    await words(page).fill('战斗');
    await words(page).press('Enter');
    await page.waitForURL(`${web}/battle*`);
  };
  /** What Engine answers to the attack or skill that a tap sends. */
  const answer = async (tap: () => Promise<void>) => {
    const response = page.waitForResponse((sent) => /battle\.(attack|skill)/.test(sent.request().postData() ?? ''));
    await tap();
    return (await response).text();
  };
  const tapEnemy = async () => {
    const name = page.getByTestId('battle-enemy-status');
    await expect(name).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
    const { x, y, width, height } = (await name.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
  };
  await fight();
  await ready('attack').click();
  let told = await answer(tapEnemy);
  // The enemy stays chosen, so every further attack is one tap.
  while (!told.includes('战斗胜利')) told = await answer(() => ready('attack').click());
  await page.getByTestId('battle-return-adventure').click();
  await expect(choices(page).first()).toBeEnabled();
  // Together with the won battles, the reward of the quest is enough for the next level.
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-clipboard-list').click();
  await page.getByTestId('tasks-panel').getByRole('button', { name: '领取' }).click();
  await expect(page.getByTestId('tasks-panel').getByRole('button', { name: '领取' })).toHaveCount(0);
  // The panel closes with a tap beside it.
  await page.mouse.click(5, 5);
  await expect(page.getByTestId('tasks-panel')).toHaveCount(0);
  const level = page.getByTestId('adventure-level-gain');
  await expect(level).toBeInViewport({ ratio: 0.9 });
  await expect(level).toContainText('学会技能：灯焰');
  await fight();
  await ready('skill').click();
  await page.getByRole('button', { name: /灯焰/ }).click();
  assert.match(await answer(tapEnemy), /灯焰对雾狼造成 \d+ 点伤害/);
  await page.close();
});

test('the opening also shows beside the panel of a wide screen, where the page starts once more in a frame', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'zh-CN' });
  await page.goto(`${web}/__local/go/prologue`);
  await expect(page.frameLocator('iframe[name=anify-page]').getByText('1 / 2', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.close();
});

test('a jump replaces what was played, keeps the browser signed in, and is told as the current state', { skip }, async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${web}/__local/go/adventure`);
  await canChoose(page);
  const before = await story(page).count();
  await turn(page, '给我金币');
  await page.goto(`${web}/__local/go/adventure`);
  await canChoose(page);
  expect(await story(page).count()).toBe(before);
  const { current } = await (await fetch(`${web}/__local/states`)).json() as { current: string };
  assert.equal(current, 'adventure');
  assert.equal((await fetch(`${web}/__local/go/nowhere`)).status, 404);
  await page.close();
});

test('two sets of data that start together share one build, and the second takes over when the first is killed', { skip }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'anify-states-'));
  const processes = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n')
    .map((line) => /^ *(\d+) +(\d+) (.*)$/.exec(line)).filter((found) => found !== null).map(([, pid, parent, command]) => ({ pid: Number(pid), parent: Number(parent), command: command! }));
  const builders = () => processes().filter(({ parent, command }) => parent === process.pid && command.includes('states.ts') && command.includes(folder));
  /** Only the one whose turn it is has started services. */
  const building = () => { const all = processes(); return builders().filter(({ pid }) => all.some(({ parent }) => parent === pid)); };
  const log = () => readdirSync(join(folder, 'states')).filter((name) => name.endsWith('.log')).map((name) => readFileSync(join(folder, 'states', name), 'utf8')).join('');
  /** One may have ended by itself since it was listed. */
  const kill = (pids: number[]) => { for (const pid of pids) try { process.kill(pid, 'SIGKILL'); } catch { /* It has ended. */ } };
  const sets = await Promise.all([10, 20].map(async (offset, index) => {
    const context = createContext(PORT + offset, join(folder, String(index)));
    const services = await startLocal(context, () => undefined, false);
    return { services, states: createStates(context, services.restart) };
  }));
  try {
    const jumps = Promise.all(sets.map(({ states }) => states.jump('battle')));
    const copies = () => readdirSync(join(folder, 'states'), { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('work-'));
    const has = (id: string) => copies().some(({ name }) => existsSync(join(folder, 'states', name, id)));
    await expect.poll(() => has('home'), { timeout: 60_000 }).toBe(true);
    assert.equal(builders().length, 2);
    const [first, ...others] = building();
    assert.deepEqual(others, []);
    assert.equal(has('battle'), false);
    const [killed, ...services] = withDescendants(first!.pid);
    kill([killed!]);
    // Its services outlive it, so the second one starts beside them.
    try { await expect.poll(() => building().length, { timeout: 60_000 }).toBe(1); } finally { kill(services); }
    assert.deepEqual(await jumps, ['/battle?__state=battle', '/battle?__state=battle']);
    assert.equal(copies().length, 1);
    assert.doesNotMatch(log(), /is not in worlds\//, 'no start may look at dev before it is filled');
  } catch (error) {
    console.error(log());
    throw error;
  } finally {
    kill(builders().flatMap(({ pid }) => withDescendants(pid)));
    await Promise.all(sets.map(({ services }) => services.close()));
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
});
