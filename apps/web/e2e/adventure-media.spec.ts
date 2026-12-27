import { expect, test, type Request } from '@playwright/test';

import { installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { PICTURE } from './fixtures/page';
import { servePagedMessages } from './fixtures/pagedMessages';
import { createBaseSave } from './fixtures/save';
import { Shell } from './fixtures/shell';
import { sse } from './fixtures/stream';

/** Adventure page on a Shell whose media runs only do what the test says. */
const mediaShell = (text = '') => new Shell(createBaseSave(), (run) => { run.text = text; });

test('first media submissions never overlap in the Shell, use independent threads and restore both Engine tasks after reload', async ({ page }) => {
  const shell = mediaShell();
  shell.hold = true;
  await shell.install(page);
  // Engine lists a render before the run that submitted it ends.
  await page.route('**/api/codex/v1/runs', (route) => {
    const kind = route.request().postDataJSON().input.split('-').at(-1);
    shell.tasks.push(shell.task(shell.tasks.length + 1, { kind, status: 'queued' }));
    return route.fallback();
  });
  await page.goto('/adventure');
  const imageButton = page.getByTestId('adventure-summary-button');
  const videoButton = page.getByTestId('adventure-video-button');
  const quickActions = page.getByTestId('adventure-quick-actions-toggle');
  const panel = page.getByTestId('adventure-quick-actions');
  await expect(page.getByTestId('background-music-button')).toHaveCount(0);
  await expect(quickActions).toHaveAttribute('aria-pressed', 'false');
  await quickActions.click();
  await expect(quickActions).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button')).toHaveCount(6);
  await expect(page.getByTestId('adventure-history')).toBeHidden();
  await quickActions.click();
  await expect(page.getByTestId('adventure-history')).toBeVisible();
  await quickActions.click();
  await panel.getByRole('button', { name: 'Turn off music' }).click();
  await expect(panel).toBeHidden();
  await expect(quickActions).toHaveAttribute('aria-pressed', 'false');
  await quickActions.click();
  await panel.getByRole('button', { name: 'Turn on music' }).click();
  await expect(page.getByTestId('adventure-history')).toBeVisible();
  await quickActions.click();
  await expect(imageButton).toBeEnabled();
  await imageButton.click();
  await expect(panel).toBeHidden();
  await expect(imageButton).toBeDisabled();
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(1);
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await quickActions.click();
  // The image run still holds the only Shell slot, so the video waits instead of failing with 429.
  await expect(videoButton).toBeDisabled();
  expect(shell.posts).toHaveLength(1);
  shell.active!.finish();
  await expect(videoButton).toBeEnabled();
  // The image is still rendering in Engine, which holds no run.
  await expect(page.getByTestId('adventure-media-pending-image')).toHaveCount(1);
  await expect(imageButton).toBeDisabled();
  await videoButton.click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(2);
  await expect(videoButton).toBeDisabled();
  await expect.poll(() => shell.posts.map(({ input, status }) => [input, status])).toEqual([['$anify-adventure-image', 200], ['$anify-adventure-video', 200]]);
  for (const { input, plugins, thread } of shell.posts) {
    expect(plugins).toContain('anify-gm');
    expect(thread).toEqual({ id: `gm:media:${shell.save.adventure!.sessionId}:${input.split('-').at(-1)}` });
  }
  shell.active!.finish();
  await page.reload();
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(2);
  await expect(page.getByText('Scene 1.', { exact: true })).toBeVisible();
  await expect(page.getByText('Scene 2.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page.getByRole('button', { name: /Set (image|video) as chat background/u })).toHaveCount(0);
  await page.route('https://assets.test/**', (route) => route.fulfill(PICTURE));
  shell.tasks[0] = shell.task(1, { url: 'https://assets.test/generated.png' });
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(1);
  shell.tasks[1] = shell.task(2, { kind: 'video', status: 'failed', error: 'Generation failed or was interrupted.' });
  await expect(page.getByRole('alert').filter({ hasText: 'Generation failed or was interrupted.' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(0);
  expect(shell.posts).toHaveLength(2);
});

test('the page moves to the picture that the player asked for, which stands below the story', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 });
  const shell = mediaShell();
  await shell.install(page);
  await page.route('**/api/codex/v1/runs', (route) => {
    shell.tasks.push(shell.task(1, { status: 'queued' }));
    return route.fallback();
  });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { messages: [{
    id: 'story', runId: 'story', threadId: 'gm:e2e-adventure', role: 'assistant', createdAt: new Date(0).toISOString(),
    content: 'The path goes on.\n\n'.repeat(20),
  }], nextCursor: null } }));
  await page.goto('/adventure');
  await expect(page.getByText('The path goes on.').last()).toBeInViewport();
  // The player reads the start again.
  await page.getByTestId('adventure-history').evaluate((element) => { element.scrollTop = 0; });
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-summary-button').click();
  await expect(page.getByTestId('adventure-media-pending-image')).toBeInViewport({ ratio: 0.5 });
});

test('a task that lands after its conversation is polled until it ends, then only renewed, and never once the page is left', async ({ page }) => {
  await page.clock.install();
  const shell = mediaShell('Queued.');
  const task = (number: number, status: string, url: string | null = null) => shell.task(number, { status, url, error: status === 'failed' ? 'Generation failed.' : null });
  let reads = 0;
  await shell.install(page);
  await page.route('https://assets.test/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/api/v1/adventure-media?**', (route) => { reads += 1; return route.fallback(); });
  const button = page.getByTestId('adventure-summary-button');
  const pending = page.getByTestId('adventure-media-pending-image');
  const unanswered = new Set<Request>();
  page.on('request', (request) => { if (request.url().includes('/api/')) unanswered.add(request); });
  for (const end of ['requestfinished', 'requestfailed'] as const) page.on(end as 'requestfinished', (request) => unanswered.delete(request));
  // Small steps that wait for their answers, so a timer set by an answer still counts from that answer.
  const pass = async (seconds: number, step = seconds < 60 ? 1 : 10) => {
    for (let i = 0; i < seconds; i += step) {
      await page.clock.runFor(step * 1000);
      await page.waitForTimeout(20);
      if (unanswered.size === 0) continue;
      await expect.poll(() => unanswered.size, { intervals: [20] }).toBe(0);
      await page.waitForTimeout(20);
    }
  };
  const readsDuring = async (seconds: number) => { const before = reads; await pass(seconds); return reads - before; };
  const generate = async () => {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await expect(button).toBeEnabled();
    const before = shell.posts.length;
    await button.click();
    await expect.poll(() => shell.posts.length).toBe(before + 1);
    await expect(button).toBeEnabled();
  };

  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await pass(5);
  expect(await readsDuring(20)).toBe(0);
  await generate();
  await pass(4);
  shell.tasks.push(task(1, 'queued'));
  await pass(3);
  await expect(pending).toBeVisible();
  // One read every four seconds while it renders, and none but the renewal afterwards.
  expect(await readsDuring(40)).toBe(10);
  shell.tasks[0] = task(1, 'completed', 'https://assets.test/one.png');
  await pass(5);
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
  expect(await readsDuring(240)).toBe(0);
  expect(await readsDuring(60)).toBe(1);
  // A page that was asleep missed its renewal, so coming back to it reads the list.
  const beforeFocus = reads;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await pass(5);
  expect(reads - beforeFocus).toBe(1);

  // With a finished card the next poll used to be five minutes away.
  await generate();
  shell.tasks.push(task(2, 'queued'));
  await pass(7);
  await expect(pending).toBeVisible();
  expect(await readsDuring(20)).toBe(5);
  shell.tasks.splice(0, 2, task(1, 'failed'), task(2, 'failed'));
  await pass(5);
  await expect(page.getByTestId('adventure-media-failed')).toHaveCount(2);
  expect(await readsDuring(400)).toBe(0);

  // Leaving drops the poll and the checks that were still due.
  await generate();
  shell.tasks.push(task(3, 'queued'));
  await pass(2);
  await expect(pending).toBeVisible();
  await page.evaluate(() => window.history.pushState({}, '', '/settings'));
  await expect(page.getByTestId('adventure-media-failed')).toHaveCount(0);
  expect(await readsDuring(30)).toBe(0);
  expect(shell.posts).toHaveLength(3);
});

test('an image the GM made shows at once, even when the next tool starts in the same chunk of the stream', async ({ page }) => {
  const shell = new Shell();
  await shell.install(page);
  shell.hold = true;
  await page.route('https://assets.test/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/api/codex/v1/runs/run-1/events', (route) => {
    // The turn goes on after the first chunk, so only the event itself can bring the image.
    if (shell.tasks.length) return;
    shell.tasks.push(shell.task(1, { url: 'https://assets.test/one.png' }));
    const progress = (tool: string, state: string): [string, object] => ['run.progress', { runId: 'run-1', progress: { phase: 'tool', state, tool } }];
    return route.fulfill(sse(progress('anify_generate_adventure_image', 'completed'), progress('anify_apply_gm_resolution', 'in_progress')));
  });
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByTestId('codex-run-status')).toContainText('Saving');
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
});

test('each picture and video stays with the step that made it, during play, after a reload and among earlier messages', async ({ page }) => {
  const shell = new Shell(createBaseSave(), (run) => { run.text = `Answer to ${run.input}.`; });
  const gm = shell.save.adventure!.gmThreadId!;
  const step = (input: string) => { shell.start(gm, input).finish(); };
  const made = (kind: string) => shell.tasks.push(shell.task(shell.tasks.length + 1, { kind, url: 'https://assets.test/made' }));
  step('Step one');
  made('image');
  step('Step two');
  await shell.install(page);
  await page.route('https://assets.test/**', (route) => route.fulfill(PICTURE));
  await page.goto('/adventure');
  const story = async () => (await page.getByTestId('adventure-history').innerText()).split(/\n+/u).filter((line) => /^(?:Step|Answer|Scene)/u.test(line));
  const before = ['Step one', 'Answer to Step one.', 'Scene 1.', 'Step two', 'Answer to Step two.'];
  await expect.poll(story).toEqual(before);

  // The GM makes a video in the middle of the third step, which another step follows.
  shell.hold = true;
  const send = async (text: string) => {
    await page.getByTestId('adventure-chat-input').getByRole('textbox').fill(text);
    await page.getByTestId('adventure-chat-input').getByRole('textbox').press('Enter');
    await expect.poll(() => shell.inputs.at(-1)).toBe(text);
  };
  await send('Step three');
  made('video');
  shell.active!.tool = 'anify_generate_adventure_video';
  shell.active!.finish();
  const third = [...before, 'Step three', 'Answer to Step three.', 'Scene 2.'];
  await expect.poll(story).toEqual(third);
  await send('Step four');
  await expect.poll(story).toEqual([...third, 'Step four']);
  shell.active!.finish();
  const all = [...third, 'Step four', 'Answer to Step four.'];
  await expect.poll(story).toEqual(all);
  await page.reload();
  await expect.poll(story).toEqual(all);

  // Scene 1 waits for its own step, which is above the loaded messages.
  const message = (id: string, role: string, content: string, at: number) => ({ id, role, content, createdAt: new Date(at).toISOString() });
  await servePagedMessages(page, { [gm]: [
    message('one', 'user', 'Step one', 10_000), message('one-answer', 'assistant', 'Answer to Step one.', 15_000),
    ...Array.from({ length: 48 }, (_, i) => message(`filler-${i}`, i % 2 ? 'assistant' : 'user', `Filler ${i}. ${'Long story. '.repeat(20)}`, 20_000 + i)),
    message('three', 'user', 'Step three', 30_000), message('three-answer', 'assistant', 'Answer to Step three.', 35_000),
  ] });
  await page.reload();
  await expect.poll(story).toEqual(['Step three', 'Answer to Step three.', 'Scene 2.']);
  await page.getByTestId('earlier-messages').scrollIntoViewIfNeeded();
  await expect.poll(story).toEqual(['Step one', 'Answer to Step one.', 'Scene 1.', 'Step three', 'Answer to Step three.', 'Scene 2.']);
});

test('a cancelled picture or video leaves no failure behind, whether or not its conversation answers', async ({ page }) => {
  const shell = mediaShell();
  await shell.install(page);
  await page.goto('/adventure');
  const session = shell.save.adventure!.sessionId;
  const cancels: string[] = [];
  let ends = false;
  await page.route(/\/cancel$/u, async (route) => {
    const path = new URL(route.request().url()).pathname.split('/').at(-2)!;
    cancels.push(path);
    const run = shell.active;
    if (path === run?.runId) {
      run.cancelled = true;
      if (ends) {
        const told = page.waitForResponse(`**/runs/${path}`);
        run.finish();
        await told;
      }
    } else {
      const task = shell.tasks.find(({ task_id }) => task_id === path)!;
      Object.assign(task, { status: 'failed', error: 'Generation cancelled.' });
    }
    await route.fulfill({ json: {} });
  });
  const submit = async (button: string) => {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await page.getByTestId(button).click();
  };
  const cancel = (kind: string) => page.getByTestId(`adventure-media-cancel-${kind}`).click();
  const failed = page.getByTestId('adventure-media-failed');

  // Another page submits the same picture first.
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  const other = shell.start(`gm:media:${session}:image`, '$anify-adventure-image');
  await submit('adventure-summary-button');
  await expect.poll(() => shell.posts.map(({ status }) => status)).toEqual([409]);
  shell.tasks.push(shell.task(1, { status: 'running' }));
  other.finish();
  const refused = page.getByText('The previous submission is still running.');
  await expect(refused).toBeVisible();
  await cancel('image');
  await expect(failed).toHaveCount(1);
  await expect(refused).toHaveCount(0);
  expect(cancels).toEqual([shell.tasks[0].task_id]);

  shell.hold = true;
  // Engine lists the video once it is submitted. Listed before, a read in between would rightly close the button.
  await page.route('**/api/codex/v1/runs', (route) => {
    shell.tasks.push(shell.task(shell.tasks.length + 1, { kind: 'video', status: 'queued' }));
    return route.fallback();
  });
  for (const [count, answers] of [[2, false], [3, true]] as const) {
    ends = answers;
    await submit('adventure-video-button');
    await cancel('video');
    await expect(failed).toHaveCount(count);
    await expect(page.getByRole('alert')).toHaveCount(count);
    await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
    expect(cancels.slice(-2)).toEqual([`run-${count}`, shell.tasks[count - 1].task_id]);
    shell.active?.finish();
  }
});

test('media request errors are visible and leave the controls usable', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBaseSave() });
  await page.route('**/api/codex/v1/runs', (route) => route.fulfill({ status: 503, json: { error: 'Media runtime unavailable' } }));
  await page.goto('/adventure');
  const button = page.getByTestId('adventure-summary-button');
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole('alert').filter({ hasText: 'The server is temporarily unavailable.' })).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(page.getByTestId('adventure-media-wait-image')).toHaveCount(0);
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(0);
});

test('selecting generated media keeps the actual result as the immersive background and renews its URL', async ({ page }) => {
  await page.clock.install();
  const shell = new Shell();
  const imageUrl = 'https://assets.test/api/v1/adventure-media/1/asset?signature=first';
  const videoUrl = 'https://assets.test/api/v1/adventure-media/2/asset?expires=9999999999&signature=video';
  shell.opening = `${openingNarrative}\n\nThe crystals illuminate the next step.`;
  shell.tasks.push(shell.task(1, { url: imageUrl }), shell.task(2, { kind: 'video', url: videoUrl }),
    shell.task(3, { url: 'https://assets.test/scene.png', illustration: { operation_id: 'scene', turn_number: 1 } }));
  await shell.install(page);
  await page.route('https://assets.test/**', (route) => route.fulfill(PICTURE));
  await page.goto('/adventure');
  // The picture that GM draws for a step belongs behind the text, not among the pictures the player asked for.
  await expect(page.getByRole('button', { name: /^Set (image|video) as chat background$/u })).toHaveCount(2);
  await page.getByRole('button', { name: 'Set image as chat background' }).click();
  const backgroundImage = page.locator('div[aria-hidden="true"] > img');
  await expect(backgroundImage).toHaveAttribute('src', imageUrl);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(backgroundImage).toHaveAttribute('src', imageUrl);
  // Let SWR's initial request deduplication expire before advancing its
  // independent refresh timer (fastForward fires overdue timers only once).
  await page.clock.runFor(2500);
  const renewedUrl = imageUrl.replace('signature=first', 'signature=renewed');
  shell.tasks[0] = shell.task(1, { url: renewedUrl });
  // A link that is still good stays, so that a video on screen does not start again.
  shell.tasks[1] = shell.task(2, { kind: 'video', url: videoUrl.replace('signature=video', 'signature=other') });
  await page.clock.fastForward(10 * 60 * 1000 + 1000);
  await expect(backgroundImage).toHaveAttribute('src', renewedUrl);
  await page.getByRole('button', { name: 'Return to chat' }).click();
  await page.getByRole('button', { name: 'Set video as chat background' }).click();
  await expect(page.locator('div[aria-hidden="true"] > video')).toHaveAttribute('src', videoUrl);
});

test('reusing a completed task ends submission without a new creation timestamp or duplicate card', async ({ page }) => {
  const shell = new Shell(createBaseSave(), (run) => { run.text = `[ADVENTURE_MEDIA: ${JSON.stringify(result)}]`; });
  const task = shell.task(1, { url: 'https://assets.test/existing.png' });
  const { adventure_session_id: _session, created_at: _created, updated_at: _updated, ...result } = task;
  shell.tasks.push(task);
  shell.hold = true;
  await shell.install(page);
  await page.route('https://assets.test/**', (route) => route.fulfill(PICTURE));
  await page.goto('/adventure');
  const button = page.getByTestId('adventure-summary-button');
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await expect(button).toBeEnabled();
    await button.click();
    await expect(button).toBeDisabled();
    await expect(page.getByTestId('adventure-media-wait-image')).toBeVisible();
    shell.active!.finish();
    await expect(button).toBeEnabled();
    await expect(page.getByTestId('adventure-media-wait-image')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Set image as chat background' })).toHaveCount(1);
  }
  const thread = { id: `gm:media:${shell.save.adventure!.sessionId}:image` };
  expect(shell.posts.map((post) => post.thread)).toEqual([thread, thread]);
});

for (const narrative of ['门开了。', '']) {
  test(`immersive mode can exit with ${narrative ? 'a short narrative' : 'no narrative'}`, async ({ page }) => {
    const shell = new Shell();
    const url = 'https://assets.test/short-scene.png';
    shell.opening = `${narrative}\n[CHOICES: ${JSON.stringify(shell.save.adventure!.choices)}]`;
    shell.tasks.push(shell.task(1, { url }));
    await shell.install(page);
    await page.route(url, (route) => route.fulfill(PICTURE));
    await page.goto('/adventure');
    await page.getByRole('button', { name: 'Set image as chat background' }).click();
    if (narrative) await expect(page.getByText(narrative, { exact: true })).toBeVisible();
    // The strip an iPhone keeps for its home gesture.
    await page.evaluate(() => document.documentElement.style.setProperty('--mobile-safe-bottom', '34px'));
    const exit = (await page.getByRole('button', { name: 'Return to chat' }).boundingBox())!;
    expect(exit.y + exit.height).toBeLessThanOrEqual(page.viewportSize()!.height - 34);
    await page.getByRole('button', { name: 'Return to chat' }).click();
    await expect(page.getByTestId('adventure-chat-input')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
    await expect(page.locator('div[aria-hidden="true"] > img')).not.toHaveAttribute('src', url);
  });
}

test('an unfinished media submission recovers from thread history without resubmission', async ({ page }) => {
  const shell = new Shell();
  const run = shell.start(`gm:media:${shell.save.adventure!.sessionId}:image`, '$anify-adventure-image');
  await shell.install(page);
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-media-wait-image')).toBeVisible();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  // The recovered run still holds the only Shell slot; a video submitted now would be refused with 429.
  await expect(page.getByTestId('adventure-video-button')).toBeDisabled();
  run.finish();
  await expect(page.getByTestId('adventure-media-pending-image')).toBeVisible();
  await expect(page.getByTestId('adventure-video-button')).toBeEnabled();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  await expect(page.getByTestId('adventure-media-wait-image')).toHaveCount(0);
  expect(shell.posts).toEqual([]);
});
