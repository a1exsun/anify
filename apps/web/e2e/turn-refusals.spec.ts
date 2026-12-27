import { expect, test, type Page, type Route } from '@playwright/test';

import { runsOf, storeSettings } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { Shell, type ShellRun } from './fixtures/shell';
import { e2eWorld } from './fixtures/world';

type Place = 'home' | 'team' | 'story' | 'picture';

const words = '我们从桥上走';
const input = (page: Page) => page.getByRole('textbox');
const answers = (run: ShellRun) => { run.text = 'Lynn: 好。'; };
const timesOut = (run: ShellRun) => { run.error = 'RUN_TIMEOUT'; };

async function open(page: Page, place: Place, play: (run: ShellRun) => void) {
  await storeSettings(page, { display: { language: 'zh' } });
  await page.addInitScript(() => localStorage.setItem('anify-home-chat-mode', 'text'));
  const shell = new Shell(createBaseSave({ language: 'zh' }), play);
  await shell.install(page);
  await page.goto(place === 'home' ? '/' : '/adventure');
  await show(page, place);
  return shell;
}

async function show(page: Page, place: Place) {
  if (place === 'team') await page.getByText('队伍聊天', { exact: true }).locator('..').click();
}

async function send(page: Page, place: Place) {
  if (place === 'picture') {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    return page.getByTestId('adventure-summary-button').click();
  }
  await input(page).fill(words);
  await input(page).press('Enter');
}

const refusals = [
  [503, { error: 'Run could not be queued.', code: 'RUN_ENQUEUE_FAILED' }, '服务器暂时不可用。'],
  [413, { error: 'input must not exceed 32768 UTF-8 bytes.' }, '这段文字太长，没有发送。请缩短后再试。'],
  [429, { error: 'Capacity.', code: 'RUN_CAPACITY_REACHED' }, /另一条回复、图片或视频还在进行/u],
] as const;

for (const place of ['home', 'team', 'story'] as const) {
  test(`${place}: each refused turn is explained in the language of the player and leaves the typed words, which can be sent once more`, async ({ page }) => {
    const shell = await open(page, place, answers);
    for (const [status, json, reason] of refusals) {
      shell.refuse = (route) => route.fulfill({ status, json });
      await send(page, place);
      await expect(page.getByText(reason).first()).toBeVisible();
      await expect(page.getByText(json.error)).toHaveCount(0);
      await expect(input(page)).toHaveValue(words);
    }
    await input(page).press('Enter');
    await expect(page.getByText(/好。$/u)).toBeVisible();
    await expect(input(page)).toHaveValue('');
  });
}

test('picture: a refused turn is explained in the language of the player and leaves the button usable', async ({ page }) => {
  const shell = await open(page, 'picture', answers);
  const [[status, json, reason]] = refusals;
  shell.refuse = (route) => route.fulfill({ status, json });
  await send(page, 'picture');
  await expect(page.getByRole('alert').filter({ hasText: reason })).toBeVisible();
  await expect(page.getByText(json.error)).toHaveCount(0);
  await expect(page.getByTestId('adventure-summary-button')).toBeEnabled();
  await expect(page.getByTestId(/^adventure-media-(wait|pending)-/u)).toHaveCount(0);
});

test('Enter that ends the spelling of a word does not send the unfinished text', async ({ page }) => {
  const runs = runsOf(page);
  await open(page, 'home', answers);
  await input(page).fill("wo'men");
  await input(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await send(page, 'home');
  await expect(page.getByText(/好。$/u)).toBeVisible();
  expect(runs.map((run) => run.input)).toEqual([words]);
});

for (const place of ['home', 'story'] as const) {
  test(`${place}: a cancelled turn is called cancelled, also after a reload`, async ({ page }) => {
    await open(page, place, (run) => { run.cancelled = true; });
    await send(page, place);
    await expect(page.getByText('AI 响应已取消。')).toBeVisible();
    await page.reload();
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText('AI 响应已取消。')).toBeVisible();
    await expect(input(page)).toBeEnabled();
  });
}

test('home: an answer whose stream never opens still arrives, and its turn starts with a token that lasts until its end', async ({ page }) => {
  await page.route((url) => url.pathname === '/src/lib/auth/current-user.ts', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/async getIdToken\s*\(\) \{/u, "async getIdToken(renew) { if (!renew) return 'ends-soon';") });
  });
  await open(page, 'home', answers);
  const post = page.waitForRequest('**/api/codex/v1/runs');
  await page.route('**/api/codex/v1/runs/*/events', (route) => route.fulfill({ status: 503, body: '' }));
  await send(page, 'home');
  expect((await post).headers().authorization).toBe('Bearer local-e2e-token');
  await expect(page.getByText(/好。$/u)).toBeVisible();
});

test('team: a failed turn says so, also after a reload', async ({ page }) => {
  await open(page, 'team', timesOut);
  await send(page, 'team');
  await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
  await page.reload();
  await show(page, 'team');
  await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
});

test('picture: a failed turn is explained without its code', async ({ page }) => {
  await open(page, 'picture', timesOut);
  await send(page, 'picture');
  await expect(page.getByRole('alert')).toHaveText('AI 响应超时，请重试。');
});

for (const place of ['team', 'story'] as const) {
  test(`${place}: a turn that meets another one is not blamed on the connection`, async ({ page }) => {
    await open(page, place, answers);
    await send(page, place);
    await expect(page.getByText(/好。$/u)).toBeVisible();
    await page.route('**/api/codex/v1/runs', route => route.fulfill({ status: 409, json: { code: 'THREAD_RUN_ACTIVE', runId: 'run-1', status: 'running' } }));
    if (place === 'story') {
      await page.getByTestId('adventure-choice-0').click();
      await expect(page.getByText(/这次输入没有发送/u)).toBeVisible();
      await expect(input(page)).toBeEnabled();
      await expect(input(page), 'the words of a choice').toHaveValue('');
    }
    const refused = page.waitForResponse('**/api/codex/v1/runs');
    await send(page, place);
    await refused;
    await expect(page.getByText(/这次输入没有发送/u)).toBeVisible();
    await expect(page.getByText('无法连接到服务器。')).toHaveCount(0);
    await expect(input(page)).toHaveValue(words);
  });
}

for (const place of ['home', 'team', 'story'] as const) {
  test(`${place}: a reload that cannot learn how the last turn ended says so and lets the player go on`, async ({ page }) => {
    await open(page, place, timesOut);
    await send(page, place);
    await expect(page.getByText('AI 响应超时，请重试。')).toBeVisible();
    await page.route(/\/v1\/runs\/run-\d+$/u, (route) => route.fulfill({ status: 503, json: { error: 'The registry is asleep.' } }));
    await page.reload();
    await show(page, place);
    await expect(page.getByText('服务器暂时不可用。')).toBeVisible();
    await expect(page.getByText(words)).toBeVisible();
    await expect(input(page)).toBeEnabled();
  });
}

test('story: the input waits for a world that could not be read, and a retry opens it again', async ({ page }) => {
  let away = true;
  const shell = new Shell(createBaseSave({ language: 'zh' }), answers);
  await storeSettings(page, { display: { language: 'zh' } });
  await shell.install(page);
  await page.route('**/api/v1/worlds/*/metadata*', (route) => away ? route.abort() : route.fallback());
  await page.goto('/adventure');
  const retry = page.getByTestId('global-request-error').getByRole('button', { name: '重试', exact: true });
  await expect(retry).toBeVisible();
  await expect(input(page)).toBeDisabled();
  away = false;
  await retry.click();
  await send(page, 'story');
  await expect(page.getByText(/好。$/u)).toBeVisible();
});

test('home: a refusal is shown over the retry of a world, which comes back once it is closed, and both leave when a world is read', async ({ page }) => {
  const refuse = (route: Route) => route.fulfill({ status: 413, json: { error: 'input must not exceed 32768 UTF-8 bytes.' } });
  const shell = new Shell(createBaseSave({ language: 'zh' }), answers);
  await storeSettings(page, { display: { language: 'zh' } });
  await page.addInitScript(() => localStorage.setItem('anify-home-chat-mode', 'text'));
  await shell.install(page);
  // The save is in another world. It cannot be read, but the home page has its own and can send.
  await page.route('**/api/v1/worlds/home/metadata*', (route) => route.fulfill({ json: { ...e2eWorld, isHome: true, world: { ...e2eWorld.world, id: 'home-world' } } }));
  let away = true;
  await page.route('**/api/v1/worlds/e2e-world/metadata*', (route) => away ? route.abort() : route.fallback());
  await page.goto('/');
  await expect(input(page)).toBeEnabled();
  await page.evaluate(() => history.pushState({}, '', '/adventure'));
  const notice = page.getByTestId('global-request-error');
  const retry = notice.getByRole('button', { name: '重试', exact: true });
  const reason = notice.getByText('这段文字太长，没有发送。请缩短后再试。');
  await expect(retry).toBeVisible();
  await page.goBack();
  shell.refuse = refuse;
  await send(page, 'home');
  await expect(reason).toBeVisible();
  await expect(retry).toHaveCount(0);
  // A second press at the same place must not close the retry too.
  await notice.getByRole('button', { name: '关闭错误提示' }).dblclick();
  await expect(reason).toHaveCount(0);
  await expect(retry).toBeVisible();

  shell.refuse = refuse;
  await send(page, 'home');
  await expect(reason).toBeVisible();
  // The settings read no world, so the reason stays there. The adventure reads its world once more.
  await page.evaluate(() => history.pushState({}, '', '/settings'));
  await expect(page).toHaveURL(/\/settings$/u);
  await expect(input(page)).toHaveCount(0);
  await expect(reason).toBeVisible();
  away = false;
  await page.evaluate(() => history.pushState({}, '', '/adventure'));
  await expect(notice).toHaveCount(0);
});
