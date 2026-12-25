import { expect, test } from '@playwright/test';

import { installGameApiMock, openingNarrative } from './fixtures/gameApiMock';
import { createBaseSave, createBattleSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

const createTownSave = () => createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] });

test('home chat waits for character metadata before accepting a message', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  let releaseWorld!: () => void;
  const worldReady = new Promise<void>((resolve) => { releaseWorld = resolve; });
  await page.route((url) => /^\/api\/v1\/worlds\/[^/]+\/metadata$/u.test(url.pathname), async (route) => {
    await worldReady;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(e2eWorld) });
  });
  try {
    await page.goto('/?mode=chat');
    await expect(page.getByRole('textbox')).toBeDisabled();
    releaseWorld();
    await expect(page.getByRole('textbox')).toBeEnabled();
    await page.getByRole('textbox').fill('Ready after character loading.');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByText('Ready after character loading.', { exact: true })).toBeVisible();
  } finally {
    releaseWorld();
  }
});

test('pending adventure entry does not redirect away from an unfinished intro', async ({ page }) => {
  const initialSave = createTownSave();
  initialSave.adventure = null;
  initialSave.pendingAdventureOriginAreaId = 'town';
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installGameApiMock(page, { initialSave, introCompleted: false });

  await page.goto('/intro');
  await expect(page.getByRole('img', { name: 'Anify intro 1', exact: true })).toBeVisible();
  await page.getByRole('img', { name: 'Anify intro 1', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Anify intro 2', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/intro$/u);
  expect(errors).toEqual([]);
});

test('admin save remains accessible during an active adventure', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/admin/save');
  await expect(page.getByRole('textbox', { name: '存档 JSON' })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/save$/u);
});

test('adventure renders deterministic narrative and encounter controls', async ({ page }) => {
  await installGameApiMock(page);
  await page.goto('/adventure?world=e2e-world&area=forest');

  await expect(page.getByTestId('adventure-page')).toBeVisible();
  await expect(page.getByText('Lyra points out fresh tracks near the practice clearing.')).toBeVisible();
  await expect(page.getByTestId('adventure-message').first()).toBeVisible();
});

test('adventure dock returns home and preserves the adventure for resuming', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/player/action') commands.push(request.postDataJSON().command);
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);

  await page.getByTestId('game-top-nav-root').locator('svg.lucide-gamepad-2').click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);

  await page.locator('#dock-explore').click();
  await expect(page).toHaveURL(/\/adventure/u);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page.getByText(openingNarrative, { exact: true })).toBeVisible();
  expect(commands).toEqual([]);
});

for (const { name, initialSave } of [
  { name: 'an active adventure', initialSave: createBaseSave() },
  { name: 'a pending adventure', initialSave: createBaseSave({ adventure: null, pendingAdventureOriginAreaId: 'town' }) },
  { name: 'an active battle', initialSave: createBattleSave() },
]) {
  test(`home navigation keeps settings accessible during ${name}`, async ({ page }) => {
    await installGameApiMock(page, { initialSave });
    // Route coverage does not need the Gaussian background assets.
    await page.route('**/api/v1/home/scenes?*', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ scenes: [] }),
    }));
    await page.goto('/');
    await page.getByTestId('bottom-nav-root').locator('a[href="/settings"]').click();
    await expect(page.getByRole('button', { name: 'Developer' })).toBeVisible();
    await expect(page).toHaveURL(/\/settings$/u);

    await page.reload();
    await page.getByRole('button', { name: 'Developer' }).click();
    await expect(page.getByRole('button', { name: 'Reset World', exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/settings$/u);

    await page.getByTestId('bottom-nav-root').locator('a[href="/me"]').click();
    await expect(page.getByTestId('equipment-tab')).toBeVisible();
    await expect(page).toHaveURL(/\/me(?:\?|$)/u);

    await page.locator('#dock-explore').click();
    await expect(page.getByTestId(initialSave.battleState ? 'battle-page' : 'adventure-page')).toBeVisible();
    await expect(page).toHaveURL(initialSave.battleState ? /\/battle(?:\?|$)/u : /\/adventure(?:\?|$)/u);
  });
}

test('battle route resumes the adventure when no battle is active', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  await page.goto('/battle');

  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page).toHaveURL(/\/adventure(?:\?|$)/u);
});

test('an empty GM history keeps committed choices without synthesizing narrative or restarting', async ({ page }) => {
  const initialSave = createBaseSave();
  await installGameApiMock(page, { initialSave });
  await page.route('**/api/codex/v1/messages**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ messages: [], nextCursor: null }),
  }));
  const starts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/codex/v1/runs') starts.push(request.url());
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-history-loading')).toHaveCount(0);
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  await expect(page.getByText(openingNarrative, { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await page.reload();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText(initialSave.adventure!.choices[0]);
  await expect(page.getByTestId('adventure-message')).toHaveCount(0);
  expect(starts).toEqual([]);
});

test('a delivery timeout after opening commit does not ask the player to restart the opening', async ({ page }) => {
  const initialSave = createBaseSave();
  initialSave.adventure = { ...initialSave.adventure!, phase: 'opening', turnCount: 0, choices: [] };
  await installGameApiMock(page, { initialSave, commitOpeningBeforeFailure: true });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Advance');
  await expect(page.getByTestId('adventure-start-error')).toHaveCount(0);
});

test('new GM thread keeps its first delayed stream after Shell assigns the thread id', async ({ page }) => {
  const initialSave = createBaseSave();
  initialSave.adventure = null;
  initialSave.pendingAdventureOriginAreaId = 'town';
  initialSave.battleState = null;
  initialSave.resumeCheckpoint = {
    ...initialSave.resumeCheckpoint,
    stateNode: 'adventure.ready',
  };


  await installGameApiMock(page, {
    initialSave,
    codexEventsDelayMs: 150,
    codexOutput: 'A new trail opens beneath the silver leaves.\n[CHOICES: ["Continue"]]',
  });
  await page.goto('/adventure?world=e2e-world&area=forest');

  await expect(page.getByText('A new trail opens beneath the silver leaves.')).toBeVisible();
});

test('equipment can be equipped from the character page', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/me?cat=character&tab=equipment');

  await expect(page.getByTestId('equipment-tab')).toBeVisible();
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');
});

test('inventory changes tabs and uses a consumable item', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/me?cat=inventory&tab=equipment');

  await expect(page.getByTestId('inventory-tab')).toBeVisible();
  await expect(page.getByTestId('inventory-item-iron-sword')).toBeVisible();

  await page.getByTestId('me-subtab-inventory-consumable').click();
  await expect(page.getByTestId('inventory-item-healing-potion')).toBeVisible();
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toContainText('2');
  await page.getByTestId('inventory-use-healing-potion').click();
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toContainText('1');
});

test('using a Return Scroll submits one GM input and consumes one scroll', async ({ page }) => {
  await installGameApiMock(page);
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/player/action') commands.push(request.postDataJSON().command);
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-backpack').click();
  await page.getByTestId('inventory-panel-subtab-consumable').click();
  await page.getByTestId('inventory-use-return-scroll').click();
  await expect(page).toHaveURL(/\/explore/u);
  expect(commands).toEqual([]);
  await expect(page.getByTestId('inventory-item-return-scroll')).toHaveCount(0);
});

test('an Engine-committed battle wins and returns to the active adventure', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createBattleSave() });

  await page.goto('/battle');

  await expect(page.getByTestId('battle-page')).toBeVisible();
  await expect(page.getByTestId('battle-enemy')).toContainText('Training Wolf');

  await page.getByTestId('battle-action-attack').click();
  await expect(page).toHaveURL(/\/adventure/);
  await expect(page.getByTestId('adventure-page')).toBeVisible();
});

test('town map opens from the dock and an adjacent adventure entry updates the route', async ({ page }) => {
  await installGameApiMock(page, {
    initialSave: createBaseSave({ currentAreaId: 'slit-of-light-forest', visitedAreas: ['town', 'forest', 'slit-of-light-forest'] }),
  });
  await page.goto('/explore?world=e2e-world&area=slit-of-light-forest');

  await page.getByTestId('game-top-nav-root').locator('svg.lucide-map').click();

  await expect(page.getByTestId('map-panel')).toBeVisible();
  await page.getByTestId('map-panel-close').click();
  const entryRequest = page.waitForRequest((request) =>
    new URL(request.url()).pathname === '/api/v1/player/action'
    && request.postDataJSON()?.command === 'explore.enter training-grove',
  );
  await page.getByTestId('explore-interact-start-adventure-training-grove').click();
  await entryRequest;
  await expect(page.getByTestId('adventure-page')).toBeVisible();
  await expect(page).toHaveURL(/area=training-grove/);
});

test('shop panel shows buy action for fixture item', async ({ page }) => {
  await installGameApiMock(page, {
    initialSave: createBaseSave({ currentAreaId: 'town', visitedAreas: ['town', 'forest'] }),
  });
  await page.goto('/explore?world=e2e-world&area=town');

  await page.getByTestId('explore-interact-town-shop').click();

  await expect(page.getByTestId('shop-panel')).toBeVisible();
  await expect(page.getByTestId('shop-item-healing-potion')).toBeVisible();
  await page.getByTestId('shop-buy-healing-potion').click();
  await expect(page.getByTestId('shop-gold')).toHaveText('90');
  await page.goto('/me?cat=inventory&tab=consumable');
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toHaveText('×3');
});

test('reset world deletes Shell data before Engine state and returns to onboarding', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  const resetRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') {
      resetRequests.push(new URL(request.url()).pathname);
    }
  });

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Developer' }).click();
  await page.getByRole('button', { name: 'Reset World' }).click();

  await expect(page).toHaveURL(/\/landing/u);
  expect(resetRequests).toEqual([
    '/api/codex/v1/user-data',
    '/api/v1/player/save',
  ]);
});

test('Web save inspector is read-only and directs test editing to Studio', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/admin/save');
  const editor = page.getByRole('textbox', { name: '存档 JSON' });
  await expect(editor).toHaveValue(/"schema_version": "anify-save-v2"/u);
  await expect(editor).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: '保存修改' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '前往 Studio' })).toHaveAttribute('href', 'https://studio.preview.anify.ai/player-saves');
});

test('admin threads page shows selectable read-only codex-shell history', async ({ page }) => {
  await installGameApiMock(page, { initialSave: createTownSave() });
  await page.goto('/admin/threads');

  await expect(page.getByRole('button', { name: /anify-lynn/u })).toBeVisible();
  await expect(page.getByText('今天适合去哪里冒险？')).toBeVisible();
  await expect(page.getByText('折光森林的雾已经散了，我们可以沿着溪流出发。')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByText('只读', { exact: true })).toBeVisible();
});
