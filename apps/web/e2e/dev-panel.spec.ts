import { expect, test, type Page } from '@playwright/test';

import type {} from '../src/dev/anify';
import { installAccounts } from '../tests/explore-ue-build/accounts';
import { installGameApiMock } from './fixtures/gameApiMock';
import { installLocalGateway, useRealAccounts } from './fixtures/local';
import { runsOf, storeLanguage, storeSettings } from './fixtures/page';
import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

const PHONE = { width: 390, height: 844 };
const handle = (page: Page) => page.getByTestId('dev-panel-open');
const panel = (page: Page) => page.getByTestId('dev-panel');
const prologue = () => createBaseSave({ language: 'zh', adventure: createAdventureSession({ campaignZero: true, turnCount: 3, choices: ['前进', '观察', '等待'] }) });

test('a development server without the local gateway has no debug tools', async ({ page }) => {
  await installGameApiMock(page);
  const asked = page.waitForResponse('**/__local/**');
  await page.goto('/me');
  await asked;
  // With tools the page would load them now.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('button:visible, a:visible').first()).toBeVisible();
  await expect(handle(page)).toHaveCount(0);
  await expect(page.getByTestId('debug-mode-badge')).toHaveCount(0);
  expect(await page.evaluate(() => '__anify' in window)).toBe(false);
});

test('on a phone the panel tells what happens, and the same is in window.__anify', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await storeLanguage(page, 'zh');
  await installLocalGateway(page, { current: 'prologue' });
  await installGameApiMock(page, { initialSave: prologue() });
  await page.goto('/adventure');
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();
  await handle(page).click();
  for (const [fact, value] of [['page', '/adventure'], ['state', 'prologue'], ['world', 'e2e-world'], ['area', 'forest'], ['phase', 'adventure.await_choice'], ['prologueStep', '2'], ['revision', '1'], ['fps', '没有']]) {
    await expect(page.getByTestId(`dev-${fact}`)).toContainText(value);
  }
  // Every event once, although the panel asks again and again.
  await expect(page.getByTestId('dev-calls').locator('li')).toHaveText([/anify_gm_commit · 133 ms/, /anify_begin_operation · 41 ms/, /anify-gm · 2210 ms/]);
  await expect(page.getByTestId('dev-errors')).toContainText('The world is not published.');
  await page.waitForResponse('**/__local/events?after=4');
  await expect(page.getByTestId('dev-calls').locator('li')).toHaveCount(3);
  expect(await page.evaluate(() => window.__anify!.read())).toMatchObject({
    state: 'prologue', world: 'e2e-world', phase: 'adventure.await_choice', prologueStep: 2, fps: null, canSend: true,
    calls: [{ name: 'anify-gm' }, { name: 'anify_begin_operation', ms: 41 }, { name: 'anify_gm_commit', ok: false }],
    errors: [{ name: 'anify_gm_commit', detail: 'STALE_REVISION' }, { name: 'engine' }],
  });

  await page.evaluate(() => void Promise.reject(new Error('Broken on purpose.')));
  await expect(page.getByTestId('dev-errors').locator('li').first()).toContainText('Broken on purpose.');
  await page.getByTestId('dev-panel-close').click();
  await expect(panel(page)).toHaveCount(0);
});

test('one press goes to a state, back to it, or to a new player', async ({ page }) => {
  await page.setViewportSize(PHONE);
  const jumps = await installLocalGateway(page);
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.goto('/me');
  await handle(page).click();
  await expect(page.getByTestId('dev-again')).toBeDisabled();
  await page.getByTestId('dev-jump-battle').click();
  await expect(page).toHaveURL(/\/battle$/);
  await handle(page).click();
  await expect(page.getByTestId('dev-jump-battle')).toHaveAttribute('aria-pressed', 'true');
  // The same page again is still a new load.
  await Promise.all([page.waitForEvent('load'), page.getByTestId('dev-again').click()]);
  await handle(page).click();
  await Promise.all([page.waitForEvent('load'), page.getByTestId('dev-reset').click()]);
  expect(jumps).toEqual(['battle', 'battle', 'new']);
});

test('a phrase goes to the open conversation in the language of the save, as a run with fixed replies', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await installLocalGateway(page);
  await installGameApiMock(page, { initialSave: prologue() });
  const runs = runsOf(page);
  await page.goto('/me');
  await handle(page).click();
  await expect(page.getByTestId('dev-send-item')).toBeDisabled();
  await page.goto('/adventure');
  await handle(page).click();
  await page.getByTestId('dev-send-item').click();
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ input: '给我道具', debug: true });
});

test('the handle covers no control', async ({ page }) => {
  await installLocalGateway(page);
  await installGameApiMock(page, { initialSave: prologue() });
  for (const size of [{ width: 320, height: 568 }, PHONE]) {
    await page.setViewportSize(size);
    for (const path of ['/', '/?mode=chat', '/adventure', '/me', '/memories', '/settings', '/login']) {
      await page.goto(path);
      await expect(handle(page)).toBeVisible();
      const controls = page.locator('button:visible:not([data-testid="dev-panel-open"]), a:visible, input:visible');
      await expect(controls.first()).toBeVisible();
      for (const control of await controls.all()) await expectNoLocatorOverlap(handle(page), control, `${path} at ${size.width}`);
    }
  }
});

test('a wide screen shows a page as wide as a phone beside the panel, and a reload keeps both', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await installLocalGateway(page, { current: 'adventure' });
  await installGameApiMock(page, { initialSave: prologue() });
  await page.goto('/me');
  const app = page.frameLocator('iframe[name="anify-page"]');
  await expect(app.locator('.app-viewport')).toBeVisible();
  expect(await app.locator('html').evaluate(() => innerWidth)).toBe(390);
  await expect(app.getByTestId('dev-panel-open')).toHaveCount(0);
  await page.getByTestId('dev-jump-adventure').click();
  await expect(app.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page).toHaveURL(/\/adventure\b/);
  await page.reload();
  await expect(app.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page.getByTestId('dev-prologueStep')).toHaveText('2');
  expect(await page.evaluate(() => window.__anify!.read().page)).toMatch(/^\/adventure\b/);
  const buttons = page.locator('.dev-panel-buttons button');
  for (const button of await buttons.all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('without a session a first visit stays at the login page, and a press signs in to the test account', async ({ page, context }) => {
  await page.setViewportSize(PHONE);
  await useRealAccounts(page);
  await installAccounts(context);
  await installLocalGateway(page, { account: { email: 'player@example.test', password: 'synthetic' } });
  await installGameApiMock(page);
  await page.goto('/me');
  await expect(page).toHaveURL(/\/login$/);
  await handle(page).click();
  await page.getByTestId('dev-sign-in').click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => window.__anify?.read().account)).toBe('player@example.test');
});

test('a link to a state signs in, forgets what belonged to the data before and keeps the settings', async ({ page, context }) => {
  await page.setViewportSize(PHONE);
  await storeSettings(page, { audio: { masterVolume: 12, musicEnabled: false, musicVolume: 34 } });
  await useRealAccounts(page);
  await installAccounts(context);
  await installLocalGateway(page, { current: 'home', account: { email: 'player@example.test', password: 'synthetic' } });
  await installGameApiMock(page);
  await page.goto('/login');
  await page.evaluate(() => {
    sessionStorage.setItem('anify.adventure-run:old', 'old');
    localStorage.setItem('anify-equipped-outfit', 'old');
  });
  await page.goto('/me?tab=stats&__state=home');
  await expect.poll(() => page.evaluate(() => window.__anify?.read().account)).toBe('player@example.test');
  await expect(page).not.toHaveURL(/__state|login/);
  expect(await page.evaluate(() => [sessionStorage.getItem('anify.adventure-run:old'), localStorage.getItem('anify-equipped-outfit') === 'old'])).toEqual([null, false]);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('anify-settings')!) as { state: object }).state)).toMatchObject({ audio: { masterVolume: 12 }, debugMode: true });
});
