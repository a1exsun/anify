import { expect, test } from '@playwright/test';

import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';
import { Shell } from './fixtures/shell';

test('GM history shows a loading placeholder until real messages arrive, including after reload', async ({ page }) => {
  const shell = new Shell();
  const narrative = shell.opening = 'The GM thread remembers the path beyond the fountain.';
  await shell.install(page);
  let history = Promise.withResolvers<void>();
  await page.route('**/api/codex/v1/messages?**', async route => {
    await history.promise;
    return route.fallback();
  });
  for (const reload of [false, true]) {
    history = Promise.withResolvers();
    await (reload ? page.reload() : page.goto('/adventure'));
    await expect(page.getByTestId('adventure-history-loading')).toHaveText('Syncing conversation...');
    await expect(page.getByTestId('adventure-message')).toHaveCount(0);
    await expect(page.getByText('The adventure begins...', { exact: true })).toHaveCount(0);
    history.resolve();
    await expect(page.getByTestId('adventure-message')).toHaveText(narrative);
    await expect(page.getByTestId('adventure-history-loading')).toHaveCount(0);
  }
});

test('an unbound adventure keeps distinct replies and D20 cards across completed turns and reloads', async ({ page }) => {
  const turns = [
    { title: 'Wisdom (Perception)', description: '15 vs DC 14 — success.', tier: 'success_with_cost', narrative: 'You follow the footprints to the fountain.' },
    { title: 'Intelligence (Investigation)', description: 'Natural 20 — critical success.', tier: 'critical_success', narrative: 'The inscription reveals a hidden passage.' },
  ];
  const shell = new Shell(createBaseSave({ adventure: createAdventureSession({ gmThreadId: null }) }), (run) => {
    const { narrative, ...check } = turns[shell.posts.length - 1];
    run.text = `[SYSTEM_MESSAGE: ${JSON.stringify(check)}]\n${narrative}`;
    Object.assign(shell.save.adventure!, { gmThreadId: run.threadId, turnCount: shell.posts.length + 1 });
  });
  shell.opening = null;
  await shell.install(page);
  const say = async (text: string) => {
    await page.getByRole('textbox').fill(text);
    await page.getByRole('textbox').press('Enter');
  };
  /** Every turn has its own card, above its own reply. */
  const expectTurns = async (count: number) => {
    for (const { title, description, narrative } of turns.slice(0, count)) {
      await expect(page.getByRole('heading', { name: title, exact: true }).or(page.getByText(narrative, { exact: true }))).toHaveText([title, narrative]);
      await expect(page.getByText(description, { exact: true })).toHaveCount(1);
    }
    await expect(page.getByRole('textbox')).toBeEnabled();
  };

  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  await say('Follow the footprints');
  await expectTurns(1);
  await page.reload();
  await expectTurns(1);
  await say('Read the inscription');
  await expectTurns(2);
  await page.reload();
  await expectTurns(2);
  expect(shell.posts.map(({ thread }) => thread)).toEqual([{ mode: 'new' }, { id: 'gm:new' }]);
});

test('a completed model reply without an opening commit requires explicit retry on the same thread', async ({ page }) => {
  await page.clock.install();
  const shell = new Shell(createBaseSave({ adventure: createAdventureSession({ phase: 'opening', turnCount: 0, choices: [] }) }), (run) => {
    run.text = 'A scene description.';
    if (shell.posts.length === 2) Object.assign(shell.save.adventure!, { phase: 'active', turnCount: 1, choices: ['Look around', 'Speak to Lynn', 'Speak to Lyra'] });
  });
  shell.opening = null;
  await shell.install(page);
  await page.goto('/adventure');
  await expect(page.getByText(/The opening scene was not saved/)).toBeVisible();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  await page.clock.fastForward(30_000);
  expect(shell.posts).toHaveLength(1);
  await page.reload();
  await expect(page.getByText(/The opening scene was not saved/)).toBeVisible();
  expect(shell.posts).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByTestId('adventure-summary-button')).toBeEnabled();
  const thread = { id: shell.save.adventure!.gmThreadId };
  expect(shell.posts.map(post => post.thread)).toEqual([thread, thread]);
});

test('a battle opens when its turn ends between the read of the save and the lookup of the run after a reload', async ({ page }) => {
  const shell = new Shell(createBaseSave({ adventure: createAdventureSession() }), (run) => {
    run.text = 'The Training Wolf lunges.\n[BATTLE: {"enemyId":"training-wolf"}]';
    shell.save.battleState = createBattleSave().battleState;
  });
  const run = shell.start(shell.save.adventure!.gmThreadId!, 'Go into the clearing');
  const lookup = Promise.withResolvers<void>();
  shell.lookup = lookup.promise;
  await shell.install(page);
  // The page looks for the run only once it has the save.
  const asked = page.waitForRequest('**/api/codex/v1/runs/run-1');
  await page.goto('/adventure');
  await asked;
  run.finish();
  lookup.resolve();
  await expect(page).toHaveURL(/\/battle$/u);
});
