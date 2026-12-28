import { expect, type Page } from '@playwright/test';

import { clickEnemy } from '../../e2e/fixtures/battle.ts';

export const path = (pathname: string) => (url: URL) => url.pathname === pathname;
const FAILED = /AI (服务|响应).*(请重试|已取消)/;

/** The scene shows one code for several causes. This names what its page reported, without names, ids or addresses. */
function sceneError(line: string) {
  const pipeline = /^PAGE PIPELINE_FAILED (render|compute) /.exec(line);
  if (pipeline) return `${pipeline[1]} pipeline ${line.includes('Instance dropped') ? 'lost with the WebGPU connection' : 'rejected'}`;
  if (line.startsWith('PAGE DEVICE_LOST ')) return 'device lost';
  const stop = /^UE_RUN ERROR .*"stop":"(browser|gpu|device|site|file)"/.exec(line);
  return stop ? `stopped for the ${stop[1]}` : null;
}

/** What a player does and sees, the same on Preview and on this machine. */
export function createPlayer(page: Page, { ownAi = false } = {}) {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const menu = (name: string) => page.locator('.home-container').getByText(name, { exact: true }).locator('xpath=..');
  const panel = () => page.getByTestId('game-overlay-panel');
  const story = () => page.getByTestId('adventure-message');
  const response = () => page.getByTestId('adventure-response');
  const choices = () => page.getByTestId(/^adventure-choice-/);
  const words = () => page.getByTestId('adventure-chat-input').locator('input');

  async function signIn(email: string, password: string) {
    await page.goto('/login');
    await button('中文').click();
    await page.getByLabel('邮箱', { exact: true }).fill(email);
    await page.getByLabel('密码', { exact: true }).fill(password);
    await page.locator('form button[type=submit]').click();
  }

  /** Also from the choice of a language, which comes first for a save that never had one. */
  async function createSave() {
    const name = page.locator('form input');
    const chinese = button(/中文/);
    await expect(name.or(chinese)).toBeVisible();
    if (await chinese.isVisible()) {
      await chinese.click();
      await button('确认').click();
    }
    await name.fill('旅人');
    await page.locator('form button[type=submit]').click();
    await page.waitForURL(path('/'));
    await expect(page.locator('#dock-explore')).toBeVisible();
  }

  async function resetSave() {
    await page.goto('/settings');
    await button(/开发/).click();
    await button('重置世界').click();
    await button('确认').click();
    await page.waitForURL(path('/landing'));
  }

  async function signOut() {
    await page.goto('/settings');
    await button('登出').click();
    await page.waitForURL(path('/login'));
    // The address changes before the page is loaded anew.
    await expect(button('中文')).toBeVisible();
  }

  /** Says something in the open chat of the home page and returns the answer, which has to be a fixed one. */
  async function chat(line: string) {
    const input = page.locator('#anify-chat-message');
    const replies = page.locator('p.text-slate-900');
    await expect(input).toBeEnabled();
    const before = await replies.count();
    await input.fill(line);
    await input.press('Enter');
    await expect.poll(() => replies.count()).toBeGreaterThan(before);
    await expect(input).toBeEnabled();
    await expect(page.getByText(/^AI .*(请重试|已取消)/)).toHaveCount(0);
    await expect(replies.last()).toContainText('调试回复：');
    return replies.last();
  }

  async function apartment(open: () => Promise<unknown>, timeout?: number) {
    const errors = new Set<string>();
    page.on('console', (message) => {
      const error = sceneError(message.text());
      if (error) errors.add(error);
    });
    await open();
    const failure = page.getByTestId('explore-ue-failed');
    await expect(page.locator('[data-testid=explore-ue][data-state=playable]').or(failure)).toBeVisible({ timeout });
    expect(await failure.count() ? [await failure.getAttribute('data-code'), ...errors].join(', ') : 'playable').toBe('playable');
  }

  /** Looks at every picture before the prologue, however many its world has. */
  async function watchOpening() {
    await page.waitForURL(path('/intro'));
    const count = Number((await page.getByText(/^1 \/ \d+$/).innerText()).split(' / ')[1]);
    for (let picture = 1; picture <= count; picture++) await page.getByRole('img', { name: `Anify 开场 ${picture}`, exact: true }).click();
    await page.waitForURL(path('/adventure'));
    await canChoose();
  }

  async function canChoose() {
    await expect(choices()).toHaveCount(3);
    await expect(choices().first()).toBeEnabled();
    await expect(page.getByTestId('adventure-start-error')).toHaveCount(0);
  }

  /** Says something, or takes the first choice. The player's line appears once the run is accepted. */
  async function act(said?: string) {
    // Here the own AI of the player gives the same replies as debug mode.
    await expect(page.getByTestId('debug-mode-badge')).toBeVisible({ visible: !ownAi });
    const before = await story().count();
    if (said) {
      await words().fill(said);
      await words().press('Enter');
    } else await choices().first().click();
    await expect.poll(() => story().count()).toBeGreaterThan(before);
  }

  /** The check and the story follow the player's line, and three choices come back. */
  async function answered(timeout?: number) {
    await expect(response().getByText('D20', { exact: false })).toBeVisible({ timeout });
    await expect(response().getByText(FAILED)).toHaveCount(0);
    await expect(response().getByText('调试回复：', { exact: false })).toBeVisible();
    await canChoose();
  }

  async function turn(said?: string) {
    await act(said);
    await answered();
  }

  async function openPanel(name: string) {
    await page.getByTestId('game-top-nav-root').getByRole('button', { name, exact: true }).click();
    await expect(panel()).toBeVisible();
  }

  async function closePanel() {
    await panel().getByRole('button', { name: '关闭', exact: true }).click();
    await expect(panel()).toHaveCount(0);
  }

  async function acceptQuest() {
    await openPanel('任务');
    const accept = panel().getByRole('button', { name: '领取', exact: true });
    await expect(accept.last()).toBeVisible();
    // The newest offer comes last.
    const offers = await accept.count();
    await accept.last().click();
    await expect(accept).toHaveCount(offers - 1);
    await expect(panel().getByText('进行中', { exact: true }).first()).toBeVisible();
    await closePanel();
  }

  async function openActions() {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await expect(page.getByTestId('adventure-quick-actions')).toBeVisible();
  }

  /** Asks for a picture or a video of the story and waits until its card plays or shows it. */
  async function remember(kind: 'image' | 'video') {
    await openActions();
    await page.getByTestId(kind === 'image' ? 'adventure-summary-button' : 'adventure-video-button').click();
    const card = response().locator(kind === 'image' ? 'button img' : 'button video').last();
    await expect(card).toBeVisible({ timeout: 45_000 });
    // It loads when it comes near the screen.
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.evaluate((element) => element instanceof HTMLVideoElement ? element.videoWidth : (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await canChoose();
  }

  async function winBattle() {
    await page.waitForURL(path('/battle'));
    const hint = page.getByTestId('battle-target-hint');
    // Pressing it does nothing while a round is played.
    const attack = page.locator('[data-testid=battle-action-attack]:not(.pointer-events-none)');
    await attack.click();
    await expect(hint).toBeVisible();
    await clickEnemy(page);
    await expect(hint).toHaveCount(0);
    // The enemy stays selected, so every further round is one press.
    const victory = page.getByTestId('battle-victory');
    while (true) {
      await expect(attack).toHaveCount(0);
      await expect(attack.or(victory)).toBeVisible();
      if (await victory.isVisible()) break;
      await attack.click();
    }
    await expect(victory).toContainText(/获得 [1-9]\d* 经验、[1-9]\d* 金币/);
    await victory.getByTestId('battle-return-adventure').click();
    await page.waitForURL(path('/adventure'));
    // The story waits for the player, who gets one way on.
    await expect(choices()).toHaveText(['继续前进']);
    await expect(choices()).toBeEnabled();
  }

  return {
    page, button, menu, panel, story, response, choices, words, signIn, createSave, resetSave, signOut, chat, apartment,
    watchOpening, canChoose, act, answered, turn, openPanel, closePanel, acceptQuest, openActions, remember, winBattle,
    /** The failure is told in the story, and the player may speak again. */
    async failed() {
      await expect(response().getByText(FAILED)).toBeVisible();
      await expect(words()).toBeEnabled();
    },
  };
}

export type Player = ReturnType<typeof createPlayer>;
