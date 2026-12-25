import { expect, test, type Page } from '@playwright/test';

import { clickEnemy } from './fixtures/battle';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectNoLocatorOverlap } from './mobile-layout-assertions';

const focused = (page: Page) => page.getByTestId('battle-focused-enemy');

async function openBattle(page: Page, portrait: string, party = ['lynn', 'lyra']) {
  const initialSave = createBattleSave();
  initialSave.adventure!.partyCharacterIds = party;
  await installGameApiMock(page, { initialSave, world: { ...e2eWorld, enemies: e2eWorld.enemies.map((enemy) => ({ ...enemy, portrait })) } });
  await page.goto('/battle');
}

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const [name, portrait] of [['no portrait', ''], ['a portrait that does not load', '/assets/characters/gone.png']] as const) {
      test(`an enemy with ${name} shows its name and bars and can be attacked`, async ({ page }) => {
        const attacks: string[] = [];
        page.on('request', (request) => {
          if (request.url().endsWith('/api/v1/player/action') && request.postData()?.includes('battle.attack')) attacks.push(request.postData()!);
        });
        await page.route('**/gone.png', (route) => route.fulfill({ status: 404 }));
        await openBattle(page, portrait);
        const status = page.getByTestId('battle-enemy-status');
        await expect(status).toContainText('Training Wolf', { timeout: 30_000 });
        await expect(status.locator('img')).toHaveCount(0);
        await page.getByTestId('battle-action-attack').click();
        await clickEnemy(page);
        await expect.poll(() => attacks.length).toBe(1);
      });
    }

    // One ally stands right in front of the enemy, two stand beside it.
    for (const party of [[], ['lynn'], ['lynn', 'lyra']]) {
      test(`an enemy behind ${party.length} allies can be hit anywhere in an area of 44 by 44 pixels`, async ({ page }) => {
        await openBattle(page, '/assets/characters/Cas-Oravita.webp', party);
        const status = page.getByTestId('battle-enemy-status');
        for (const [dx, dy] of [[-21, 1], [21, 1], [-21, 43], [21, 43]]) {
          await expect(status).toBeInViewport({ ratio: 1, timeout: 30_000 });
          const { x, y, width, height } = (await status.boundingBox())!;
          await page.mouse.click(x + width / 2 + dx, y + height / 2 + dy);
          await expect(focused(page), `${dx},${dy} from the name`).toHaveCount(1);
          await page.reload();
        }
      });
    }
  });
}

test('the allies beside the enemy keep their own area', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openBattle(page, '/assets/characters/Cas-Oravita.webp');
  await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 1, timeout: 30_000 });
  await page.mouse.click(90, 250);
  await expect(page.getByTestId('battle-chat-input').getByRole('textbox')).toBeEnabled();
  await expect(focused(page)).toHaveCount(0);
});

/** A battle whose enemy strikes back, so that its line shows up beside its portrait. */
async function openLongBattle(page: Page, { name, portrait, companion }: { name: string; portrait: string; companion: boolean }) {
  const initialSave = createBattleSave();
  initialSave.adventure!.partyCharacterIds = [];
  if (companion) initialSave.companion = { id: 'companion', name: '小满', description: '冷静的向导，说话简短。' };
  initialSave.battleState!.enemies[0]!.name = name;
  await installGameApiMock(page, { initialSave, world: { ...e2eWorld, enemies: e2eWorld.enemies.map((enemy) => ({ ...enemy, name, portrait })) } });
  const line = `${name} attacks you for 3 damage! (37/40 HP)`;
  await page.route('**/api/v1/player/action', async (route) => {
    if (!route.request().postData()?.includes('battle.attack')) return route.fallback();
    const next = structuredClone(initialSave);
    next.battleState!.turn = 2;
    next.battleState!.playerCombatant.hp = 37;
    const record = createRemoteRecord(next);
    const battleEvents = [{ type: 'damage', actorId: 'training-wolf', targetId: 'player', actionId: 'attack', amount: 3, critical: false, text: line }];
    await route.fulfill({ json: { success: true, message: '', stateChanged: true, data: { save: record.game, record, battleEvents } } });
  });
  await page.goto('/battle');
  return page.getByTestId('battle-dialogue').getByText(line);
}

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 402, height: 874 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const [name, portrait, companion] of [
      ['Corrupted Forest Wolf', '/assets/characters/Cas-Oravita.webp', true],
      ['被星海吞噬的远古腐化森林巨狼首领', '', false],
    ] as const) {
      test(`the line of ${name} keeps its name in one row and its bars in view`, async ({ page }) => {
        const line = await openLongBattle(page, { name, portrait, companion });
        await page.getByTestId('battle-action-attack').click();
        await clickEnemy(page);
        await expect(line).toBeVisible();
        await expect(focused(page)).toHaveCount(1);
        expect((await page.getByTestId('battle-dialogue-name').boundingBox())!.height, 'less than two rows').toBeLessThan(48);
        const shown = page.getByTestId('battle-enemy-status').getByText(name, { exact: true });
        expect(await shown.evaluate((element) => element.scrollWidth - element.clientWidth), 'cut from the name above the bars').toBeLessThanOrEqual(0);
        // The camera is still moving towards the enemy.
        await expect(() => expectNoLocatorOverlap(page.getByTestId('battle-dialogue'), page.getByTestId('battle-enemy-status'), 'line and bars')).toPass();
      });
    }

    test('the button that resets the camera stays in one place while the enemy speaks and skills are open', async ({ page }) => {
      const line = await openLongBattle(page, { name: 'Corrupted Forest Wolf', portrait: '/assets/characters/Cas-Oravita.webp', companion: true });
      const reset = page.getByRole('button', { name: 'Reset camera position' });
      await clickEnemy(page);
      const place = (await reset.boundingBox())!;
      expect(Math.min(place.width, place.height)).toBeGreaterThanOrEqual(44);
      await page.getByTestId('battle-action-attack').click();
      await expect(line).toBeVisible();
      await reset.click({ trial: true });
      await page.getByTestId('battle-action-skill').click();
      await expect(page.getByRole('button', { name: /Basic Strike/ })).toBeVisible();
      // The pointer that rested on it has made it larger for a moment.
      await expect.poll(() => reset.boundingBox()).toEqual(place);
      await reset.click();
      await expect(focused(page)).toHaveCount(0);
    });

    test('a long answer of an ally leaves the button that resets the camera within reach', async ({ page }) => {
      await openBattle(page, '/assets/characters/Cas-Oravita.webp');
      await page.route('**/api/codex/v1/messages**', (route) => route.fulfill({ json: { nextCursor: null, messages: [
        { id: 'long', runId: 'long', threadId: 'character:anify-lynn', role: 'assistant', content: 'Mind its left paw. '.repeat(40), createdAt: new Date(0).toISOString() },
      ] } }));
      await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 1, timeout: 30_000 });
      await page.mouse.click(viewport.width / 2 - viewport.height * 0.123, viewport.height * 0.44);
      await expect(page.getByTestId('battle-dialogue').getByText('Mind its left paw.')).toBeVisible();
      const reset = page.getByRole('button', { name: 'Reset camera position' });
      await reset.click();
      await expect(reset).toHaveCount(0);
    });
  });
}

test('the line of an enemy appears once and does not start again when the battle or the choice of the player changes', async ({ page }) => {
  const line = await openLongBattle(page, { name: 'Corrupted Forest Wolf', portrait: '/assets/characters/Cas-Oravita.webp', companion: false });
  await page.getByTestId('battle-action-attack').click();
  await clickEnemy(page);
  await expect(line).toBeVisible();
  const shown = await line.elementHandle();
  await page.getByTestId('battle-action-skill').click();
  await expect(page.getByRole('button', { name: /Basic Strike/ })).toBeVisible();
  // Longer than a change of bubbles takes.
  await page.waitForTimeout(600);
  expect(await shown!.evaluate((element) => element.isConnected)).toBe(true);
});

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
  for (const failed of [false, true]) {
    test(`the words of the player stay until the ally ${failed ? 'fails to answer, with the reason' : 'answers'} at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openBattle(page, '/assets/characters/Cas-Oravita.webp');
      let answer = () => {};
      const answered = new Promise<void>((resolve) => { answer = resolve; });
      const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', ...data })}\n\n`;
      await page.route('**/api/codex/v1/runs/e2e-run/events', async (route) => {
        await answered;
        await route.fulfill({ contentType: 'text/event-stream', body: failed
          ? event('run.failed', { status: 'failed', error: 'RUN_TIMEOUT' })
          : event('message.completed', { messageId: 'm', text: 'I will go left.' }) + event('run.completed', { status: 'completed' }) });
      });
      await page.route('**/api/codex/v1/runs/e2e-run', (route) => route.fulfill({ json: {
        runId: 'e2e-run', thread: { id: 'character:anify-lynn', kind: 'character' },
        ...(failed ? { status: 'failed', error: 'RUN_TIMEOUT', finalResponse: null } : { status: 'completed', error: null, finalResponse: 'I will go left.' }),
      } }));
      await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 1, timeout: 30_000 });
      await page.mouse.click(viewport.width / 2 - viewport.height * 0.123, viewport.height * 0.44);
      const input = page.getByTestId('battle-chat-input').getByRole('textbox');
      const dialogue = page.getByTestId('battle-dialogue');
      const words = dialogue.getByText('Which side do you take?');
      await input.fill('Which side do you take?');
      await input.press('Enter');

      await expect(dialogue.getByLabel('Typing')).toBeVisible();
      // Longer than a change of bubbles takes.
      await page.waitForTimeout(600);
      await expect(words).toBeVisible();
      answer();
      if (failed) {
        await expect(dialogue.getByText('AI response timed out. Please retry.')).toBeVisible();
        await expect(words).toBeVisible();
      } else {
        await expect(dialogue.getByText('I will go left.')).toBeVisible();
        await expect(words).toHaveCount(0);
      }
      await expect(dialogue.getByLabel('Typing')).toHaveCount(0);
      await expect(input).toBeEnabled();
    });
  }
}
