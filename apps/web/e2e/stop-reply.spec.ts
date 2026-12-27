import { expect, test, type Page } from '@playwright/test';

import { createAdventureSession, createBattleSave, createBaseSave } from './fixtures/save';
import { Shell } from './fixtures/shell';

test.use({ viewport: { width: 320, height: 568 } });

const stop = (page: Page) => page.getByRole('button', { name: 'Stop the reply', exact: true });
const send = (page: Page) => page.getByRole('button', { name: 'Send message', exact: true });
const cancelled = 'AI response was cancelled.';

test('a stopped turn keeps the words the player has read, takes the next choice at once and looks the same after a reload', async ({ page }) => {
  const shell = new Shell();
  shell.hold = true;
  await shell.install(page);
  await page.goto('/adventure');
  const messages = page.getByTestId('adventure-message');
  const choice = (index: number) => page.getByTestId(`adventure-choice-${index}`);
  await expect(send(page)).toBeDisabled();

  // Engine had committed the turn before its story was written.
  await choice(0).click();
  await expect(choice(0)).toHaveCount(0);
  shell.active!.text = 'The gate opens and';
  Object.assign(shell.save.adventure!, { turnCount: 2, choices: ['Go in', 'Wait'] });
  await stop(page).click();
  await expect(messages.last()).toHaveText('The gate opens and');
  await expect(choice(0)).toHaveText('Go in');
  await expect(stop(page)).toHaveCount(0);

  // Before its first word, only the notice tells what happened.
  await choice(0).click();
  await expect.poll(() => shell.inputs).toEqual(['Search the clearing', 'Go in']);
  await stop(page).click();
  await expect(messages.last()).toHaveText(cancelled);
  await expect(choice(1)).toBeEnabled();
  const story = await messages.allInnerTexts();
  await page.reload();
  await expect(messages).toHaveText(story);

  await choice(1).click();
  await expect(stop(page)).toBeVisible();
  shell.active!.finish();
  await expect(messages.last()).toHaveText('The path opens.');
  expect(shell.posts.map(({ status }) => status)).toEqual([200, 200, 200]);
});

test('a battle that began in a stopped turn is played, and the adventure goes on behind it', async ({ page }) => {
  const shell = new Shell(createBaseSave({ adventure: createAdventureSession() }));
  shell.hold = true;
  await shell.install(page);
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-1').click();
  await expect(stop(page)).toBeVisible();
  const { battleState, resumeCheckpoint } = createBattleSave();
  Object.assign(shell.save, { battleState, resumeCheckpoint });
  shell.save.adventure!.choices = [];
  await stop(page).click();
  await expect(page.getByTestId('battle-page')).toBeVisible();

  shell.save.battleState = null;
  shell.save.resumeCheckpoint = createBaseSave().resumeCheckpoint;
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Go on');
});

test('a stopped opening can be started again', async ({ page }) => {
  const shell = new Shell(createBaseSave({ adventure: createAdventureSession({ campaignZero: true, gmThreadId: null }) }), (run) => {
    run.text = 'The adventure begins.';
    shell.save.adventure!.gmThreadId = run.threadId;
  });
  shell.hold = true;
  shell.opening = null;
  await shell.install(page);
  await page.goto('/adventure');
  await stop(page).click();
  await expect(page.getByTestId('adventure-start-error')).toContainText(cancelled);
  await page.getByTestId('adventure-start-retry').click();
  await expect.poll(() => shell.posts.length).toBe(2);
  // Under the key of the stopped run, Shell would answer with that run again.
  expect(shell.posts[1]!.key).not.toBe(shell.posts[0]!.key);
  shell.active!.finish();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
});

for (const [name, open] of [
  ['at home', async (page: Page) => { await page.goto('/?mode=chat'); }],
  ['with a companion of the adventure', async (page: Page) => {
    await page.goto('/adventure');
    await page.locator('span.sr-only').filter({ hasText: /^Lynn$/u }).locator('..').click();
  }],
  ['with the whole party', async (page: Page) => {
    await page.goto('/adventure');
    await page.getByText('Team Chat', { exact: true }).locator('..').click();
  }],
  ['with an ally in battle', async (page: Page) => {
    await page.goto('/battle');
    await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
    // The ally on the left.
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width / 2 - height * 0.123, height * 0.44);
  }],
] as const) {
  test(`a chat ${name} can be stopped and goes on at once`, async ({ page }) => {
    const shell = new Shell(name === 'at home' ? createBaseSave({ currentAreaId: 'town' }) : name.endsWith('battle') ? createBattleSave() : createBaseSave(), () => undefined);
    shell.hold = true;
    await shell.install(page);
    await open(page);
    const box = page.getByRole('textbox');
    for (const [text, answer] of [['Hello', 'Lynn: Hello, my'], ['Are you there?', '']]) {
      await box.fill(text!);
      await box.press('Enter');
      await expect.poll(() => shell.inputs.at(-1)).toBe(text);
      shell.active!.text = answer!;
      await stop(page).click();
      await expect(page.getByText(answer ? /Hello, my$/u : cancelled).last()).toBeVisible();
      await expect(box).toBeEnabled();
    }
    expect(shell.posts.map(({ status }) => status)).toEqual([200, 200]);
  });
}
