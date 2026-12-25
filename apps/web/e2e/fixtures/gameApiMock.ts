import { expect, type Page, type Route } from '@playwright/test';
import type { ActionResult, AdventureSession, CoreSaveData } from '@/types/engine';

import { e2eUser } from './auth.ts';
import { e2eWorld } from './world.ts';
import { cloneFixture, createAdventureSession, createBaseSave, createBattleSave } from './save.ts';

export const openingNarrative = 'Lyra points out fresh tracks near the practice clearing.';

type JsonValue = Record<string, unknown> | unknown[];
type GameState = Omit<CoreSaveData, 'characterStats' | 'questStatuses' | 'inventorySlotLimit' | 'mediaUnlocked'>;

function json(route: Route, body: JsonValue | CoreSaveData | ActionResult): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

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
  return {
    success: true,
    message,
    stateChanged: true,
    data: {
      save: record.game,
      record,
      ...data,
    },
  };
}

function createE2ECharacterStats(save: GameState): CoreSaveData['characterStats'] {
  return {
    nextLevelExperience: 100,
    levelProgress: 0,
    effectiveMaxHp: save.player.maxHp,
    effectiveMaxMp: save.player.maxMp,
    attack: 13,
    defense: 7,
    speed: 10,
    criticalChance: 0.05,
    evasionChance: 0.03,
    resistance: 0,
  };
}

// Mirrors Engine: Campaign 0 unlocks the video memory after four showcase steps and the album after five.
function createE2EMediaUnlocked(save: GameState): CoreSaveData['mediaUnlocked'] {
  const adventure = save.adventure;
  const unlocked = (steps: number) => !!adventure && (!adventure.campaignZero || adventure.showcase >= steps);
  return { image: unlocked(5), video: unlocked(4) };
}

export function createRemoteRecord(save: GameState): Record<string, unknown> {
  const game = {
    ...cloneFixture(save),
    characterStats: createE2ECharacterStats(save),
    questStatuses: {},
    inventorySlotLimit: 100,
    mediaUnlocked: createE2EMediaUnlocked(save),
  };
  return {
    schema_version: 'anify-save-v2',
    uid: e2eUser.uid,
    slot: 'GM',
    profile: {
      isInitialized: true,
      name: 'E2E Player',
      profession: '',
      gender: '',
      other: '',
    },
    game,
    gm_memory: [],
    party_memory: [],
    turn_log: [],
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
  };
}

function findInventoryEntry(save: CoreSaveData, itemId: string) {
  return save.inventory.find((entry) => entry.itemId === itemId);
}

function decrementInventory(save: CoreSaveData, itemId: string, quantity: number): void {
  const entry = findInventoryEntry(save, itemId);
  if (!entry) {
    return;
  }

  entry.quantity -= quantity;
  if (entry.quantity <= 0) {
    save.inventory = save.inventory.filter((candidate) => candidate.itemId !== itemId);
  }
}

function addHealingPotion(save: CoreSaveData, quantity: number): void {
  const entry = findInventoryEntry(save, 'healing-potion');
  if (entry) {
    entry.quantity += quantity;
    return;
  }

  save.inventory.push({
    itemId: 'healing-potion',
    name: 'Healing Potion',
    description: 'Restores a small amount of health.',
    kind: 'consumable',
    quantity,
    icon: '🧪',
    rarity: 'common',
  });
}

function createHomeScenesResponse(): Record<string, unknown> {
  return {
    worldId: e2eWorld.world.id,
    generatedAt: new Date().toISOString(),
    scenes: Object.values(e2eWorld.scenes).map((scene) => ({
      id: scene.id,
      name: scene.name,
      description: scene.description,
      thumbnail: '/r2/gs/town_in_the_folds_of_time.png',
      splatUrl: scene.splatUrl,
      sceneId: scene.id,
      spawnPosition: scene.spawnPosition,
      spawnRotation: scene.spawnRotation,
      spawnPitch: scene.spawnPitch,
      cameraHeight: scene.cameraHeight,
      type: 'indoor',
      isUnlocked: true,
    })),
  };
}

function createBattleShowData(currentSave: CoreSaveData): Record<string, unknown> {
  const consumableQuantity = findInventoryEntry(currentSave, 'healing-potion')?.quantity ?? 0;
  return {
    skills: [
      {
        id: 'basic-strike',
        name: 'Basic Strike',
        target: 'enemy_single',
        available: true,
        errorCode: null,
        failureReason: null,
      },
    ],
    items: [
      {
        id: 'healing-potion',
        name: 'Healing Potion',
        target: 'self',
        available: consumableQuantity > 0,
        errorCode: consumableQuantity > 0 ? null : 'NO_ITEM',
        failureReason: consumableQuantity > 0 ? null : 'No potion available.',
        quantity: consumableQuantity,
      },
    ],
  };
}

export function handleDispatch(command: string, currentSave: CoreSaveData): ActionResult {
  const [verb, firstArg, secondArg] = command.trim().split(/\s+/);

  switch (verb) {
    case 'character.equip':
      if (firstArg === 'iron-sword' && !currentSave.equippedItems?.includes('iron-sword')) {
        currentSave.equippedItems = [...(currentSave.equippedItems ?? []), 'iron-sword'];
      }
      return ok('Equipped iron-sword.', currentSave);

    case 'character.unequip':
      if (firstArg === 'iron-sword') {
        currentSave.equippedItems = (currentSave.equippedItems ?? []).filter((itemId) => itemId !== 'iron-sword');
      }
      return ok('Unequipped iron-sword.', currentSave);

    case 'battle.show':
      return ok('Battle options loaded.', currentSave, createBattleShowData(currentSave));

    case 'battle.attack':
    case 'battle.skill': {
      if (currentSave.battleState) {
        const enemyId = verb === 'battle.attack' ? firstArg : secondArg;
        const defeatedEnemy = currentSave.battleState.enemies.find((enemy) => enemy.id === (enemyId ?? 'training-wolf'))
          ?? currentSave.battleState.enemies[0];
        currentSave.battleState.log = [
          ...currentSave.battleState.log,
          `E2E Player attacks ${defeatedEnemy?.name ?? 'Training Wolf'} for decisive damage.`,
          `${defeatedEnemy?.name ?? 'Training Wolf'} is defeated.`,
        ];
        currentSave.battleState = null;
        currentSave.adventure = currentSave.adventure
          ? {
              ...currentSave.adventure,
              areaId: 'forest',
            }
          : currentSave.adventure;
        currentSave.resumeCheckpoint = {
          ...currentSave.resumeCheckpoint,
          stateNode: 'adventure.await_choice',
        };
      }
      return ok('Training Wolf defeated.', currentSave, { battleEvents: [] });
    }

    case 'explore.enter':
      currentSave.pendingAdventureOriginAreaId = currentSave.currentAreaId ?? 'town';
      currentSave.currentAreaId = firstArg ?? 'forest';
      currentSave.resumeCheckpoint = {
        ...currentSave.resumeCheckpoint,
        stateNode: 'adventure.ready',
        areaId: currentSave.currentAreaId,
      };
      if (firstArg && !currentSave.visitedAreas.includes(firstArg)) {
        currentSave.visitedAreas = [...currentSave.visitedAreas, firstArg];
      }
      return ok(`Entered ${firstArg ?? 'forest'}.`, currentSave);

    case 'explore.buy': {
      const quantity = Number(secondArg ?? '1');
      const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
      currentSave.player = {
        ...currentSave.player,
        gold: Math.max(0, currentSave.player.gold - 10 * safeQuantity),
      };
      if (firstArg === 'healing-potion') {
        addHealingPotion(currentSave, safeQuantity);
      }
      return ok(`Bought ${firstArg ?? 'item'}.`, currentSave);
    }

    case 'inventory.use':
      if (firstArg === 'healing-potion') {
        decrementInventory(currentSave, 'healing-potion', 1);
        currentSave.player = {
          ...currentSave.player,
          hp: Math.min(currentSave.player.maxHp, currentSave.player.hp + 20),
        };
      }
      return ok(`Used ${firstArg ?? 'item'}.`, currentSave);

    case 'adventure.return': {
      const town = currentSave.adventure?.returnTownAreaId;
      if (!town || currentSave.battleState) return { success: false, message: 'Cannot return now.', stateChanged: false };
      if (!currentSave.inventory.some(entry => entry.itemId === 'return-scroll' && entry.quantity > 0)) {
        return { success: false, message: 'No Return Scroll is available.', stateChanged: false };
      }
      decrementInventory(currentSave, 'return-scroll', 1);
      currentSave.currentAreaId = town;
      currentSave.adventure = null;
      currentSave.pendingAdventureOriginAreaId = null;
      currentSave.resumeCheckpoint = { ...currentSave.resumeCheckpoint, stateNode: 'town', areaId: town };
      return ok('Returned to town.', currentSave);
    }

    case 'inventory.drop': {
      const quantity = Number(secondArg ?? '1');
      decrementInventory(currentSave, firstArg ?? '', Number.isFinite(quantity) && quantity > 0 ? quantity : 1);
      return ok(`Dropped ${firstArg ?? 'item'}.`, currentSave);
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
  let currentSave = cloneFixture(options.initialSave ?? createBaseSave());
  let worldReset = options.initialized === false;
  let sessionCount = 0;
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
    if (window.localStorage.getItem('anify.e2e-intro-seeded')) return;
    window.localStorage.setItem('anify.e2e-intro-seeded', '1');
    if (introCompleted) {
      window.localStorage.setItem('anify.intro-completed:e2e-user', '1');
    } else {
      window.localStorage.removeItem('anify.intro-completed:e2e-user');
    }
  }, options.introCompleted ?? true);

  await page.route((url) => routePath(url) === '/api/v1/worlds', (route) => {
    return json(route, [cloneFixture(world.world)]);
  });
  await page.route((url) => routePath(url) === '/api/v1/worlds/anthromyth', (route) => {
    return json(route, { data: cloneFixture(world.world) });
  });
  await page.route((url) => routePath(url) === '/api/v1/worlds/anthromyth/metadata', (route) => {
    return json(route, cloneFixture(world));
  });
  await page.route((url) => routePath(url) === '/api/v1/worlds/e2e-world', (route) => {
    return json(route, { data: cloneFixture(world.world) });
  });
  await page.route((url) => routePath(url) === '/api/v1/worlds/e2e-world/metadata', (route) => {
    return json(route, cloneFixture(world));
  });
  await page.route((url) => routePath(url) === '/api/v1/home/scenes', (route) => {
    return json(route, createHomeScenesResponse());
  });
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
  await page.route('**/api/v1/player/world', (route) => {
    return json(route, ok('Loaded E2E world.', currentSave, {
      world: cloneFixture(world),
      sessionState: 'resumed',
      worldLoaded: 'e2e-world',
    }));
  });
  await page.route('**/api/v1/player/media-bookmarks', (route) => json(route, { active: null, items: [] }));
  await page.route('**/api/v1/player/action', (route) => {
    const body = route.request().postDataJSON() as { command?: string };
    const result = handleDispatch(body.command ?? '', currentSave);
    const nextSave = result.data?.save;
    if (nextSave && typeof nextSave === 'object') currentSave = cloneFixture(nextSave as CoreSaveData);
    return json(route, result);
  });

  await page.route((url) => routePath(url) === '/api/codex/v1/messages', (route) => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    if (threadId === 'character:anify-lynn') {
      return json(route, {
        messages: [
          {
            id: 'e2e-character-user',
            runId: 'e2e-character-run',
            threadId,
            role: 'user',
            content: '今天适合去哪里冒险？',
            createdAt: new Date(0).toISOString(),
          },
          {
            id: 'e2e-character-assistant',
            runId: 'e2e-character-run',
            threadId,
            role: 'assistant',
            content: '折光森林的雾已经散了，我们可以沿着溪流出发。',
            createdAt: new Date(1_000).toISOString(),
          },
        ],
        nextCursor: null,
      });
    }
    const choices = currentSave.adventure?.choices ?? [];
    return json(route, {
      messages: [{
        id: 'e2e-gm-message',
        runId: 'e2e-run',
        threadId: 'gm:e2e-adventure',
        role: 'assistant',
        content: latestOutput ?? `${openingNarrative}\n[CHOICES: ${JSON.stringify(choices)}]`,
        createdAt: new Date(0).toISOString(),
      }],
      nextCursor: null,
    });
  });
  await page.route((url) => routePath(url) === '/api/codex/v1/threads', (route) => {
    return json(route, {
      threads: [
        {
          id: 'character:anify-lynn',
          kind: 'character',
          activeRunId: null,
          activeRunStatus: null,
        },
        {
          id: 'gm:e2e-adventure',
          kind: 'gm',
          activeRunId: null,
          activeRunStatus: null,
        },
      ],
    });
  });
  await page.route((url) => routePath(url) === '/api/codex/v1/user-data', (route) => {
    return json(route, { cleared: true });
  });
  await page.route((url) => routePath(url) === '/api/codex/v1/runs', (route) => {
    const body = route.request().postDataJSON() as { input?: string; plugins?: string[] };
    if (options.commitOpeningBeforeFailure && currentSave.adventure) {
      currentSave.adventure = {
        ...currentSave.adventure,
        phase: 'active', turnCount: 1,
        choices: ['Advance', 'Observe', 'Wait'],
      };
    }
    const isOpening = !currentSave.adventure && !!currentSave.pendingAdventureOriginAreaId;
    if (isOpening && options.commitNewAdventure !== false) {
      const marker = defaultCodexOutput.split('\n').find(line => line.startsWith('[CHOICES: '));
      const choices = marker ? JSON.parse(marker.slice('[CHOICES: '.length, -1)) as string[] : [];
      currentSave.adventure = createAdventureSession({ choices, sessionId: `e2e-session-${++sessionCount}`, areaId: currentSave.currentAreaId!, returnTownAreaId: currentSave.pendingAdventureOriginAreaId! });
      currentSave.pendingAdventureOriginAreaId = null;
      currentSave.resumeCheckpoint = { ...currentSave.resumeCheckpoint, stateNode: 'adventure.await_choice' };
    }
    const itemInput = /^(?:使用道具：|Use item: )(.+)$/u.exec(body.input ?? '');
    if (itemInput) {
      const { itemId } = JSON.parse(itemInput[1]) as { itemId: string };
      const result = handleDispatch(itemId === 'return-scroll' ? 'adventure.return' : `inventory.use ${itemId}`, currentSave);
      const nextSave = result.data?.save;
      if (nextSave) currentSave = cloneFixture(nextSave as CoreSaveData);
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
  await page.route('**/api/codex/v1/runs/e2e-run/events', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.codexEventsDelayMs ?? 0));
    if (options.commitOpeningBeforeFailure) {
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body:
        `id: 1\nevent: run.failed\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', status: 'failed', error: 'RUN_TIMEOUT' })}\n\n`,
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: [
        `id: 1\nevent: run.started\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run' })}\n`,
        `id: 2\nevent: message.completed\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', messageId: 'e2e-message', text: codexOutput })}\n`,
        `id: 3\nevent: run.completed\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', status: 'completed' })}\n`,
      ].join('\n'),
    });
  });
  await page.route('**/api/codex/v1/runs/e2e-run', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, options.codexRunDelayMs ?? 0));
    return json(route, {
      runId: 'e2e-run',
      status: options.commitOpeningBeforeFailure ? 'failed' : 'completed',
      error: options.commitOpeningBeforeFailure ? 'RUN_TIMEOUT' : null,
      finalResponse: options.commitOpeningBeforeFailure ? null : codexOutput,
      thread: { id: 'gm:e2e-adventure', kind: 'gm' },
    });
  });
}
