import { expect, test, type Page } from '@playwright/test';

import { storeLanguage } from './fixtures/page';
import { createAdventureSession, createBaseSave } from './fixtures/save';
import { refuseCapacity, Shell } from './fixtures/shell';

const button = { image: 'adventure-summary-button', video: 'adventure-video-button' } as const;
const choices = (page: Page) => page.getByTestId(/^adventure-choice-\d$/u);
const input = (page: Page) => page.getByTestId('adventure-chat-input').getByRole('textbox');
const notice = (page: Page) => page.getByTestId('adventure-refusal-notice');
let shell: Shell;

test.beforeEach(async ({ page }) => {
  shell = new Shell(createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'] }) }));
  shell.hold = true;
  await shell.install(page);
});

test('a GM choice waits for a running image submission, but not for the render behind it', async ({ page }) => {
  await page.goto('/adventure');
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId(button.image).click();
  await expect.poll(() => shell.inputs).toEqual(['$anify-adventure-image']);
  await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
  for (const choice of await choices(page).all()) await expect(choice).toBeDisabled();
  await expect(input(page)).toBeDisabled();
  await expect(page.getByTestId('adventure-return')).toBeDisabled();

  shell.active!.finish();
  await expect(page.getByTestId('adventure-media-pending-image')).toBeVisible();
  await expect(choices(page).first()).toBeEnabled();
  await expect(input(page)).toBeEnabled();
  await choices(page).first().click();
  await expect(choices(page)).toHaveCount(0);
  await expect(page.getByTestId(button.video)).toBeDisabled();
  shell.active!.finish();
  await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
  await expect(choices(page).first()).toBeEnabled();
  await expect(page.getByTestId(button.video)).toBeEnabled();
  expect(shell.posts.map(({ input, thread, status }) => [input, thread, status])).toEqual([
    ['$anify-adventure-image', { id: `gm:media:${shell.save.adventure!.sessionId}:image` }, 200],
    ['Advance', { id: shell.save.adventure!.gmThreadId }, 200],
  ]);
});

test('a GM choice stays closed from the first paint while a running video submission is recovered', async ({ page }) => {
  const run = shell.start(`gm:media:${shell.save.adventure!.sessionId}:video`, '$anify-adventure-video');
  const { promise, resolve: answer } = Promise.withResolvers<void>();
  shell.lookup = promise;
  // Records every moment a choice could have been clicked, including between two recovery requests.
  await page.addInitScript(() => {
    const open = ((window as unknown as { openChoices: string[] }).openChoices = []) as string[];
    new MutationObserver(() => {
      for (const choice of document.querySelectorAll<HTMLButtonElement>('[data-testid^="adventure-choice-"]')) {
        if (!choice.disabled) open.push(choice.textContent!);
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
  });
  const opened = () => page.evaluate(() => (window as unknown as { openChoices: string[] }).openChoices);
  const asked = page.waitForRequest((request) => request.url().endsWith(`/runs/${run.runId}`));
  await page.goto('/adventure');
  await asked;
  await expect(choices(page)).toHaveCount(3);
  await expect(choices(page).first()).toBeDisabled();
  const followed = page.waitForRequest((request) => request.url().endsWith(`/runs/${run.runId}/events`));
  answer();
  await followed;
  await expect(page.getByTestId('adventure-media-wait-video')).toBeVisible();
  await expect(choices(page).first()).toBeDisabled();
  // The recovered run still holds the only Shell slot, so a picture submitted now would be refused with 429.
  for (const kind of ['image', 'video'] as const) await expect(page.getByTestId(button[kind])).toBeDisabled();
  expect(await opened()).toEqual([]);
  run.finish();
  await expect(choices(page).first()).toBeEnabled();
  await expect(page.getByTestId('adventure-media-pending-video')).toBeVisible();
  await expect(page.getByTestId('adventure-media-wait-video')).toHaveCount(0);
  await expect(page.getByTestId(button.image)).toBeEnabled();
  await expect(page.getByTestId(button.video)).toBeDisabled();
  expect(shell.posts).toEqual([]);
});

test('an unexpected 429 explains itself and keeps the choice and typed text without a reload or a resend', async ({ page }) => {
  await page.clock.install();
  await page.goto('/adventure');
  // Another device holds the only slot, which this page cannot know.
  const elsewhere = shell.start('character:anify-lynn', 'Hello');
  await choices(page).nth(1).click();
  await expect(notice(page)).toContainText('Another reply, image or video is still being made');
  await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
  await expect(choices(page).nth(1)).toBeEnabled();
  await expect(input(page)).toHaveValue('');
  await input(page).fill('Look under the stone');
  await input(page).press('Enter');
  await expect.poll(() => shell.posts.length).toBe(2);
  await expect(notice(page)).toBeVisible();
  await expect(input(page)).toHaveValue('Look under the stone');
  await expect(choices(page).nth(1)).toBeEnabled();
  await expect(page.getByText('concurrency capacity')).toHaveCount(0);

  elsewhere.finish();
  await page.clock.runFor(3000);
  expect(shell.posts.map(({ status }) => status)).toEqual([429, 429]);
  await choices(page).nth(1).click();
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => shell.posts.length).toBe(3);
  await expect(choices(page)).toHaveCount(0);
  shell.active!.finish();
  await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
  await expect(input(page)).toHaveValue('Look under the stone');
  expect(shell.inputs).toEqual(['Observe', 'Look under the stone', 'Observe']);
  expect(new Set(shell.posts.map(({ key }) => key)).size).toBe(3);
});

test('a refused image submission and scroll explain the 429 in Chinese', async ({ page }) => {
  shell.save.language = 'zh';
  await storeLanguage(page, 'zh');
  await page.goto('/adventure');
  const explained = page.getByRole('alert').filter({ hasText: '另一条回复、图片或视频还在进行' });
  for (const [index, action] of [button.image, 'adventure-return'].entries()) {
    shell.refuse = refuseCapacity;
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await page.getByTestId(action).click();
    await expect(explained).toHaveCount(index + 1);
    await expect(choices(page).first()).toBeEnabled();
  }
  await expect(notice(page)).toContainText('这次操作没有发送');
  await expect(page.getByText('concurrency capacity')).toHaveCount(0);
  expect(shell.posts).toHaveLength(2);
});

test('attaching to a turn another page started keeps the choice and draft, then offers only the new turn', async ({ page }) => {
  await page.goto('/adventure');
  await expect(choices(page).first()).toBeEnabled();
  await input(page).fill('My own plan');
  const other = shell.start(shell.save.adventure!.gmThreadId!, 'Observe');
  await choices(page).first().click();
  await expect(page.getByText(/this input was not sent/u)).toBeVisible();
  await expect(choices(page)).toHaveText(['Advance', 'Observe', 'Wait']);
  await expect(choices(page).first()).toBeDisabled();
  await expect(input(page)).toHaveValue('My own plan');
  await expect(page.getByTestId('adventure-message').filter({ hasText: 'Advance' })).toHaveCount(0);
  // Only a save read after the turn has its choices.
  const { promise: read, resolve: answer } = Promise.withResolvers<void>();
  await page.route('**/api/v1/player/save', async (route) => { await read; return route.fallback(); });
  other.finish();
  await expect(page.getByText('The path opens.')).toBeVisible();
  await expect(choices(page).first()).toBeDisabled();
  answer();
  await expect(choices(page)).toHaveText(['Cross the bridge', 'Turn back']);
  await expect(choices(page).first()).toBeEnabled();
  await expect(input(page)).toHaveValue('My own plan');
  expect(shell.posts.map(({ status }) => status)).toEqual([409]);

  // A turn that still runs after a reload keeps the words of the player.
  const words = page.getByTestId('adventure-message').filter({ hasText: 'Turn back' });
  await choices(page).nth(1).click();
  await expect(words).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('codex-run-status')).toBeVisible();
  await expect(words).toHaveCount(1);
});
