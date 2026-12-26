import { expect, test } from '@playwright/test';
import { clickEnemy } from './fixtures/battle';
import { installGameApiMock, openingNarrative, openPainting } from './fixtures/gameApiMock';
import { createAdventureSession, createBaseSave } from './fixtures/save';

test('a Chinese creation, equipment, intro, combat and return survive reload', async ({ page }) => {
  page.setDefaultTimeout(10000);
  // The first page of a fresh development server compiles the whole app.
  page.setDefaultNavigationTimeout(30000);
  const checkTitle = '调查检定';
  const codexOutput = `林间小径再次展开。\n[SYSTEM_MESSAGE: ${JSON.stringify({ tier: 'success_with_cost', title: checkTitle, description: '15 vs DC 12 — success.' })}]\n[CHOICES: ["Advance","Observe","Wait"]]`;
  await installGameApiMock(page, { codexOutput, initialSave: createBaseSave({ currentAreaId: 'town' }), initialized: false, codexEventsDelayMs: 300,
    // Engine commits the opening when the prologue starts, and there is no GM thread yet.
    prologue: createAdventureSession({ campaignZero: true, gmThreadId: null, choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'] }) });
  await page.route('**/prologue/*.webp', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#234"/></svg>' }));
  const requests: Array<{ path: string; body: Record<string, unknown>; key?: string }> = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/api/')) requests.push({ path: new URL(request.url()).pathname, body: request.postDataJSON(), key: request.headers()['idempotency-key'] });
  });
  await page.goto('/landing');
  await page.getByRole('button', { name: /中文/ }).focus();
  await page.getByRole('button', { name: /中文/ }).press('Enter');
  await page.getByRole('button', { name: '确认', exact: true }).click();
  const submit = page.getByRole('button', { name: '开始冒险', exact: true });
  await expect(submit).toBeDisabled();
  await page.getByRole('textbox').fill(' E2E Player ');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByTestId('bottom-nav-root')).toBeVisible();
  await expect(page).toHaveURL(/\/$/u);
  expect(requests.filter(r => r.path === '/api/v1/player/save')).toHaveLength(1);
  expect(requests.find(r => r.path === '/api/v1/player/save')?.body).toMatchObject({ name: 'E2E Player', language: 'zh' });

  await page.goto('/me?cat=character&tab=equipment');
  await page.getByTestId('equipment-equip-iron-sword').click();
  await expect(page.getByTestId('equipment-slot-weapon')).toContainText('Iron Sword');
  await page.goto('/me?cat=inventory&tab=equipment');
  await expect(page.getByTestId('inventory-item-iron-sword')).toBeVisible();
  await page.getByTestId('me-subtab-inventory-consumable').click();
  await page.getByTestId('inventory-use-healing-potion').click();
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toHaveText('×1');

  await openPainting(page);
  await page.getByTestId('adventure-entry-prologue').click();
  // A player need not wait until a picture has faded in, and each click still goes on by one.
  for (let i = 1; i <= 9; i++) {
    await expect(page.getByText(`${i} / 9`, { exact: true })).toBeVisible();
    await page.mouse.click(640, 300);
  }
  await expect(page).toHaveURL(/\/adventure\?area=forest&world=e2e-world$/u);
  await expect(page.getByText(openingNarrative)).toBeVisible();
  await expect(page.getByTestId('adventure-choice-0')).toHaveText('Wake the night clerk');
  await expect(page.getByTestId('adventure-choice-0')).toBeEnabled();
  const storyRuns = requests.filter(r => r.path === '/api/codex/v1/runs' && !String(r.body.input).startsWith('使用道具：'));
  expect(storyRuns.map(r => [r.body.input, r.key])).toEqual([['@anify-GM', expect.stringMatching(/^adventure-/u)]]);
  await page.getByRole('textbox').fill('inspect_tracks');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText(checkTitle, { exact: true })).toBeVisible();
  const starts = requests.filter(r => r.path === '/api/codex/v1/runs').length;
  await page.reload();
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
  expect(requests.filter(r => r.path === '/api/codex/v1/runs')).toHaveLength(starts);
  await expect(page.getByText(checkTitle, { exact: true })).toBeVisible();
  await page.getByRole('textbox').fill('start_battle');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByTestId('battle-page')).toBeVisible();
  // The browser draws the 3D scene without a graphics card, and its first frame can hold the page for seconds.
  await page.getByTestId('battle-action-attack').click({ timeout: 30000 });
  await clickEnemy(page);
  await page.getByTestId('battle-return-adventure').click();
  await expect(page.getByTestId('adventure-page')).toBeVisible();
  await page.getByTestId('game-top-nav-root').locator('svg.lucide-backpack').click();
  await page.getByTestId('inventory-panel-subtab-consumable').click();
  await page.getByTestId('inventory-use-return-scroll').click();
  await page.getByTestId('adventure-leave-story').click();
  await expect(page).toHaveURL(/\/explore/);
  await openPainting(page);
  await expect(page.getByTestId('adventure-entry-continue')).toHaveCount(0);
  await expect(page.getByTestId('adventure-entry-prologue')).toHaveCount(0);
  const commands = requests.filter(r => r.path === '/api/v1/player/action').map(r => r.body.command);
  expect(commands.filter(command => command === 'character.equip iron-sword')).toHaveLength(1);
  expect(commands.some(command => /^(inventory.use|adventure.return)/u.test(String(command)))).toBe(false);
  const itemRuns = requests.filter(r => r.path === '/api/codex/v1/runs' && /^使用道具：/u.test(String(r.body.input)));
  expect(itemRuns).toHaveLength(2);
  // Engine and Shell repeat the first answer for a key they know, so a lost answer never charges or acts twice.
  expect(requests.filter(r => !r.key).map(r => r.path)).toEqual([]);
  await page.goto('/me?cat=inventory&tab=consumable');
  await expect(page.getByTestId('inventory-quantity-healing-potion')).toHaveText('×1');
  await expect(page.getByTestId('inventory-item-return-scroll')).toHaveCount(0);
});
