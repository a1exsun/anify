import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import { AdventureBackend } from './fixtures/adventureEntryMock';
import { EngineFixture } from './fixtures/engineFixture';

// Both messages over a running adventure of reality, with a real Engine list. Every press and scroll is a pointer at a coordinate.
test.use({
  serviceWorkers: 'block',
  launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] },
});

const A = 'fixture-user-a';
const LIST = '/player/media-bookmarks';
const RUNS = '/codex/v1/runs';
const SMALL = { width: 320, height: 568 };
const DESKTOP = { width: 1280, height: 720 };
const TEXT = {
  en: { explanation: 'This image or video was changed on another page or device. You now see what is really saved.', error: 'Request failed', closeError: 'Dismiss request error' },
  zh: { explanation: '这个图片或视频的收藏状态已在其他页面或设备上改变，现在显示的是实际状态。', error: '请求失败', closeError: '关闭错误提示' },
} as const;
type Language = keyof typeof TEXT;

let engine: EngineFixture;
let backend: AdventureBackend;
let served: BrowserContext;

async function start(context: BrowserContext) {
  engine = await EngineFixture.start();
  backend = new AdventureBackend(engine);
  served = context;
  await backend.install(context, A);
}

async function stop() {
  backend?.assertIsolated();
  // The page keeps reading its save and media, and those requests still need the Engine.
  await served?.unrouteAll({ behavior: 'wait' });
  await engine?.stop();
}

test.beforeEach(({ context }) => start(context));
test.afterEach(stop);

const listed = async () => ((await engine.request(A, 'GET', `/api/v1${LIST}`, null)).json as { items: Array<{ taskId: string }> }).items.map(({ taskId }) => taskId);
const posts = () => backend.requests.filter(({ method }) => method === 'POST').map(({ path, body }) => `${path} ${String(body?.input ?? body?.saved ?? '')}`.trim());
const parts = (page: Page, language: Language) => ({
  save: page.getByTestId('adventure-media-bookmark'),
  explanation: page.getByTestId('adventure-refusal-notice'),
  closeExplanation: page.getByTestId('adventure-refusal-dismiss'),
  error: page.getByTestId('global-request-error'),
  closeError: page.getByRole('button', { name: TEXT[language].closeError }),
});

/** The save is committed but its answer is lost, no list can be read, another device removes the item, and the player tries again. */
async function showBoth(page: Page, language: Language, size: { width: number; height: number }) {
  const { sourceSessionId, taskId } = await engine.completeMedia(A, 'image');
  engine.saveLanguage = language;
  await page.addInitScript((value) => localStorage.setItem('anify-settings', JSON.stringify({ version: 0, state: {
    display: { theme: 'light', language: value, showFPS: false, homeSceneParallaxEnabled: true },
  } })), language);
  await page.setViewportSize(size);
  await page.goto('/adventure');
  const on = parts(page, language);
  await expect(on.save).toHaveAttribute('aria-pressed', 'false');
  await expect(on.save).toBeEnabled();
  await expect(page.getByRole('button', { name: language === 'zh' ? '将图片设为聊天背景' : 'Set image as chat background' })).toBeVisible();
  let unreadable = true;
  const failReads = () => backend.faults.set(`GET ${LIST}`, async (route, commit) => {
    if (!unreadable) return commit();
    failReads();
    await route.fulfill({ status: 500, json: { error: 'list_failed' } });
  });
  failReads();
  backend.faults.set(`POST ${LIST}`, async (route, commit) => { await commit(); await route.fulfill({ status: 500, json: { error: 'answer_lost' } }); });
  await on.save.click();
  await expect(on.error).toContainText('HTTP 500');
  await expect(on.save).toBeEnabled();
  expect(await listed()).toEqual([taskId]);
  expect((await engine.request(A, 'POST', `/api/v1${LIST}`, { active: null, sourceSessionId, taskId, saved: false }, 'other-device')).status).toBe(200);
  unreadable = false;
  // The first error may already lie over the button, so the player closes nothing and uses the keyboard here.
  await on.save.press('Enter');
  await expect(on.explanation).toContainText(TEXT[language].explanation);
  await expect(on.error).toContainText(TEXT[language].error);
  await expect(on.save).toBeEnabled();
  expect(await listed()).toEqual([]);
  const [first, second, ...more] = backend.posts(LIST);
  expect(more).toEqual([]);
  expect([second.key, second.body]).toEqual([first.key, first.body]);
  return { ...on, taskId };
}

const middle = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!;
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
};

/** What a press on each of 55 points of `target` would hit. */
const hits = (target: Locator) => target.evaluate((element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  const found: Record<string, number> = {};
  for (let column = 0; column < 11; column += 1) for (let row = 0; row < 5; row += 1) {
    const top = document.elementFromPoint(x + width * (column + 0.5) / 11, y + height * (row + 0.5) / 5);
    const name = element.contains(top) ? 'itself'
      : top?.closest('[data-testid="adventure-refusal-notice"]') ? 'explanation'
      : top?.querySelector('[data-testid="global-request-error"]') || top?.closest('[data-testid="global-request-error"]') ? 'error' : 'page';
    found[name] = (found[name] ?? 0) + 1;
  }
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), of55: found };
});

/** The wheel over the middle of the page, until the messages can move no further. */
const scroll = async (page: Page, { width, height }: { width: number; height: number }, by: number) => {
  await page.mouse.move(width / 2, height / 2);
  for (let turn = 0; turn < 8; turn += 1) await page.mouse.wheel(0, by / 8);
  await expect.poll(() => page.locator('.notice-frame').evaluate(({ scrollTop, scrollHeight, clientHeight }, down) => (
    down ? scrollHeight - clientHeight - scrollTop : scrollTop), by > 0)).toBeLessThan(1);
};

// A small phone leaves the least room for the page, and the two languages break the messages into different lines.
for (const language of ['en', 'zh'] as const) for (const action of ['save', 'Three'] as const) {
  test(`320x568 ${language}: every button can be reached while both messages are open, and ${action} works`, async ({ page }) => {
    const on = await showBoth(page, language, SMALL);
    const choice = (name: string) => page.getByRole('button', { name, exact: true });
    await scroll(page, SMALL, 1200);
    for (const button of [on.save, choice('One'), choice('Two'), choice('Three')]) {
      expect((await hits(button)).of55.itself ?? 0, 'the whole button').toBeGreaterThanOrEqual(50);
    }
    const before = posts();
    const at = await middle(action === 'save' ? on.save : choice(action));
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => posts().slice(before.length)).toEqual([action === 'save' ? `${LIST} true` : `${RUNS} ${action}`]);
    await expect.poll(listed).toEqual(action === 'save' ? [on.taskId] : []);
    // Acting again answers the explanation; the other message stays until the player closes it.
    await expect(on.explanation).toHaveCount(0);
    await scroll(page, SMALL, -1200);
    await expect(on.error).toHaveCount(1);
    const close = await middle(on.closeError);
    await page.mouse.click(close.x, close.y);
    await expect(on.error).toHaveCount(0);
    expect(posts()).toHaveLength(before.length + 1);
  });
}

// Two quick presses, each where a close button was before the first one. Nothing of the page may answer.
for (const [first, second, pause] of [
  ['explanation', 'error', 300], ['explanation', 'explanation', 0], ['explanation', 'explanation', 300], ['error', 'error', 300],
] as const) {
  test(`320x568 en: pressing close of the ${first} and then of the ${second} ${pause}ms later does only that`, async ({ page: firstPage, browser }) => {
    let page = firstPage;
    const press = async () => {
      const on = await showBoth(page, 'en', SMALL);
      const places = { explanation: await middle(on.closeExplanation), error: await middle(on.closeError) };
      const before = posts();
      const url = page.url();
      const clicks = await page.evaluateHandle(() => {
        const times: number[] = [];
        window.addEventListener('click', ({ timeStamp }) => times.push(timeStamp), true);
        return times;
      });
      await page.mouse.click(places[first].x, places[first].y);
      await page.waitForTimeout(pause);
      await page.mouse.click(places[second].x, places[second].y);
      const times = await clicks.jsonValue();
      expect(times, 'both presses reach the page').toHaveLength(2);
      return { on, before, url, gap: Math.round(times[1] - times[0]) };
    };
    // A closed message keeps its place for 0.6s. A second press after that tests something else, so it starts over from nothing.
    let pressed = await press();
    const gaps = [pressed.gap];
    while (pressed.gap > 600 && gaps.length < 3) {
      await stop();
      await page.close();
      page = await (await browser.newContext()).newPage();
      await start(page.context());
      pressed = await press();
      gaps.push(pressed.gap);
    }
    expect(pressed.gap, `机器太慢，未能在 0.6 秒内点第二下；三次实测间隔（毫秒）：${gaps.join('、')}`).toBeLessThanOrEqual(600);
    const { on, before, url } = pressed;
    // A message closed by the second press needs 0.6s to leave, and only then can it be told from one that stays.
    await page.waitForTimeout(800);
    const open = { explanation: await on.explanation.count(), error: await on.error.count() };
    expect(open, 'the other message is only closed by its own button').toEqual({
      explanation: [first, second].includes('explanation') ? 0 : 1, error: [first, second].includes('error') ? 0 : 1,
    });
    expect(posts()).toEqual(before);
    expect(page.url()).toBe(url);
    await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
    await expect(page.getByTestId('map-panel')).toHaveCount(0);
    await expect(page.getByTestId('adventure-history')).toBeVisible();
    await expect(on.save).toHaveAttribute('aria-pressed', 'false');
    expect(await listed()).toEqual([]);
  });
}

for (const [language, size] of [['en', SMALL], ['zh', SMALL], ['en', DESKTOP]] as const) {
  test(`${size.width}x${size.height} ${language}: both messages are whole at first, a closed last one leaves nothing in the way, and a new reason comes into view`, async ({ page }) => {
    const on = await showBoth(page, language, size);
    const [upper, lower] = [(await on.explanation.boundingBox())!, (await on.error.boundingBox())!];
    expect(upper.x).toBeGreaterThanOrEqual(0);
    expect(Math.abs(upper.x * 2 + upper.width - size.width)).toBeLessThan(2);
    expect(lower.y).toBeGreaterThanOrEqual(upper.y + upper.height);
    expect(lower.y + lower.height).toBeLessThanOrEqual(size.height);
    // The story opens at its start; from its end the wheel moves only the messages.
    await page.getByTestId('adventure-history').evaluate((element) => { element.scrollTop = element.scrollHeight; });
    const place = await hits(on.save);
    await scroll(page, size, 1200);
    const { of55: _, ...still } = await hits(on.save);
    expect(place, 'the page itself stays where it is').toMatchObject(still);
    const away = (await on.error.boundingBox())!;
    expect(Math.round(away.y + away.height), 'an edge still tells that a message is open').toBe(12);

    // The Shell refuses the choice; the reason must not stay above the window.
    const { x, y } = await middle(page.getByRole('button', { name: 'Two', exact: true }));
    backend.faults.set(`POST ${RUNS}`, (route) => route.fulfill({ status: 429, json: { error: 'active_run_limit' } }));
    await page.mouse.click(x, y);
    await expect(on.explanation).toContainText(language === 'en' ? 'Your last action did not take effect' : '刚才的操作没有生效');
    await expect.poll(async () => (await on.explanation.boundingBox())!.y).toBe(upper.y);

    for (const button of [on.closeError, on.closeExplanation]) {
      const at = await middle(button);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(200);
      await page.mouse.click(at.x, at.y);
      await expect(button).toHaveCount(0);
    }
    await expect(page.getByTestId('game-overlay-panel')).toHaveCount(0);
    await expect(page.getByTestId('map-panel')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe('/adventure');
    const before = posts();
    expect((await hits(on.save)).of55.itself).toBeGreaterThanOrEqual(50);
    await page.mouse.click(x, y);
    await expect.poll(() => posts().slice(before.length)).toEqual([`${RUNS} Two`]);
    await expect(page.getByText('Nobody opens anthromyth.')).toBeVisible();
  });
}
