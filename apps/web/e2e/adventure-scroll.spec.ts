import { expect, test, type Page } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

const narrative = Array.from({ length: 25 }, (_, index) => `Forest path ${index + 1}. The lantern lights the way through the ancient trees.`).join('\n\n');

type StreamWindow = Window & {
  adventureStream?: ReadableStreamDefaultController<Uint8Array>;
};

async function emit(page: Page, type: string, data: Record<string, unknown>, close = false) {
  await page.evaluate(({ type, data, close }) => {
    const stream = (window as StreamWindow).adventureStream!;
    stream.enqueue(new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify({ runId: 'e2e-run', messageId: 'reply', ...data })}\n\n`));
    if (close) stream.close();
  }, { type, data, close });
}

async function geometry(page: Page) {
  return page.getByTestId('adventure-history').evaluate(viewport => {
    const messages = viewport.querySelectorAll('[data-testid="adventure-message"]');
    const input = messages[messages.length - 1];
    const rect = input.getBoundingClientRect();
    return {
      centerOffset: rect.top + rect.height / 2 - viewport.getBoundingClientRect().top - viewport.clientHeight / 2,
      scrollTop: viewport.scrollTop,
    };
  });
}

/** Open an adventure whose runs answer only what the test emits. */
async function openAdventure(page: Page, opening: string) {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const shell = { finalResponse: '', tasks: [] as unknown[] };
  const messages = [{ id: 'opening', role: 'assistant', content: opening }];
  let runCount = 0;
  await page.route('**/api/v1/player/save', route => route.fulfill({ json: { initialized: true, record: createRemoteRecord(save) } }));
  await page.route('**/api/v1/adventure-media?**', route => route.fulfill({ json: { tasks: shell.tasks } }));
  await page.route('**/api/codex/v1/runs', route => {
    save.adventure!.turnCount++;
    return route.fulfill({ json: { runId: `scroll-${++runCount}`, status: 'queued', thread: { id: save.adventure!.gmThreadId } } });
  });
  await page.route('**/api/codex/v1/messages?**', route => route.fulfill({ json: { messages, nextCursor: null } }));
  await page.addInitScript(() => {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      if (/\/api\/codex\/v1\/runs\/scroll-\d+\/events$/.test(String(args[0]))) {
        return new Response(new ReadableStream<Uint8Array>({
          start(controller) { (window as StreamWindow).adventureStream = controller; },
        }), { headers: { 'content-type': 'text/event-stream' } });
      }
      return originalFetch(...args);
    };
  });
  await page.route('**/api/codex/v1/runs/scroll-*', route => route.fulfill({ json: {
    runId: 'e2e-run', status: 'completed', finalResponse: shell.finalResponse, thread: { id: 'gm:e2e-adventure', kind: 'gm' },
  } }));
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-message')).toHaveCount(1);
  return { save, shell, messages };
}

for (const [width, opening] of [[1280, narrative], [390, 'You enter the forest.']] as const) {
  test(`adventure centers input once and preserves manual reading during streaming (${width}px, ${opening === narrative ? 'long' : 'short'} history)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const { shell } = await openAdventure(page, opening);
    await expectAnswerFromStart(page);
    await page.getByRole('textbox').fill('Inspect the lantern');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByTestId('adventure-message').last()).toHaveText('Inspect the lantern');
    await expect.poll(async () => Math.abs((await geometry(page)).centerOffset)).toBeLessThan(2);
    const centered = (await geometry(page)).scrollTop;
    await expect.poll(() => page.evaluate(() => !!(window as StreamWindow).adventureStream)).toBe(true);
    await emit(page, 'message.delta', { delta: 'The lantern glows.' });
    await expect(page.getByText('The lantern glows.', { exact: true })).toBeVisible();
    expect(Math.abs((await geometry(page)).scrollTop - centered)).toBeLessThan(2);
    await emit(page, 'message.delta', { delta: `\n\n${narrative}` });
    await expect(page.getByTestId('adventure-response')).toContainText('Forest path 25.');
    expect(Math.abs((await geometry(page)).scrollTop - centered)).toBeLessThan(2);

    const viewport = page.getByTestId('adventure-history');
    await viewport.hover();
    await page.mouse.wheel(0, 250);
    await expect.poll(async () => (await geometry(page)).scrollTop).toBeGreaterThan(centered + 100);
    const manual = (await geometry(page)).scrollTop;
    await emit(page, 'message.delta', { delta: '\n\nYou reach the gate.' });
    await expect(page.getByTestId('adventure-response')).toContainText('You reach the gate.');
    expect(Math.abs((await geometry(page)).scrollTop - manual)).toBeLessThan(2);
    shell.finalResponse = `The lantern glows.\n\n${narrative}\n\nYou reach the gate.`;
    await emit(page, 'run.completed', { text: shell.finalResponse }, true);
    await expect(page.getByRole('textbox')).toBeEnabled();
    expect(Math.abs((await geometry(page)).scrollTop - manual)).toBeLessThan(2);

    // A new choice centers again; a short completed reply must retain its space.
    await page.getByTestId('adventure-choice-0').click();
    await expect.poll(async () => Math.abs((await geometry(page)).centerOffset)).toBeLessThan(2);
    const nextCentered = (await geometry(page)).scrollTop;
    shell.finalResponse = 'The gate opens.';
    await emit(page, 'run.completed', { text: shell.finalResponse }, true);
    await expect(page.getByRole('textbox')).toBeEnabled();
    expect(Math.abs((await geometry(page)).scrollTop - nextCentered)).toBeLessThan(2);
  });
}

/** Where the answer of the latest turn is, seen from the top of the reading area. */
async function answer(page: Page) {
  return page.getByTestId('adventure-history').evaluate(viewport => {
    const parts = viewport.querySelectorAll('[data-testid="adventure-response"] > [data-testid="adventure-message"]');
    const from = viewport.getBoundingClientRect().top;
    // Where the check card leaves no room for two lines (56px) of the story, the answer starts at the story.
    const [first, story = first] = parts;
    const room = viewport.clientHeight - (story.getBoundingClientRect().top - first.getBoundingClientRect().top);
    return {
      start: (room < Math.min(56, story.getBoundingClientRect().height) ? story : first).getBoundingClientRect().top - from,
      end: parts[parts.length - 1].getBoundingClientRect().bottom - from,
      height: viewport.clientHeight,
    };
  });
}

/** An answer that fits is on screen as a whole, a longer one from its first line. */
async function expectAnswerFromStart(page: Page) {
  await expect(async () => {
    const { start, end, height } = await answer(page);
    expect(start).toBeGreaterThan(-2);
    if (end > height + 2) expect(start).toBeLessThan(6);
  }).toPass({ timeout: 5000 });
}

const check = `[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'failure', title: 'Perception', description: '8 vs DC 12 — failure.' })}]`;

// The smallest phone, where the choices cover the most of an answer.
for (const immersive of [false, true]) {
  test(`a finished turn shows its answer from the start (320x568, ${immersive ? 'immersive' : 'normal'})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const { save, shell, messages } = await openAdventure(page, narrative);
    const choice = page.getByTestId('adventure-choice-0');
    if (immersive) {
      await page.getByTestId('adventure-quick-actions-toggle').click();
      await page.getByTestId('adventure-immersive-mode-toggle').click();
      await expect(choice).toHaveCount(0);
      // The panel takes a moment to shrink to a quarter of the screen.
      await expect.poll(() => page.getByTestId('adventure-history').evaluate(element => element.clientHeight)).toBeLessThan(568 / 4);
      await page.waitForTimeout(100);
    }
    const viewport = page.getByTestId('adventure-history');
    const input = page.getByRole('textbox');
    const turn = async (story: string, whileRunning?: () => Promise<void>) => {
      await page.evaluate(() => { delete (window as StreamWindow).adventureStream; });
      await input.fill('Inspect the lantern');
      await input.press('Enter');
      await expect.poll(() => page.evaluate(() => !!(window as StreamWindow).adventureStream)).toBe(true);
      await expect.poll(async () => Math.abs((await geometry(page)).centerOffset)).toBeLessThan(2);
      shell.finalResponse = `${check}\n${story}`;
      await emit(page, 'message.delta', { delta: shell.finalResponse });
      await whileRunning?.();
      await emit(page, 'run.completed', { text: shell.finalResponse }, true);
      await expect(input).toBeEnabled();
      if (!immersive) await expect(choice).toBeEnabled();
    };

    for (const story of [narrative, 'The lantern glows.']) {
      await turn(story);
      await expectAnswerFromStart(page);
    }

    // A picture that arrives later goes below the text being read. Immersive mode shows it behind the page instead.
    if (!immersive) {
      const { start } = await answer(page);
      shell.tasks = [{
        task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', kind: 'image', status: 'queued', summary: 'The forest.', prompt: 'A forest.',
        error: null, url: null, adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
      }];
      await expect(async () => {
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(page.getByTestId('adventure-response')).toContainText('The forest.', { timeout: 500 });
      }).toPass();
      expect(Math.abs((await answer(page)).start - start)).toBeLessThan(2);
    }

    // A player who went back to older text stays there when the turn ends.
    let top = 0;
    await turn(narrative, async () => {
      await viewport.hover();
      await page.mouse.wheel(0, -400);
      await expect.poll(async () => (await geometry(page)).centerOffset).toBeGreaterThan(398);
      top = (await geometry(page)).scrollTop;
    });
    expect(Math.abs((await geometry(page)).scrollTop - top)).toBeLessThan(2);

    messages.push({ id: 'choice', role: 'user', content: 'Inspect the lantern' }, { id: 'answer', role: 'assistant', content: shell.finalResponse });
    await page.reload();
    await expect(page.getByTestId('adventure-message')).toHaveCount(4);
    await expectAnswerFromStart(page);
  });
}

test('reload and return from immersive mode restore the latest turn after asynchronous history loads', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/codex/v1/messages?**', async route => {
    await new Promise(resolve => setTimeout(resolve, 150));
    await route.fulfill({ json: { messages: [
      { id: 'user', role: 'user', content: 'An earlier choice' },
      { id: 'opening', role: 'assistant', content: narrative },
    ], nextCursor: null } });
  });
  await page.route('https://assets.test/scene.png', route => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
  }));
  await page.route('**/api/v1/adventure-media?**', async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.fulfill({ json: { tasks: [{
      task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', kind: 'image', status: 'completed',
      summary: 'The forest.', prompt: 'A forest.', error: null, url: 'https://assets.test/scene.png',
      adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
    }] } });
  });
  await page.goto('/adventure');
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
    await expectAnswerFromStart(page);
    await page.getByTestId('adventure-history').evaluate(element => { element.scrollTop = 0; });
  }
  await page.getByRole('button', { name: 'Set image as chat background' }).click();
  await expect(page.getByTestId('adventure-history')).toHaveCount(0);
  await page.getByRole('button', { name: 'Return to chat' }).click();
  await expectAnswerFromStart(page);
});
