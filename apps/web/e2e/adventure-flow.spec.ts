import { expect, test, type Page } from '@playwright/test';

import type { CoreSaveData } from '@/types/engine';
import { clickEnemy } from './fixtures/battle';
import { createRemoteRecord, installGameApiMock, openPainting } from './fixtures/gameApiMock';
import { commandsOf, runsOf } from './fixtures/page';
import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';
import { Shell } from './fixtures/shell';
import { e2eWorld } from './fixtures/world';

/** The answer of Engine to a battle command. */
function answer(message: string, save: CoreSaveData) {
  const record = createRemoteRecord(save);
  return { success: true, stateChanged: true, message, data: { battleEvents: [], save: record.game, record } };
}

/** Every attempt to flee fails and leaves this save. */
const failToFlee = (page: Page, save: CoreSaveData) => page.route('**/api/v1/player/action', (route) => (route.request().postDataJSON().command === 'battle.flee'
  ? route.fulfill({ json: answer('Failed to flee!\nThe wolf bites for 7 damage.', save) })
  : route.fallback()));

/** Engine settles the battle with this save. Later reads of the save give it too, unless it has changed since. */
async function settleBattle(page: Page, command: string, message: string, settled: CoreSaveData, later = settled) {
  await page.route('**/api/v1/player/action', async (route) => {
    if (!route.request().postDataJSON().command.startsWith(command)) return route.fallback();
    await page.route('**/api/v1/player/save', (read) => read.fulfill({ json: { initialized: true, record: createRemoteRecord(later), pending: false, prologue: 'resume' } }));
    return route.fulfill({ json: answer(message, settled) });
  });
}

test('a won battle shows what Engine gave until the player leaves, and the story then offers a way on', async ({ page }) => {
  // Like Engine, a turn that starts a battle leaves no choices.
  const initialSave = createBattleSave();
  initialSave.adventure!.choices = [];
  initialSave.player.level = 1;
  initialSave.learnedSkills = [];
  initialSave.dynamicQuests!.quests = [{
    id: 'wolf', name: 'Wolf hunt', description: '', category: 'side', objectives: [], rewards: [], createdAt: '',
  }];
  initialSave.dynamicQuests!.activeQuestIds = ['wolf'];
  await installGameApiMock(page, { initialSave });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { messages: [{
    id: 'fight', runId: 'fight', threadId: 'gm:e2e-adventure', role: 'assistant', createdAt: new Date(0).toISOString(),
    content: 'The Training Wolf lunges into the clearing.\n[BATTLE: {"enemyId":"training-wolf"}]',
  }], nextCursor: null } }));
  const won: CoreSaveData = { ...structuredClone(initialSave), battleState: null };
  won.player.level = 2;
  won.learnedSkills = ['basic-strike'];
  won.dynamicQuests = { ...won.dynamicQuests!, activeQuestIds: [], completedQuestIds: ['wolf'] };
  await settleBattle(page, 'battle.attack', 'You hit the wolf.\n\nVictory!\n+50 EXP, +20 Gold', won);
  const runs = runsOf(page);

  await page.clock.install();
  await page.goto('/battle');
  await page.getByTestId('battle-action-attack').click({ timeout: 30_000 });
  await clickEnemy(page);
  const victory = page.getByTestId('battle-victory');
  for (const line of ['+50 EXP, +20 Gold', 'Quest complete: Wolf hunt', 'Level 1 → 2', 'Learned skill: Basic Strike']) await expect(victory).toContainText(line);
  await expect(victory.getByText('Victory!')).toHaveCount(1);
  await expect(victory.getByText('Victory!', { exact: true })).toBeVisible();
  // A missing file answers with the page itself, so only decoding shows that the picture is there.
  await page.getByTestId('battle-page').evaluate(async (element) => {
    const picture = new Image();
    picture.src = /url\("(.+?)"\)/u.exec(getComputedStyle(element).backgroundImage)![1]!;
    await picture.decode();
  });
  // The page used to leave by itself after 700 ms.
  await page.clock.fastForward(1_500);
  await expect(victory).toBeVisible();
  await victory.getByTestId('battle-return-adventure').click();

  const next = page.getByTestId('adventure-choice-0');
  await expect(next).toHaveText('Go on');
  expect(runs).toEqual([]);
  await next.click();
  await expect.poll(() => runs.map(({ input }) => input)).toEqual(['Go on']);
});

for (const { name, command, settled } of [
  { name: 'fleeing', command: 'battle.flee', settled: createBaseSave() },
  { name: 'a defeat', command: 'battle.attack', settled: createBaseSave({ adventure: null }) },
]) {
  test(`${name} leaves the battle even when the save changes before the page does`, async ({ page }) => {
    await page.clock.install();
    await installGameApiMock(page, { initialSave: createBattleSave() });
    const later = createBaseSave({ adventure: createAdventureSession({ areaId: 'town' }) });
    await settleBattle(page, command, 'The battle is over.', settled, later);
    await page.goto('/battle');
    const action = page.getByTestId(`battle-action-${command.slice('battle.'.length)}`);
    await expect(action).toBeVisible({ timeout: 30_000 });
    // The save is read again on a reconnection only when the last read is more than two seconds old.
    await page.clock.fastForward(2_100);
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
    await expect(page.getByTestId('battle-victory')).toHaveCount(0);
    await expect(page.getByTestId('battle-page')).toHaveCount(0);
    if (command === 'battle.flee') await expect(page.getByTestId('adventure-page')).toBeVisible();
  });
}

const MOSS = 'moss'.padEnd(32, '0');
for (const [whose, status, end] of [['their own', 200, `/create/${MOSS}`], ['somebody else\'s', 404, '/explore']] as const) test(`a player who loses a battle in ${whose} draft comes to ${end.replace(MOSS, 'its conversation')}`, async ({ page }) => {
  const inDraft = { worldId: `draft-${MOSS}-3` };
  await installGameApiMock(page, { initialSave: { ...createBattleSave(), ...inDraft }, world: { ...e2eWorld, world: { ...e2eWorld.world, id: inDraft.worldId } } });
  await page.route(`**/api/studio/drafts/${MOSS}`, (route) => route.fulfill({ status, json: status === 200 ? { id: MOSS, kind: 'world', name: '', state: 'draft', link: 'about:blank', guide: '' } : { error: 'not_found' } }));
  await settleBattle(page, 'battle.attack', 'You have been defeated!', createBaseSave({ ...inDraft, currentAreaId: 'town', adventure: null }));
  await page.goto('/battle');
  await page.getByTestId('battle-action-attack').click({ timeout: 30_000 });
  await clickEnemy(page);
  await expect.poll(() => new URL(page.url()).pathname).toBe(end);
});

for (const [own, reality, stays] of [
  ['', createBaseSave({ currentAreaId: 'town', adventure: null }), undefined],
  [', with an adventure of their own,', createBaseSave(), '/adventure'],
  [', with a battle of their own,', createBattleSave(), '/battle'],
] as const) for (const [where, world, status, home] of [
  ['their own draft', `draft-${MOSS}-3`, 200, `/create/${MOSS}`], ['somebody else\'s draft', `draft-${MOSS}-3`, 404, '/explore'], ['a published world', 'sea', 404, '/explore'],
] as const) test(`a player who leaves the adventure in ${where} for good${own} comes to ${(home === '/explore' && stays || home).replace(MOSS, 'its conversation')}`, async ({ page }) => {
  const end = home === '/explore' && stays || home;
  const companion = { id: 'mira', name: 'Mira', description: 'Calm.' };
  const resting = createBaseSave({ worldId: world, companion, currentAreaId: 'town', adventure: null });
  await installGameApiMock(page, { initialSave: resting });
  await page.route('**/api/v1/worlds/*/metadata*', (route) => route.fulfill({ json: { ...e2eWorld, isHome: false, world: { ...e2eWorld.world, id: new URL(route.request().url()).pathname.split('/').at(-2) } } }));
  await page.route(`**/api/studio/drafts/${MOSS}`, (route) => route.fulfill({ status, json: status === 200 ? { id: MOSS, kind: 'world', name: '', state: 'draft', link: 'about:blank', guide: '' } : { error: 'not_found' } }));
  let left = false;
  await page.route('**/api/v1/player/companions', (route) => route.fulfill({ json: { companions: [companion], active: left ? null : { worldId: world, companionId: companion.id } } }));
  await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: createRemoteRecord(left ? reality : resting), pending: false, prologue: 'completed' } }));
  await page.route('**/api/v1/player/adventure/leave', (route) => {
    left = true;
    return route.fulfill({ json: { active: null } });
  });
  const visited: string[] = [];
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname); });
  // Only the player's own adventure has choices here.
  await page.addInitScript(() => new MutationObserver(() => {
    if (document.querySelector('[data-testid="adventure-choice-0"]')) document.documentElement.dataset.ownAdventure = 'shown';
  }).observe(document, { childList: true, subtree: true }));
  await page.goto('/adventure');
  await page.getByTestId('adventure-destination-leave').click();
  if (end === '/adventure') await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  else await expect(page.getByTestId('adventure-page')).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).pathname).toBe(end);
  // The page that was left could still send the player on.
  await page.waitForTimeout(500);
  expect([...new Set(visited)]).toEqual([...new Set(['/adventure', end])]);
  if (home !== '/explore') expect(await page.evaluate(() => document.documentElement.dataset.ownAdventure), 'not even for a moment').toBeUndefined();
});

test('a level that a turn of the story brings shows with its skills until the next turn', async ({ page }) => {
  const save = createBaseSave();
  save.player.level = 1;
  save.learnedSkills = [];
  const shell = new Shell(save, (run) => {
    run.text = `Turn ${shell.posts.length}.`;
    save.adventure!.turnCount++;
    if (shell.posts.length > 1) return;
    save.player.level = 2;
    save.learnedSkills!.push('basic-strike');
  });
  await shell.install(page);
  await page.goto('/adventure');
  const level = page.getByTestId('adventure-level-gain');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  await expect(level).toHaveCount(0);
  await page.getByTestId('adventure-choice-0').click();
  for (const line of ['Level 1 → 2', 'Learned skill: Basic Strike']) await expect(level).toContainText(line);
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByText('Turn 2.', { exact: true })).toBeVisible();
  await expect(level).toHaveCount(0);
});

test('a failed attempt to flee is said, and the health of the player follows', async ({ page }) => {
  const initialSave = createBattleSave();
  await installGameApiMock(page, { initialSave });
  const hurt = structuredClone(initialSave);
  hurt.battleState!.playerCombatant.hp -= 7;
  await failToFlee(page, hurt);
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
  await failToFlee(page, initialSave);
  await page.goto('/battle');
  await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
  await page.mouse.click(viewport.width / 2 - viewport.height * 0.123, viewport.height * 0.44);
  await expect(page.getByTestId('battle-chat-input').getByRole('textbox')).toBeEnabled();
  await page.getByTestId('battle-action-flee').click();
  await expect(page.getByTestId('battle-dialogue').getByText('Failed to flee!')).toBeVisible();
});

test('the middle of the battle dock goes home, where the settings and the own page open, and keeps the battle', async ({ page }) => {
  const commands = commandsOf(page);
  await installGameApiMock(page, { initialSave: createBattleSave() });
  await page.goto('/battle');
  await page.getByTestId('battle-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page).toHaveURL(/:\d+\/$/u);
  expect(commands).not.toContainEqual(expect.objectContaining({ command: 'battle.flee' }));
  const dock = page.getByTestId('bottom-nav-root');
  await dock.locator('a[href="/settings"]').click();
  await page.getByRole('button', { name: 'Developer' }).click();
  await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();
  await dock.locator('a[href="/me"]').click();
  await expect(page.getByTestId('equipment-tab')).toBeVisible();
  await expect(page).toHaveURL(/\/me(?:\?|$)/u);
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

test('an ended story stays to be read, and its home button leads home', async ({ page }) => {
  await page.clock.install();
  await endStory(page);
  await page.clock.fastForward(1_500);
  await expect(page.getByText('Returned to town.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-chat-input').getByRole('textbox')).toBeDisabled();
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/:\d+\/$/u);
});

test('an ended story is not shown again after a reload', async ({ page }) => {
  await endStory(page);
  await page.reload();
  await expect(page).toHaveURL(/\/explore$/u);
});
