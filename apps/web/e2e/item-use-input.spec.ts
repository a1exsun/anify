import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';
import { commandsOf, runsOf } from './fixtures/page';
import { createBaseSave } from './fixtures/save';

for (const control of ['inventory', 'return'] as const) {
  test(`${control} submits one identical Return Scroll input to the adventure thread`, async ({ page }) => {
    // The adventure ends in Engine before the finished run has been fetched.
    await installGameApiMock(page, { codexEventsDelayMs: 500, codexRunDelayMs: 1_000 });
    const runs = runsOf(page);
    const commands = commandsOf(page);
    await page.goto('/adventure?world=e2e-world&area=forest');
    await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
    if (control === 'inventory') {
      // The answer belongs to the story, so the page leaves the chat with Lynn.
      await page.locator('span.sr-only').filter({ hasText: /^Lynn$/u }).locator('..').click();
      await page.getByTestId('game-top-nav-root').locator('svg.lucide-backpack').click();
      await page.getByTestId('inventory-panel-subtab-consumable').click();
      await page.getByTestId('inventory-use-return-scroll').click();
    } else {
      await page.getByTestId('adventure-quick-actions-toggle').click();
      // A click made by a script does not wait for the button by itself.
      await expect(page.getByTestId('adventure-return')).toBeEnabled();
      // Two synchronous clicks exercise the shared run lock before React rerenders.
      await page.getByTestId('adventure-return').evaluate(button => {
        (button as HTMLButtonElement).click();
        (button as HTMLButtonElement).click();
      });
    }
    await expect(page.getByTestId('adventure-return')).toBeDisabled();
    await expect(page.getByText('Returned to town.', { exact: true })).toBeVisible();
    await page.getByTestId('adventure-leave-story').click();
    await expect(page).toHaveURL(/\/explore/u);
    await expect(page.getByText('Request failed', { exact: true })).toHaveCount(0);
    expect(runs).toHaveLength(1);
    expect(runs[0].input).toBe('Use item: {"itemId":"return-scroll","name":"Return Scroll"}');
    expect(runs[0].thread).toEqual({ id: 'gm:e2e-adventure' });
    expect(commands).toEqual([]);
  });
}

test('a rejected return stays in the adventure with choices and no check card', async ({ page }) => {
  const save = createBaseSave();
  save.inventory = save.inventory.filter(entry => entry.itemId !== 'return-scroll');
  await installGameApiMock(page, { initialSave: save });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-return').click();
  await expect(page.getByTestId('adventure-quick-actions')).toBeHidden();
  await expect(page.getByText('No Return Scroll is available.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await expect(page).toHaveURL(/\/adventure/u);
  await expect(page.getByText(/vs DC/u)).toHaveCount(0);
});

test('inventory from the personal page joins the existing adventure conversation', async ({ page }) => {
  await installGameApiMock(page, { codexEventsDelayMs: 500 });
  const runs = runsOf(page);
  await page.goto('/me?cat=inventory&tab=consumable');
  await page.getByTestId('inventory-use-healing-potion').click();
  await expect(page).toHaveURL(/\/adventure/u);
  await expect(page.getByText('Used healing-potion.', { exact: true })).toBeVisible();
  await expect(page.getByText('Use item: Healing Potion', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(page.getByText(/vs DC/u)).toHaveCount(0);
  expect(runs).toHaveLength(1);
});

test('attaching an existing run does not use the item or present its reply as the item result', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: null, currentAreaId: 'town' }) });
  let attempts = 0;
  await page.route('**/api/codex/v1/runs', route => {
    attempts++;
    return route.fulfill({ status: 409, json: { code: 'THREAD_RUN_ACTIVE', runId: 'e2e-run', thread: { id: 'gm:e2e-adventure' } } });
  });
  await page.goto('/me?cat=inventory&tab=consumable');
  await page.getByTestId('inventory-use-healing-potion').click();
  await expect(page.getByText(/this input was not sent/u)).toBeVisible();
  await expect(page.getByTestId('inventory-use-healing-potion')).toBeEnabled();
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toContainText('2');
  await expect(page.getByTestId('inventory-tab').getByRole('status')).toHaveCount(0);
  expect(attempts).toBe(1);
  // What the page still shows after a failed read may no longer be true, so nothing is used from it.
  await page.route('**/api/v1/player/save', route => route.fulfill({ status: 500, json: { error: 'read_failed' } }));
  await page.evaluate(async (module) => (await import(module)).mutateSave(undefined, true), '/src/hooks/useSave.ts');
  await expect(page.getByTestId('inventory-use-healing-potion')).toBeDisabled();
});

test('while an earlier reply is still running, typed words stay in the input and a choice does not end up there', async ({ page }) => {
  await installGameApiMock(page);
  const runs = runsOf(page);
  await page.route('**/api/codex/v1/runs', route => route.fulfill({ status: 409, json: { code: 'THREAD_RUN_ACTIVE', runId: 'e2e-run', thread: { id: 'gm:e2e-adventure' } } }));
  await page.goto('/adventure');
  const input = page.getByRole('textbox');
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByText(/this input was not sent/u)).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue('');
  await input.fill('I wait.');
  await input.press('Enter');
  await expect.poll(() => runs.length).toBe(2);
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue('I wait.');
});
