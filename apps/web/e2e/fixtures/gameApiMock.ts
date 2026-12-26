import { expect, type Page, type Route } from '@playwright/test';
import type { ActionResult, AdventureSession, CoreSaveData } from '@/types/engine';

import { e2eUser } from './auth.ts';
import { sse } from './stream.ts';
import { e2eWorld } from './world.ts';
import { cloneFixture, createAdventureSession, createBaseSave, createBattleSave } from './save.ts';

export const openingNarrative = 'Lyra points out fresh tracks near the practice clearing.';

const json = (route: Route, body: object) => route.fulfill({ json: body });

/** Serve the app with the host that stands in for the 3D apartment and mounts its painting. */
export async function fulfillWithHost(route: Route): Promise<void> {
  const response = await route.fetch();
  const body = (await response.text()).replace(/\/src\/main\.tsx[^"]*/u, '/e2e/fixtures/adventure-entry-host.tsx');
  return route.fulfill({ response, body });
}

/** Open the painting of the apartment, where every way into an adventure starts. */
export async function openPainting(page: Page): Promise<void> {
  await page.route('**/explore', fulfillWithHost);
  await page.goto('/explore');
  await page.getByTestId('host-open').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
}

function routePath(url: URL): string {
  return url.pathname.replace(/\/+$/, '');
}

function ok(message: string, save: CoreSaveData, data: Record<string, unknown> = {}): ActionResult {
  // Like Engine, both the save and the record carry freshly derived projection fields.
  const record = createRemoteRecord(save);
  return { success: true, message, stateChanged: true, data: { save: record.game, record, ...data } };
}

// Mirrors Engine: Campaign 0 unlocks the video memory after four showcase steps and the album after five.
function mediaUnlocked({ adventure }: CoreSaveData): CoreSaveData['mediaUnlocked'] {
  const unlocked = (steps: number) => !!adventure && (!adventure.campaignZero || adventure.showcase >= steps);
  return { image: unlocked(5), video: unlocked(4) };
}

export function createRemoteRecord(save: CoreSaveData): Record<string, unknown> {
  return {
    schema_version: 'anify-save-v2',
    uid: e2eUser.uid,
    slot: 'GM',
    profile: { isInitialized: true, name: 'E2E Player', profession: '', gender: '', other: '' },
    game: { ...cloneFixture(save), mediaUnlocked: mediaUnlocked(save) },
    gm_memory: [],
    party_memory: [],
    turn_log: [],
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
  };
}

function takeOne(save: CoreSaveData, itemId: string): void {
  const entry = save.inventory.find((candidate) => candidate.itemId === itemId);
  if (entry) entry.quantity -= 1;
  save.inventory = save.inventory.filter(({ quantity }) => quantity > 0);
}

function battleOptions(save: CoreSaveData): Record<string, unknown> {
  const quantity = save.inventory.find(({ itemId }) => itemId === 'healing-potion')?.quantity ?? 0;
  const usable = { available: true, errorCode: null, failureReason: null };
  return {
    skills: [{ id: 'basic-strike', name: 'Basic Strike', target: 'enemy_single', ...usable }],
    items: [{ id: 'healing-potion', name: 'Healing Potion', target: 'self', quantity,
      ...(quantity > 0 ? usable : { available: false, errorCode: 'NO_ITEM', failureReason: 'No potion available.' }) }],
  };
}

/** What Engine does for the commands that the tests let through. It changes `save`. */
function handleDispatch(command: string, save: CoreSaveData): ActionResult {
  switch (command) {
    case 'character.equip iron-sword':
      save.equippedItems = ['iron-sword'];
      return ok('Equipped iron-sword.', save);

    case 'battle.show':
      return ok('Battle options loaded.', save, battleOptions(save));

    case 'battle.attack training-wolf':
      save.battleState = null;
      save.resumeCheckpoint = { ...save.resumeCheckpoint, stateNode: 'adventure.await_choice' };
      return ok('Training Wolf defeated.', save, { battleEvents: [] });

    case 'inventory.use healing-potion':
      takeOne(save, 'healing-potion');
      return ok('Used healing-potion.', save);

    case 'adventure.return': {
      if (!save.inventory.some(({ itemId }) => itemId === 'return-scroll')) {
        return { success: false, message: 'No Return Scroll is available.', stateChanged: false };
      }
      takeOne(save, 'return-scroll');
      const town = save.adventure!.returnTownAreaId;
      Object.assign(save, { currentAreaId: town, adventure: null, resumeCheckpoint: { ...save.resumeCheckpoint, stateNode: 'town', areaId: town } });
      return ok('Returned to town.', save);
    }

    default:
      throw new Error(`Unsupported Engine command in E2E mock: ${command}`);
  }
}

interface InstallGameApiMockOptions {
  world?: typeof e2eWorld;
  initialSave?: CoreSaveData;
  introCompleted?: boolean;
  initialized?: boolean;
  /** The Campaign 0 session Engine commits when the player starts the prologue; without it none is offered. */
  prologue?: AdventureSession;
  commitOpeningBeforeFailure?: boolean;
  commitNewAdventure?: boolean;
  codexEventsDelayMs?: number;
  codexRunDelayMs?: number;
  codexOutput?: string;
}

export async function installGameApiMock(page: Page, options: InstallGameApiMockOptions = {}): Promise<void> {
  const world = options.world ?? e2eWorld;
  await page.route('**/api/codex/ready', route => json(route, { ok: true, availablePlugins: ['anify-gm'] }));
  const currentSave = cloneFixture(options.initialSave ?? createBaseSave());
  let worldReset = options.initialized === false;
  let prologueStarted = false;
  const envelope = () => (worldReset
    ? { initialized: false, record: null }
    : { initialized: true, record: createRemoteRecord(currentSave), pending: false,
        prologue: currentSave.adventure ? 'resume' : options.prologue && !prologueStarted ? 'available' : 'completed' });
  const defaultCodexOutput = options.codexOutput
    ?? 'The training path continues.\n[CHOICES: ["Advance","Observe","Wait"]]';
  let codexOutput = defaultCodexOutput;
  let latestOutput: string | undefined;

  await page.addInitScript((introCompleted) => {
    // This also runs in frames, and an error document in one has no storage.
    if (window !== window.top) return;
    if (window.localStorage.getItem('anify.e2e-intro-seeded')) return;
    window.localStorage.setItem('anify.e2e-intro-seeded', '1');
    if (introCompleted) {
      window.localStorage.setItem('anify.intro-completed:e2e-user', '1');
    } else {
      window.localStorage.removeItem('anify.intro-completed:e2e-user');
    }
  }, options.introCompleted ?? true);

  await page.route((url) => routePath(url) === '/api/v1/worlds', (route) => {
    return json(route, [world.world]);
  });
  await page.route((url) => /^\/api\/v1\/worlds\/[^/]+$/u.test(routePath(url)), (route) => json(route, { data: world.world }));
  await page.route((url) => /^\/api\/v1\/worlds\/[^/]+\/metadata$/u.test(routePath(url)), (route) => json(route, world));
  await page.route('**/api/v1/player/save', (route) => {
    if (route.request().method() === 'DELETE') {
      worldReset = true;
      return json(route, { initialized: false, record: null });
    }
    if (route.request().method() === 'POST') {
      worldReset = false;
      const body = route.request().postDataJSON() as { language: 'en' | 'zh' };
      currentSave.language = body.language;
    }
    if (route.request().method() === 'PUT') return route.fulfill({ status: 404, body: 'Not found' });
    return json(route, envelope());
  });
  await page.route('**/api/v1/player/prologue', (route) => {
    prologueStarted = true;
    currentSave.adventure = cloneFixture(options.prologue!);
    currentSave.currentAreaId = currentSave.adventure.areaId;
    currentSave.resumeCheckpoint = { ...currentSave.resumeCheckpoint, stateNode: 'adventure.await_choice', areaId: currentSave.adventure.areaId };
    return json(route, envelope());
  });
  await page.route('**/api/v1/player/companions', (route) => json(route, { companions: [], active: null }));
  await page.route('**/api/v1/player/media-bookmarks', (route) => json(route, { active: null, items: [] }));
  await page.route('**/api/v1/player/action', (route) => {
    const body = route.request().postDataJSON() as { command?: string };
    return json(route, handleDispatch(body.command ?? '', currentSave));
  });

  await page.route((url) => routePath(url) === '/api/codex/v1/messages', (route) => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    const message = (id: string, role: string, content: string) => ({ id, runId: `run-${id}`, threadId, role, content, createdAt: new Date(0).toISOString() });
    if (threadId === 'character:anify-lynn') {
      return json(route, { nextCursor: null, messages: [
        message('e2e-character-user', 'user', '今天适合去哪里冒险？'),
        message('e2e-character-assistant', 'assistant', '折光森林的雾已经散了，我们可以沿着溪流出发。'),
      ] });
    }
    const choices = currentSave.adventure?.choices ?? [];
    return json(route, { nextCursor: null, messages: [
      message('e2e-gm-message', 'assistant', latestOutput ?? `${openingNarrative}\n[CHOICES: ${JSON.stringify(choices)}]`),
    ] });
  });
  await page.route('**/api/codex/v1/threads', (route) => json(route, { threads: [['character:anify-lynn', 'character'], ['gm:e2e-adventure', 'gm']]
    .map(([id, kind]) => ({ id, kind, activeRunId: null, activeRunStatus: null })) }));
  await page.route('**/api/codex/v1/user-data', (route) => json(route, { cleared: true }));
  await page.route('**/api/codex/v1/runs', (route) => {
    const body = route.request().postDataJSON() as { input?: string; plugins?: string[] };
    if (options.commitOpeningBeforeFailure && currentSave.adventure) {
      Object.assign(currentSave.adventure, { phase: 'active', turnCount: 1, choices: ['Advance', 'Observe', 'Wait'] });
    }
    const isOpening = !currentSave.adventure && !!currentSave.pendingAdventureOriginAreaId;
    if (isOpening && options.commitNewAdventure !== false) {
      const marker = defaultCodexOutput.split('\n').find(line => line.startsWith('[CHOICES: '));
      const choices = marker ? JSON.parse(marker.slice('[CHOICES: '.length, -1)) as string[] : [];
      currentSave.adventure = createAdventureSession({ choices, sessionId: 'e2e-session-1', areaId: currentSave.currentAreaId!, returnTownAreaId: currentSave.pendingAdventureOriginAreaId! });
      currentSave.pendingAdventureOriginAreaId = null;
      currentSave.resumeCheckpoint = { ...currentSave.resumeCheckpoint, stateNode: 'adventure.await_choice' };
    }
    const itemInput = /^(?:使用道具：|Use item: )(.+)$/u.exec(body.input ?? '');
    if (itemInput) {
      const { itemId } = JSON.parse(itemInput[1]) as { itemId: string };
      const result = handleDispatch(itemId === 'return-scroll' ? 'adventure.return' : `inventory.use ${itemId}`, currentSave);
      codexOutput = result.message + (result.success && itemId === 'return-scroll'
        ? '\n[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]' : '');
    } else if (body.input === '@anify-GM' && currentSave.adventure?.campaignZero && !currentSave.adventure.gmThreadId) {
      // Campaign 0's first GM run binds its thread and re-presents the opening Engine committed.
      currentSave.adventure.gmThreadId = 'gm:e2e-adventure';
      codexOutput = `${openingNarrative}\n[CHOICES: ${JSON.stringify(currentSave.adventure.choices)}]`;
    } else if (body.input === 'start_battle') {
      currentSave.battleState = createBattleSave().battleState;
      currentSave.resumeCheckpoint = { ...currentSave.resumeCheckpoint, stateNode: 'battle.await_action' };
      codexOutput = 'The Training Wolf lunges into the clearing.\n[BATTLE: {"enemyId":"training-wolf"}]';
    } else {
      codexOutput = isOpening ? defaultCodexOutput.split('\n').filter(line => !line.startsWith('[SYSTEM_MESSAGE: ')).join('\n') : defaultCodexOutput;
      if (!isOpening && body.plugins?.includes('anify-gm') && currentSave.adventure) {
        currentSave.adventure.turnCount++;
      }
    }
    if (options.commitNewAdventure !== false) latestOutput = codexOutput;
    return json(route, {
      runId: 'e2e-run',
      status: 'queued',
      pluginContext: { key: 'e2e', plugins: body.plugins ?? [] },
      thread: { id: 'gm:e2e-adventure', kind: 'gm' },
    });
  });
  const failure = options.commitOpeningBeforeFailure && { status: 'failed', error: 'RUN_TIMEOUT', finalResponse: null };
  await page.route('**/api/codex/v1/runs/e2e-run/events', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.codexEventsDelayMs ?? 0));
    return route.fulfill(failure ? sse(['run.failed', failure]) : sse(
      ['run.started', {}],
      ['message.completed', { messageId: 'e2e-message', text: codexOutput }],
      ['run.completed', { status: 'completed' }],
    ));
  });
  await page.route('**/api/codex/v1/runs/e2e-run', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.codexRunDelayMs ?? 0));
    return json(route, { runId: 'e2e-run', thread: { id: 'gm:e2e-adventure', kind: 'gm' }, ...(failure || { status: 'completed', error: null, finalResponse: codexOutput }) });
  });
}
