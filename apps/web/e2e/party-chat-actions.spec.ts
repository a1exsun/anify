import { expect, test } from '@playwright/test';
import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { runsOf, storeLanguage } from './fixtures/page';
import { createAdventureSession, createBaseSave, createBattleSave } from './fixtures/save';
import { streamRun } from './fixtures/stream';
import { e2eWorld, speakersOf } from './fixtures/world';
import { expectNoHorizontalOverflow } from './mobile-layout-assertions';

const groupThreadId = 'character:lynn+lyra';

test('team history shares private-chat action rendering and preserves speakers and player text', async ({ page }) => {
  await installGameApiMock(page);
  await page.route('**/api/codex/v1/messages?**', route => {
    const threadId = new URL(route.request().url()).searchParams.get('threadId');
    if (threadId !== groupThreadId && threadId !== 'character:lynn') return route.fallback();
    const content = threadId === groupThreadId
      ? 'Lynn Tale: [微笑] 跟我来。[举起提灯] 小心脚下。\nLyra: [点头] 我来殿后。'
      : '[靠近] 我在听。';
    return route.fulfill({ json: { messages: [
      { id: 'player', role: 'user', content: '[这是玩家原话]' },
      { id: 'reply', role: 'assistant', content },
    ], nextCursor: null } });
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await expect(page.getByText('[这是玩家原话]', { exact: true })).toBeVisible();
  for (const action of ['微笑', '举起提灯', '点头']) {
    const paragraph = page.locator('p').filter({ hasText: new RegExp(`^${action}$`, 'u') });
    await expect(paragraph).toBeVisible();
    await expect(paragraph).toHaveClass(/text-center/u);
    await expect(page.getByText(`[${action}]`, { exact: true })).toHaveCount(0);
  }
  for (const [dialogue, speaker] of [['跟我来。', 'Lynn'], ['小心脚下。', 'Lynn'], ['我来殿后。', 'Lyra']]) {
    const paragraph = page.locator('p').filter({ hasText: new RegExp(`^${dialogue}$`, 'u') });
    await expect(paragraph).toHaveClass(/text-slate-900/u);
    const row = page.locator('div.flex.w-full.items-end.gap-3').filter({ has: paragraph });
    await expect(row.getByRole('img', { name: speaker, exact: true })).toBeVisible();
    await expect(row.getByText(speaker, { exact: true })).toBeVisible();
  }
  await expect(page.locator('p').filter({ hasText: /^(微笑|跟我来。|举起提灯|小心脚下。|点头|我来殿后。)$/u }))
    .toHaveText(['微笑', '跟我来。', '举起提灯', '小心脚下。', '点头', '我来殿后。']);
  await page.locator('span.sr-only').filter({ hasText: /^Lynn$/u }).locator('..').click();
  await expect(page.getByText('靠近', { exact: true })).toBeVisible();
  await expect(page.getByText('我在听。', { exact: true })).toBeVisible();

  // Nobody is left to talk to, so the page goes back to the story instead of an empty chat without tabs.
  const alone = createBaseSave({ adventure: createAdventureSession({ choices: ['Advance', 'Observe', 'Wait'], partyCharacterIds: [] }) });
  await page.route('**/api/v1/player/save', (route) => route.fulfill({ json: { initialized: true, record: createRemoteRecord(alone), pending: false, prologue: 'completed' } }));
  await page.evaluate(async (module) => (await import(module)).reloadSave(), '/src/hooks/useSave.ts');
  await expect(page.getByTestId('adventure-choice-0')).toBeVisible();
});

test('team actions split from streaming dialogue and render identically after reload', async ({ page }) => {
  const output = 'Lynn: Hello. [lifts the lantern] Look here.\nLyra: [nods] I see.';
  const firstChunk = 'Lynn: Hello. [lifts';
  await installGameApiMock(page, { codexOutput: output });
  let completed = false;
  const { promise: rest, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/api/codex/v1/messages?**', route => {
    if (new URL(route.request().url()).searchParams.get('threadId') !== groupThreadId) return route.fallback();
    return route.fulfill({ json: { messages: completed ? [
      { id: 'player', role: 'user', content: 'Show me the trail' },
      { id: 'reply', role: 'assistant', content: output },
    ] : [], nextCursor: null } });
  });
  await streamRun(page, async (send) => {
    send('message.delta', { delta: firstChunk });
    await rest;
    send('message.delta', { delta: output.slice(firstChunk.length) });
    send('message.completed', { text: output });
    send('run.completed', { status: 'completed' });
    completed = true;
  });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await page.getByRole('textbox').fill('Show me the trail');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Hello.', { exact: true })).toBeVisible();
  await expect(page.getByText('[lifts', { exact: false })).toHaveCount(0);
  expect(completed).toBe(false);
  // Shell allows one run per player, so the story waits for the team.
  await page.getByText('Adventure', { exact: true }).locator('..').click();
  await expect(page.getByTestId('adventure-choice-0')).toBeDisabled();
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  release();
  await expect(page.getByText('lifts the lantern', { exact: true })).toBeVisible();
  await expect(page.getByText('nods', { exact: true })).toBeVisible();
  await expect(page.getByText('I see.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await page.reload();
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await expect(page.locator('p').filter({ hasText: /^(Hello\.|lifts the lantern|Look here\.|nods|I see\.)$/u }))
    .toHaveText(['Hello.', 'lifts the lantern', 'Look here.', 'nods', 'I see.']);
});

const [lynn, lyra] = e2eWorld.characters;
const trio = { ...e2eWorld, characterAffection: { ...e2eWorld.characterAffection, thera: { level: 1, progress: 0 } }, characters: [lynn!, lyra!, { ...lyra!, id: 'thera', characterId: 'thera', name: 'Thera' }] };
const partySave = (...partyCharacterIds: string[]) => createBaseSave({ adventure: createAdventureSession({ choices: ['Advance'], partyCharacterIds }) });

for (const [language, team, offline, width, height] of [
  ['zh', '队伍聊天', '现在不能聊天', 390, 844], ['en', 'Team Chat', 'Cannot chat now', 390, 844], ['zh', '队伍聊天', '现在不能聊天', 320, 568], ['en', 'Team Chat', 'Cannot chat now', 320, 568],
] as const) {
  test(`the team goes on without a member who is not published, and the page says so, in ${language} on ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await storeLanguage(page, language);
    await installGameApiMock(page, { world: trio, initialSave: { ...partySave('lynn', 'lyra', 'thera'), language }, characters: speakersOf(trio).filter(({ id }) => id !== 'lyra'), codexOutput: 'Thera: This way.' });
    const threads = new Set<string>();
    await page.route('**/api/codex/v1/messages?**', (route) => {
      const threadId = new URL(route.request().url()).searchParams.get('threadId')!;
      threads.add(threadId);
      if (!threadId.startsWith('character:')) return route.fallback();
      return route.fulfill({ json: { messages: threadId === 'character:lyra' ? [{ id: 'old', role: 'assistant', content: 'See you tomorrow.' }] : [], nextCursor: null } });
    });
    const runs = runsOf(page);
    const shot = async (name: string) => { if (process.env.ANIFY_CONTACTS_SCREENSHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.ANIFY_CONTACTS_SCREENSHOTS}/${name}-${language}-${width}.png` }); } };
    await page.goto('/adventure?world=e2e-world&area=forest');
    await page.getByText(team, { exact: true }).locator('..').click();
    await expect(page.getByTestId('adventure-offline')).toHaveText(`Lyra · ${offline}`);
    await page.getByRole('textbox').fill('Where to?');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByText('This way.', { exact: true })).toBeVisible();
    expect(runs.at(-1)!.characters).toEqual(['lynn', 'thera']);
    await expectNoHorizontalOverflow(page);
    await shot('team-offline');

    await page.locator('span.sr-only').filter({ hasText: /^Lyra$/u }).locator('..').click();
    await expect(page.getByText('See you tomorrow.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('adventure-offline')).toHaveText(`Lyra · ${offline}`);
    await expect(page.getByRole('textbox')).toBeDisabled();
    await expect(page.getByRole('textbox')).toHaveAttribute('placeholder', offline);
    await shot('member-offline');
    // No conversation of the whole team was opened before the page knew who is there.
    expect([...threads].filter((id) => id.includes('+'))).toEqual(['character:lynn+thera']);
  });
}

test('a character whom the player took along and who goes offline can no longer be talked to, and the story goes on', async ({ page }) => {
  const save = { ...partySave('mira'), companion: { id: 'mira', name: 'Mira', description: 'Calm.' } };
  const [mira] = speakersOf({ ...e2eWorld, characters: [{ ...lynn!, id: 'mira', characterId: 'mira', name: 'Mira' }] });
  await installGameApiMock(page, { initialSave: save, characters: [mira!] });
  await page.route('**/api/codex/v1/messages?**', (route) => new URL(route.request().url()).searchParams.get('threadId') !== `character:mira:${save.worldId}`
    ? route.fallback() : route.fulfill({ json: { messages: [{ id: 'old', role: 'assistant', content: 'See you tomorrow.' }], nextCursor: null } }));
  const runs = runsOf(page);
  const box = page.getByRole('textbox');
  const talk = () => page.locator('span.sr-only').filter({ hasText: /^Mira$/u }).locator('..').click();
  await page.goto('/adventure');
  await talk();
  await expect(box).toBeEnabled();

  await page.route('**/api/v1/characters', (route) => route.fulfill({ json: { characters: [] } }));
  await page.reload();
  await talk();
  await expect(page.getByText('See you tomorrow.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('adventure-offline')).toHaveText('Mira · Cannot chat now');
  await expect(box).toBeDisabled();
  await page.getByText('Adventure', { exact: true }).locator('..').click();
  await page.getByTestId('adventure-choice-0').click();
  await expect.poll(() => runs).toMatchObject([{ gm: true, characters: ['mira'] }]);
});

test('without the list of characters the whole team is there', async ({ page }) => {
  await installGameApiMock(page, { world: trio, initialSave: partySave('lynn', 'lyra', 'thera') });
  await page.route('**/api/v1/characters', (route) => route.fulfill({ status: 503, json: {} }));
  const runs = runsOf(page);
  await page.goto('/adventure?world=e2e-world&area=forest');
  await page.getByText('Team Chat', { exact: true }).locator('..').click();
  await page.getByRole('textbox').fill('Where to?');
  await page.getByRole('textbox').press('Enter');
  await expect.poll(() => runs.at(-1)?.characters).toEqual(['lynn', 'lyra', 'thera']);
  await expect(page.getByTestId('adventure-offline')).toHaveCount(0);
});

test('one member alone has no team chat', async ({ page }) => {
  await installGameApiMock(page, { initialSave: partySave('lynn', 'lyra'), characters: speakersOf(e2eWorld).filter(({ id }) => id === 'lynn') });
  await page.goto('/adventure?world=e2e-world&area=forest');
  await expect(page.locator('span.sr-only').filter({ hasText: /^Lyra$/u })).toHaveCount(1);
  await expect(page.getByText('Team Chat', { exact: true })).toHaveCount(0);
});

test('an ally in battle who is not published cannot be written to', async ({ page }) => {
  const [width, height] = [320, 568];
  await page.setViewportSize({ width, height });
  await installGameApiMock(page, { initialSave: createBattleSave(), characters: [] });
  await page.goto('/battle');
  await expect(page.getByTestId('battle-enemy-status')).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
  // The ally on the left.
  await page.mouse.click(width / 2 - height * 0.123, height * 0.44);
  await expect(page.getByRole('textbox')).toHaveAttribute('placeholder', 'Cannot chat now');
  await expect(page.getByRole('textbox')).toBeDisabled();
});
