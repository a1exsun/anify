import { expect, test, type Request } from '@playwright/test';
import { installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

test('first media submissions never overlap in the Shell, use independent threads and restore both Engine tasks after reload', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const gmThreadId = save.adventure!.gmThreadId!;
  const history: Array<{ id: string; role: string; content: string; runId?: string }> = [{
    id: 'opening', role: 'assistant',
    content: `${openingNarrative}\n[CHOICES: ${JSON.stringify(save.adventure!.choices)}]`,
  }];
  const requests: Array<{ input: string; plugins: string[]; thread: { id?: string; mode?: string } }> = [];
  const retiredRequests: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/v1\/player\/(summary|image|video)(?:\/|$)/u.test(new URL(request.url()).pathname)) retiredRequests.push(request.url());
  });
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { messages: history, nextCursor: null } }));
  const taskResults = new Map<string, Record<string, unknown>>();
  await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: [...taskResults.values()] } }));
  const results = new Map<string, string>();
  const threads = new Map<string, string>();
  const finishRun = new Map<string, () => void>();
  const runFinished = new Map<string, Promise<void>>();
  const refusedRuns: string[] = [];
  let completedEvents = 0;
  await page.route('**/api/codex/v1/runs', async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    // Shell attaches overlapping mode:new requests in the same plugin context.
    if (body.thread.mode === 'new' && results.size > 0) {
      return route.fulfill({ json: { runId: 'media-1', status: 'running', attached: true, thread: { id: threads.get('media-1') } } });
    }
    // Shell ships CODEX_SHELL_MAX_CONCURRENCY=1: a run on any other thread is refused until this one ends.
    if (finishRun.size > completedEvents) {
      refusedRuns.push(body.input);
      return route.fulfill({ status: 429, json: { error: 'Codex shell is at per-user concurrency capacity.', code: 'RUN_CAPACITY_REACHED' } });
    }
    const kind = body.input === '$anify-adventure-image' ? 'image' : 'video';
    const runId = `media-${requests.length}`;
    runFinished.set(runId, new Promise<void>((resolve) => { finishRun.set(runId, resolve); }));
    const result = { kind, status: 'queued', task_id: kind === 'image' ? 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf' : '504f320d-1357-49f4-a2fb-ff83f57570bc', error: null, summary: `Scene summary for ${kind}`, prompt: 'Moonlight in the clearing.', url: null };
    taskResults.set(result.task_id, { ...result, adventure_session_id: save.adventure!.sessionId, created_at: Date.now(), updated_at: Date.now() });
    const output = `**[ADVENTURE_MEDIA: ${JSON.stringify(result)}]**`;
    results.set(runId, output);
    threads.set(runId, body.thread.id ?? `gm:media-${kind}`);
    history.push({ id: `user:${runId}`, role: 'user', content: body.input, runId });
    history.push({ id: `assistant:${runId}`, role: 'assistant', content: output, runId });
    await route.fulfill({ json: { runId, status: 'queued', thread: { id: threads.get(runId) } } });
  });
  await page.route(/\/api\/codex\/v1\/runs\/media-\d+(?:\/events)?$/u, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const runId = path.split('/')[5];
    const text = results.get(runId);
    if (path.endsWith('/events')) {
      await runFinished.get(runId);
      completedEvents++;
      await route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text })}\n\n` });
    } else {
      await route.fulfill({ json: { runId, status: 'completed', finalResponse: text, thread: { id: threads.get(runId) } } });
    }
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
  expect(requests).toHaveLength(1);
  finishRun.get('media-1')!();
  await expect(videoButton).toBeEnabled();
  // The image is still rendering in Engine, which holds no run.
  await expect(page.getByTestId('adventure-media-pending-image')).toHaveCount(1);
  await expect(imageButton).toBeDisabled();
  await videoButton.click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(2);
  await expect(videoButton).toBeDisabled();
  expect(refusedRuns).toEqual([]);
  expect(requests.map(request => request.input)).toEqual(['$anify-adventure-image', '$anify-adventure-video']);
  for (const request of requests) {
    expect(request.plugins).toContain('anify-gm');
    const kind = request.input === '$anify-adventure-image' ? 'image' : 'video';
    expect(request.thread).toEqual({ id: `gm:media:${save.adventure!.sessionId}:${kind}` });
    expect(request.thread.id).not.toBe(gmThreadId);
  }
  finishRun.get('media-2')!();
  await expect.poll(() => completedEvents).toBe(2);
  await page.reload();
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(2);
  await expect(page.getByText('Scene summary for image', { exact: true })).toBeVisible();
  await expect(page.getByText('Scene summary for video', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await expect(page.getByRole('button', { name: /Set (image|video) as chat background/u })).toHaveCount(0);
  expect(retiredRequests).toEqual([]);
  expect(requests).toHaveLength(2);
  const imageId = 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf';
  taskResults.set(imageId, { ...taskResults.get(imageId), status: 'completed', url: 'https://assets.test/generated.png' });
  await page.route('https://assets.test/generated.png', (route) => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
  }));
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(1);
  const videoId = '504f320d-1357-49f4-a2fb-ff83f57570bc';
  taskResults.set(videoId, { ...taskResults.get(videoId), status: 'failed', error: 'Generation failed or was interrupted.' });
  await expect(page.getByRole('alert').filter({ hasText: 'Generation failed or was interrupted.' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId(/^adventure-media-pending-(image|video)$/u)).toHaveCount(0);
  expect(requests).toHaveLength(2);
});

test('a task that lands after its conversation is polled until it ends, then only renewed, and never once the page is left', async ({ page }) => {
  await page.clock.install();
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const tasks: Array<Record<string, unknown>> = [];
  const task = (id: string, status: string, url: string | null = null) => ({ task_id: `ce5002e5-cda2-4aed-ad63-dc1c62f228b${id}`, kind: 'image',
    status, url, error: status === 'failed' ? 'Generation failed.' : null, summary: `Scene ${id}.`, prompt: 'A scene.',
    adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000 });
  let reads = 0;
  let runs = 0;
  await page.route('https://assets.test/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/api/v1/adventure-media?**', (route) => { reads += 1; return route.fulfill({ json: { tasks } }); });
  await page.route('**/api/codex/v1/runs', (route) => route.fulfill({ json: { runId: `media-${++runs}`, status: 'queued', thread: { id: 'gm:media' } } }));
  await page.route(/\/api\/codex\/v1\/runs\/media-\d+(?:\/events)?$/u, (route) => {
    const runId = new URL(route.request().url()).pathname.split('/')[5];
    return route.request().url().endsWith('/events')
      ? route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text: 'Queued.' })}\n\n` })
      : route.fulfill({ json: { runId, status: 'completed', finalResponse: 'Queued.', thread: { id: 'gm:media' } } });
  });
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
    const before = runs;
    await button.click();
    await expect.poll(() => runs).toBe(before + 1);
    await expect(button).toBeEnabled();
  };

  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  await pass(5);
  expect(await readsDuring(20)).toBe(0);
  await generate();
  await pass(4);
  tasks.push(task('1', 'queued'));
  await pass(3);
  await expect(pending).toBeVisible();
  // One read every four seconds while it renders, and none but the renewal afterwards.
  expect(await readsDuring(40)).toBe(10);
  tasks[0] = task('1', 'completed', 'https://assets.test/one.png');
  await pass(5);
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
  expect(await readsDuring(240)).toBe(0);
  expect(await readsDuring(60)).toBe(1);

  // With a finished card the next poll used to be five minutes away.
  await generate();
  tasks.push(task('2', 'queued'));
  await pass(7);
  await expect(pending).toBeVisible();
  expect(await readsDuring(20)).toBe(5);
  tasks.splice(0, 2, task('1', 'failed'), task('2', 'failed'));
  await pass(5);
  await expect(page.getByTestId('adventure-media-failed')).toHaveCount(2);
  expect(await readsDuring(400)).toBe(0);

  // Leaving drops the poll and the checks that were still due.
  await generate();
  tasks.push(task('3', 'queued'));
  await pass(2);
  await expect(pending).toBeVisible();
  await page.evaluate(() => window.history.pushState({}, '', '/settings'));
  await expect(page.getByTestId('adventure-media-failed')).toHaveCount(0);
  expect(await readsDuring(30)).toBe(0);
  expect(runs).toBe(3);
});

test('an image the GM made shows at once, even when the next tool starts in the same chunk of the stream', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  let made = false;
  await page.route('https://assets.test/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: made ? [{
    task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228b1', kind: 'image', status: 'completed', url: 'https://assets.test/one.png', error: null,
    summary: 'The crystal gate.', prompt: 'A scene.', adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
  }] : [] } }));
  await page.route('**/api/codex/v1/runs/e2e-run', (route) => route.fulfill({ json: { runId: 'e2e-run', status: 'running' } }));
  await page.route('**/api/codex/v1/runs/e2e-run/events', (route) => {
    // The turn goes on after the first chunk, so only the event itself can bring the image.
    if (made) return;
    made = true;
    const progress = (id: number, tool: string, state: string) =>
      `id: ${id}\nevent: run.progress\ndata: ${JSON.stringify({ runId: 'e2e-run', progress: { phase: 'tool', state, tool } })}\n\n`;
    return route.fulfill({ contentType: 'text/event-stream', body:
      progress(1, 'anify_generate_adventure_image', 'completed') + progress(2, 'anify_apply_gm_resolution', 'in_progress') });
  });
  await page.goto('/adventure');
  await page.getByTestId('adventure-choice-0').click();
  await expect(page.getByTestId('codex-run-status')).toContainText('Saving');
  await expect(page.getByRole('button', { name: 'Set image as chat background' })).toBeVisible();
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
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const imageId = 'caa26db3-a2a4-4eef-9346-c736d490b677';
  const videoId = '1ce9332a-306d-4402-8dbe-1e92a995d75c';
  const imageUrl = `https://assets.test/api/v1/adventure-media/${imageId}/asset?signature=first`;
  const videoUrl = `https://assets.test/api/v1/adventure-media/${videoId}/asset?signature=video`;
  const result = (kind: 'image' | 'video', taskId: string, url: string) => ({
    kind, task_id: taskId, adventure_session_id: save.adventure!.sessionId, created_at: Date.now(), updated_at: Date.now(), status: 'completed', summary: 'The crystal gate and forest wolf.',
    prompt: 'A luminous crystal cavern.', url, error: null,
  });
  let imageResult = result('image', imageId, imageUrl);
  const videoResult = result('video', videoId, videoUrl);
  await page.route('https://assets.test/**', (route) => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
  }));
  await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: {
    messages: [
      { id: 'opening', role: 'assistant', content: `${openingNarrative}\n\nThe crystals illuminate the next step.\n[CHOICES: ${JSON.stringify(save.adventure!.choices)}]` },
    ], nextCursor: null,
  } }));
  await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: {
    tasks: [imageResult, videoResult],
  } }));
  await page.goto('/adventure');
  await page.getByRole('button', { name: 'Set image as chat background' }).click();
  const backgroundImage = page.locator('div[aria-hidden="true"][style*="background-image"]');
  await expect(backgroundImage).toHaveCSS('background-image', `url("${imageUrl}")`);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(backgroundImage).toHaveCSS('background-image', `url("${imageUrl}")`);
  // Let SWR's initial request deduplication expire before advancing its
  // independent refresh timer (fastForward fires overdue timers only once).
  await page.clock.runFor(2500);
  const renewedUrl = imageUrl.replace('signature=first', 'signature=renewed');
  imageResult = result('image', imageId, renewedUrl);
  await page.clock.fastForward(10 * 60 * 1000 + 1000);
  await expect(backgroundImage).toHaveCSS('background-image', `url("${renewedUrl}")`);
  await page.getByRole('button', { name: 'Return to chat' }).click();
  await page.getByRole('button', { name: 'Set video as chat background' }).click();
  await expect(page.locator('div[aria-hidden="true"] > video')).toHaveAttribute('src', videoUrl);
});


test('reusing a completed task ends submission without a new creation timestamp or duplicate card', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const task = {
    task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', kind: 'image', status: 'completed',
    summary: 'An existing scene.', prompt: 'The existing scene.', error: null,
    url: 'https://assets.test/existing.png',
  };
  await page.route('https://assets.test/**', (route) => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
  }));
  await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: [{
    ...task, adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
  }] } }));
  const mediaThreadId = `gm:media:${save.adventure!.sessionId}:image`;
  let calls = 0;
  const talks: Array<() => void> = [];
  const requests: Array<{ thread: { id?: string; mode?: string } }> = [];
  await page.route('**/api/codex/v1/runs', (route) => {
    calls++;
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { runId: `reuse-${calls}`, status: 'queued', thread: { id: mediaThreadId } } });
  });
  await page.route(/\/api\/codex\/v1\/runs\/reuse-\d+(?:\/events)?$/u, async (route) => {
    const runId = new URL(route.request().url()).pathname.split('/')[5];
    const text = `[ADVENTURE_MEDIA: ${JSON.stringify(task)}]`;
    if (route.request().url().endsWith('/events')) {
      await new Promise<void>((resolve) => { talks.push(resolve); });
      await route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text })}\n\n` });
    } else {
      await route.fulfill({ json: { runId, status: 'completed', finalResponse: text, thread: { id: mediaThreadId } } });
    }
  });
  await page.goto('/adventure');
  const button = page.getByTestId('adventure-summary-button');
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('adventure-quick-actions-toggle').click();
    await expect(button).toBeEnabled();
    await button.click();
    await expect(button).toBeDisabled();
    await expect(page.getByTestId('adventure-media-wait-image')).toBeVisible();
    await expect.poll(() => talks.length).toBe(i + 1);
    talks[i]();
    await expect(button).toBeEnabled();
    await expect(page.getByTestId('adventure-media-wait-image')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Set image as chat background' })).toHaveCount(1);
  }
  expect(calls).toBe(2);
  expect(requests[0].thread).toEqual({ id: mediaThreadId });
  expect(requests[1].thread).toEqual({ id: mediaThreadId });
});

for (const narrative of ['门开了。', '']) {
  test(`immersive mode can exit with ${narrative ? 'a short narrative' : 'no narrative'}`, async ({ page }) => {
    const save = createBaseSave();
    await installGameApiMock(page, { initialSave: save });
    const url = 'https://assets.test/short-scene.png';
    await page.route(url, (route) => route.fulfill({
      contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
    }));
    await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: {
      messages: [{ id: 'opening', role: 'assistant', content: `${narrative}\n[CHOICES: ${JSON.stringify(save.adventure!.choices)}]` }], nextCursor: null,
    } }));
    await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: [{
      task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', kind: 'image', status: 'completed',
      summary: 'The open gate.', prompt: 'An open gate.', error: null, url,
      adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
    }] } }));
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
    await expect(page.locator('div[aria-hidden="true"][style*="background-image"]')).not.toHaveCSS('background-image', `url("${url}")`);
  });
}

test('an unfinished media submission recovers from thread history without resubmission', async ({ page }) => {
  const save = createBaseSave();
  await installGameApiMock(page, { initialSave: save });
  const threadId = `gm:media:${save.adventure!.sessionId}:image`;
  const runId = 'recover-media';
  let completed = false;
  let finishSubmission!: () => void;
  const finished = new Promise<void>((resolve) => { finishSubmission = resolve; });
  const task = {
    task_id: 'ce5002e5-cda2-4aed-ad63-dc1c62f228bf', kind: 'image', status: 'queued',
    summary: 'Recovered render.', prompt: 'A recovered scene.', error: null, url: null,
    adventure_session_id: save.adventure!.sessionId, created_at: 1000, updated_at: 2000,
  };
  const submissions: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/codex/v1/runs')) submissions.push(request.postData() ?? '');
  });
  await page.route('**/api/codex/v1/messages?**', (route) => {
    const isMedia = new URL(route.request().url()).searchParams.get('threadId') === threadId;
    return route.fulfill({ json: { messages: isMedia
      ? [{ id: 'pending-request', role: 'user', content: '$anify-adventure-image', runId }]
      : [{ id: 'opening', role: 'assistant', content: openingNarrative }], nextCursor: null } });
  });
  await page.route('**/api/v1/adventure-media?**', (route) => route.fulfill({ json: { tasks: completed ? [task] : [] } }));
  await page.route(`**/api/codex/v1/runs/${runId}`, (route) => route.fulfill({ json: {
    runId, status: completed ? 'completed' : 'running', thread: { id: threadId }, finalResponse: '',
  } }));
  await page.route(`**/api/codex/v1/runs/${runId}/events`, async (route) => {
    await finished;
    completed = true;
    await route.fulfill({ contentType: 'text/event-stream', body: `id: 1\nevent: run.completed\ndata: ${JSON.stringify({ runId, text: '' })}\n\n` });
  });
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-media-wait-image')).toBeVisible();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  // The recovered run still holds the only Shell slot; a video submitted now would be refused with 429.
  await expect(page.getByTestId('adventure-video-button')).toBeDisabled();
  finishSubmission();
  await expect(page.getByTestId('adventure-media-pending-image')).toBeVisible();
  await expect(page.getByTestId('adventure-video-button')).toBeEnabled();
  await expect(page.getByTestId('adventure-summary-button')).toBeDisabled();
  await expect(page.getByTestId('adventure-media-wait-image')).toHaveCount(0);
  expect(submissions).toEqual([]);
});
