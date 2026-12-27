import { expect, test, type Page } from '@playwright/test';

import { createCompanion } from '../../e2e/fixtures/adventureEntry.ts';
import { AdventureBackend } from '../../e2e/fixtures/adventureEntryMock.ts';
import { EngineFixture } from '../../e2e/fixtures/engineFixture.ts';

// The real page of the apartment with the Engine of this repository. Studio, the scene and Codex Shell are simulated.
const A = 'fixture-user-a';
const DRAFT = 'Ab-_'.repeat(8);
let engine: EngineFixture;
let backend: AdventureBackend;
/** The version of the draft that Studio offers, or null while it has problems. */
let version: number | null;

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }, { config }) => {
  const { sceneOrigin } = config.metadata as Record<string, string>;
  version = 1;
  engine = await EngineFixture.start();
  backend = new AdventureBackend(engine);
  await backend.install(context, A);
  await context.route((url) => url.origin === sceneOrigin, (route) => route.continue());
  await context.route((url) => url.hostname === '127.0.0.1' && !/\.\w+$|^\/(api|r2|@)/.test(url.pathname), (route) => (
    route.request().isNavigationRequest() ? route.continue() : route.fallback()
  ));
  await context.route('**/api/game-points', (route) => route.fulfill({ json: { points: [] } }));
  await context.route(`https://studio.test/world/${DRAFT}/trial`, (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    ...(version ? { json: { worldId: `draft-lamp-${version}`, name: { zh: '灯之世界', en: 'Lamp world' }, description: { zh: '守灯人的夜晚。', en: 'A night of the lamp keepers.' } } }
      : { status: 404, json: { error: 'Not found' } }),
  }));
});

test.afterEach(async ({ context }) => {
  backend?.assertIsolated();
  await backend?.uninstall(context);
  await engine?.stop();
});

const entry = (page: Page) => page.getByTestId('adventure-entry');

async function openLink(page: Page) {
  await page.goto(`/explore?world=${DRAFT}`);
  await expect(entry(page)).toHaveAttribute('aria-busy', 'false');
}

async function enterWithMira(page: Page) {
  await entry(page).getByText('Mira', { exact: true }).click();
  await page.getByTestId('adventure-entry-enter').click();
}

test('the link of a draft leads into its world, after a change into the new version, and out again when it is gone', async ({ page }) => {
  await engine.republish('draft-lamp-1', 'draft');
  await openLink(page);
  await expect(entry(page).getByTestId(/^adventure-entry-world-/)).toContainText(['Draft: Lamp world', 'World anthromyth', 'World world-one', 'World world-two']);
  await expect(page.getByRole('radio', { name: 'Draft: Lamp world' })).toBeChecked();
  await createCompanion(page, 'Mira');
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByText('Mira opens draft-lamp-1.')).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();

  version = 2;
  await engine.republish('draft-lamp-2', 'draft');
  await openLink(page);
  const deletes = page.getByTestId('adventure-entry-draft-replaces');
  await expect(deletes).toContainText('every other draft');
  await page.getByTestId('adventure-entry-world-world-one').click();
  await expect(deletes).toHaveCount(0);
  await page.getByTestId('adventure-entry-world-draft-lamp-2').click();
  await expect(deletes).toBeVisible();
  await enterWithMira(page);
  await expect(page.getByText('Mira opens draft-lamp-2.')).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  expect((await engine.save(A)).game).toMatchObject({ worldId: 'draft-lamp-2', adventure: { prologueStep: 0 } });
  expect(backend.posts('/player/adventure/leave')).toEqual([]);

  version = null;
  await engine.republish('draft-lamp-2', 'expire');
  await page.reload();
  await expect(page.getByTestId('adventure-destination-leave')).toBeEnabled();
  await openLink(page);
  await expect(page.getByTestId('adventure-entry-draft-missing')).toBeVisible();
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);
  await expect(page.getByTestId('adventure-entry-active')).toContainText('A draft world');
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page.getByTestId('adventure-entry-world-world-one')).toBeVisible();
  expect(await engine.save(A)).toEqual(engine.original.A);

  // The apartment works as usual behind the panel.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(entry(page)).toHaveCount(0);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'false');
});

test('a draft is entered on a phone that cannot run the scene, also after the panel was closed', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, value: undefined }));
  await engine.republish('draft-lamp-1', 'draft');
  await openLink(page);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(entry(page)).toHaveCount(0);
  await page.getByTestId('explore-ue-failed').getByRole('button', { name: 'Worlds and companions' }).click();
  await createCompanion(page, 'Mira');
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByText('Mira opens draft-lamp-1.')).toBeVisible();
});

test('a scene that fails behind the panel leaves what the player is writing', async ({ page }) => {
  await engine.republish('draft-lamp-1', 'draft');
  await openLink(page);
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-state', 'playable');
  await expect(page.getByTestId('explore-ue')).toHaveAttribute('data-paused', 'true');
  const name = page.getByTestId('adventure-entry-create').getByRole('textbox').first();
  await name.fill('Mira');
  await page.frameLocator('iframe').locator('body').evaluate(() => (
    (window as unknown as { send: (message: unknown) => void }).send({ type: 'anify.scene.failed', code: 'gpu-lost' })));
  await expect(page.getByTestId('explore-ue-failed')).toHaveAttribute('data-code', 'gpu-lost');
  await expect(name).toHaveValue('Mira');
});

test('a draft waits for the adventure that is running in a published world', async ({ page }) => {
  await engine.republish('draft-lamp-1', 'draft');
  await openLink(page);
  await createCompanion(page, 'Mira');
  await page.getByTestId('adventure-entry-world-world-one').click();
  await page.getByTestId('adventure-entry-enter').click();
  await expect(page.getByTestId('adventure-destination')).toBeVisible();

  await openLink(page);
  await expect(page.getByTestId('adventure-entry-draft-waiting')).toContainText('Draft: Lamp world');
  await expect(page.getByTestId('adventure-entry-enter')).toHaveCount(0);
  await page.getByTestId('adventure-entry-leave').click();
  await expect(page.getByRole('radio', { name: 'Draft: Lamp world' })).toBeChecked();
  await expect(page.getByTestId('adventure-entry-draft-replaces')).toBeVisible();
  await enterWithMira(page);
  await expect(page.getByText('Mira opens draft-lamp-1.')).toBeVisible();
});
