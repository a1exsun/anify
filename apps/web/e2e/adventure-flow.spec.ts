import { expect, test, type Page } from '@playwright/test';

import type { CoreSaveData } from '@/types/engine';
import { clickEnemy } from './fixtures/battle';
import { createRemoteRecord, installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';

/** The answer of Engine to a battle command. */
function answer(message: string, save: CoreSaveData) {
  const record = createRemoteRecord(save);
  return { success: true, stateChanged: true, message, data: { battleEvents: [], save: record.game, record } };
}

/** Engine settles the battle with this save. Later reads of the save give it too, unless it has changed since. */
async function settleBattle(page: Page, command: string, message: string, settled: CoreSaveData, later = settled) {
  await page.route('**/api/v1/player/action', async (route) => {
    if (!route.request().postDataJSON().command.startsWith(command)) return route.fallback();
    await page.route('**/api/v1/player/save', (read) => read.fulfill({ json: { initialized: true, record: createRemoteRecord(later), pending: false, prologue: 'resume' } }));
    return route.fulfill({ json: answer(message, settled) });
  });
}

function commandsOf(page: Page): string[] {
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/player/action') commands.push(request.postDataJSON().command);
  });
  return commands;
}

test('a won battle shows what Engine gave until the player leaves, and the story then offers a way on', async ({ page }) => {
  // Like Engine, a turn that starts a battle leaves no choices.
  const initialSave = createBattleSave();
  initialSave.adventure!.choices = [];
  initialSave.player.level = 1;
  initialSave.dynamicQuests!.quests = [{
    id: 'wolf', name: 'Wolf hunt', description: '', category: 'side', objectives: [], rewards: [], completionConditions: [], createdAt: '',
  }];
  initialSave.dynamicQuests!.activeQuestIds = ['wolf'];
  await installGameApiMock(page, { initialSave });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { messages: [{
    id: 'fight', runId: 'fight', threadId: 'gm:e2e-adventure', role: 'assistant', createdAt: new Date(0).toISOString(),
    content: 'The Training Wolf lunges into the clearing.\n[BATTLE: {"enemyId":"training-wolf"}]',
  }], nextCursor: null } }));
  const won: CoreSaveData = { ...structuredClone(initialSave), battleState: null };
  won.player.level = 2;
  won.dynamicQuests = { ...won.dynamicQuests!, activeQuestIds: [], completedQuestIds: ['wolf'] };
  await settleBattle(page, 'battle.attack', 'You hit the wolf.\n\nVictory!\n+50 EXP, +20 Gold', won);
  const inputs: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/codex/v1/runs') inputs.push(request.postDataJSON().input);
  });

  await page.goto('/battle');
  await page.getByTestId('battle-action-attack').click({ timeout: 30_000 });
  await clickEnemy(page);
  const victory = page.getByTestId('battle-victory');
  for (const line of ['+50 EXP, +20 Gold', 'Quest complete: Wolf hunt', 'Level 1 → 2']) await expect(victory).toContainText(line);
  await expect(victory.getByText('Victory!')).toHaveCount(1);
  await expect(victory.getByText('Victory!', { exact: true })).toBeVisible();
  // A missing file answers with the page itself, so only decoding shows that the picture is there.
  await page.getByTestId('battle-page').evaluate(async (element) => {
    const picture = new Image();
    picture.src = /url\("(.+?)"\)/u.exec(getComputedStyle(element).backgroundImage)![1]!;
    await picture.decode();
  });
  // The page used to leave by itself after 700 ms.
  await page.waitForTimeout(1_500);
  await expect(victory).toBeVisible();
  await victory.getByTestId('battle-return-adventure').click();

  const next = page.getByTestId('adventure-choice-0');
  await expect(next).toHaveText('Go on');
  expect(inputs).toEqual([]);
  await next.click();
  await expect.poll(() => inputs).toEqual(['Go on']);
});

test('fleeing leaves the battle without a victory', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await settleBattle(page, 'battle.flee', 'You fled from battle!', createBaseSave());
  await page.goto('/battle');
  await page.getByTestId('battle-action-flee').click({ timeout: 30_000 });
  await expect(page.getByText('You fled from battle!')).toBeVisible();
  await expect(page.getByTestId('battle-victory')).toHaveCount(0);
  await expect(page.getByTestId('adventure-page')).toBeVisible();
});

for (const { name, command, settled } of [
  { name: 'fleeing', command: 'battle.flee', settled: createBaseSave() },
  { name: 'a defeat', command: 'battle.attack', settled: createBaseSave({ adventure: null }) },
]) {
  test(`${name} leaves the battle even when the save changes before the page does`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBattleSave() });
    const later = createBaseSave({ adventure: createAdventureSession({ areaId: 'town' }) });
    await settleBattle(page, command, 'The battle is over.', settled, later);
    await page.goto('/battle');
    const action = page.getByTestId(`battle-action-${command.slice('battle.'.length)}`);
    await expect(action).toBeVisible({ timeout: 30_000 });
    // The save is read again on a reconnection only when the last read is more than two seconds old.
    await page.waitForTimeout(2_100);
    // Reconnect from within the page, as it leaves 700 ms after the message.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (!document.body.textContent!.includes('The battle is over.')) return;
        observer.disconnect();
        window.dispatchEvent(new Event('online'));
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const read = page.waitForResponse('**/api/v1/player/save');
    await action.click();
    if (command === 'battle.attack') await clickEnemy(page);
    await read;
    await expect(page.getByTestId('battle-page')).toHaveCount(0);
  });
}

test('a failed attempt to flee is said, and the health of the player follows', async ({ page }) => {
  const initialSave = createBattleSave();
  await installGameApiMock(page, { initialSave });
  const hurt = structuredClone(initialSave);
  hurt.battleState!.playerCombatant.hp -= 7;
  await page.route('**/api/v1/player/action', (route) => (route.request().postDataJSON().command === 'battle.flee'
    ? route.fulfill({ json: answer('Failed to flee!\nThe wolf bites for 7 damage.', hurt) })
    : route.fallback()));
  await page.goto('/battle');
  const { hp, maxHp } = initialSave.battleState!.playerCombatant;
  const health = page.getByTestId('battle-player-hp');
  await expect(health).toContainText(`${hp}/${maxHp}`, { timeout: 30_000 });
  await page.getByTestId('battle-action-flee').click();
  await expect(page.getByText('Failed to flee!')).toBeVisible();
  await expect(health).toContainText(`${hp - 7}/${maxHp}`);
});

test('a failed attempt to flee is said while an ally is selected', async ({ page }) => {
  const viewport = { width: 390, height: 844 };
  await page.setViewportSize(viewport);
  const initialSave = createBattleSave();
  await installGameApiMock(page, { initialSave });
  await page.route('**/api/v1/player/action', (route) => (route.request().postDataJSON().command === 'battle.flee'
    ? route.fulfill({ json: answer('Failed to flee!\nThe wolf bites for 7 damage.', initialSave) })
    : route.fallback()));
  await page.goto('/battle');
  await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 1, timeout: 30_000 });
  await page.mouse.click(viewport.width / 2 - viewport.height * 0.123, viewport.height * 0.44);
  await expect(page.getByTestId('battle-chat-input').getByRole('textbox')).toBeEnabled();
  await page.getByTestId('battle-action-flee').click();
  await expect(page.getByTestId('battle-dialogue').getByText('Failed to flee!')).toBeVisible();
});

test('the middle of the battle dock goes home and keeps the battle', async ({ page }) => {
  const commands = commandsOf(page);
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.goto('/battle');
  await page.getByTestId('battle-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page).toHaveURL(/:\d+\/$/u);
  expect(commands).not.toContain('battle.flee');
  await openPainting(page);
  await page.getByTestId('adventure-entry-continue').click();
  await expect(page.getByTestId('battle-enemy')).toHaveText('Training Wolf');
});

async function endStory(page: Page) {
  // The story ends in a party that reality does not have, so losing it would also change the conversation.
  await installGameApiMock(page, { initialSave: createBaseSave({ adventure: createAdventureSession({ partyCharacterIds: ['lynn'] }) }) });
  await page.goto('/adventure');
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-return').click();
  await expect(page.getByTestId('adventure-leave-story')).toHaveText('Back to the apartment');
  await expect(page.getByText('Returned to town.', { exact: true })).toBeVisible();
}

test('an ended story stays to be read until the player goes back to the apartment', async ({ page }) => {
  await endStory(page);
  await page.waitForTimeout(1_500);
  await expect(page.getByText('Returned to town.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-chat-input').getByRole('textbox')).toBeDisabled();
  await page.getByTestId('adventure-leave-story').click();
  await expect(page).toHaveURL(/\/explore$/u);
});

test('the home button of an ended story leads home', async ({ page }) => {
  await endStory(page);
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/u);
});

test('an ended story is not shown again after a reload', async ({ page }) => {
  await endStory(page);
  await page.reload();
  await expect(page).toHaveURL(/\/explore$/u);
});
