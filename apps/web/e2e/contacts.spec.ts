import { readFileSync } from 'node:fs';

import type { ListedCharacter } from '@anify/module-contract/character';
import { expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { e2eUser } from './fixtures/auth';
import { runsOf, storeLanguage } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';
import { expectLocatorInViewport, expectNoHorizontalOverflow, expectNoLocatorOverlap } from './mobile-layout-assertions';

const shots = process.env.ANIFY_CONTACTS_SCREENSHOTS;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const official = (id: string): ListedCharacter => {
  const { persona: _, ...card } = JSON.parse(readFileSync(new URL(`../../../characters/${id}/character.json`, import.meta.url), 'utf8')) as ListedCharacter & { persona: string };
  return { ...card, portrait: `/r2/${id}.webp` };
};
const DRAFT = 'A'.repeat(32);
const DRAFT_NAME = { zh: '雾里的灯塔看守人', en: 'The Keeper of the Lighthouse in the Fog' };
const WORDS = {
  zh: { contacts: '通讯录', groups: ['这个世界的人', '大家做的人物', '我的草稿'], badge: '草稿', edit: '接着改', hello: '灯还亮着，进来吧。', gone: '这份草稿现在不能聊了' },
  en: { contacts: 'Contacts', groups: ['In this world', 'Made by players', 'My drafts'], badge: 'Draft', edit: 'Edit', hello: 'The light is still on. Come in.', gone: 'You cannot talk to this draft any more' },
};

/** Lyra and Lynn speak for people of the world, Thera is published only, and one of three drafts can talk. */
async function open(page: Page, { language = 'en' as 'zh' | 'en', path = '/', world = e2eWorld, published = ['lyra', 'lynn', 'thera'] } = {}) {
  await storeLanguage(page, language);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language }), world, characters: published.map(official), codexOutput: 'Mind the stairs.' });
  await page.route('**/r2/*.webp', (route) => route.fulfill({ contentType: 'image/webp', body: readFileSync(new URL(`../../../characters/${new URL(route.request().url()).pathname.slice(4, -5)}/portrait.webp`, import.meta.url)) }));
  const card = { ...official('thera'), id: '', author: '', name: DRAFT_NAME, greeting: { zh: WORDS.zh.hello, en: WORDS.en.hello } };
  const read: string[] = [];
  const studio = { version: 1, status: 200, asked: 0, read, state: 'draft', changed: false };
  await page.route('**/api/studio/drafts', (route) => route.fulfill({ json: { drafts: [[DRAFT, 'character', studio.state], ['unfinished', 'character', 'draft'], ['published', 'character', 'live'], ['room', 'room', 'draft']]
    .map(([id, kind, state]) => ({ id, kind, state, name: 'x', changedAt: '2026-12-28T04:00:00Z', changed: id === DRAFT && studio.changed, preview: null, pullRequest: null })) } }));
  await page.route('**/api/studio/drafts/*/character', (route) => {
    const id = route.request().url().split('/').at(-2)!;
    read.push(id);
    return route.fulfill({ json: { version: 1, character: card, portrait: '/r2/thera.webp', issues: [], trial: id === DRAFT } });
  });
  await page.route(`https://studio.test/character/${DRAFT}/trial`, (route) => {
    studio.asked++;
    const characterId = `draft-${DRAFT}-${studio.version}`;
    const headers = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' };
    return studio.status === 200 ? route.fulfill({ json: { characterId, ...card, id: characterId, portrait: '/r2/thera.webp' }, headers }) : route.fulfill({ status: studio.status, json: { error: 'Not found' }, headers });
  });
  const threads: string[] = [];
  await page.route('**/api/codex/v1/messages?**', (route) => {
    threads.push(new URL(route.request().url()).searchParams.get('threadId')!);
    return route.fulfill({ json: { messages: [], nextCursor: null } });
  });
  await page.goto(path);
  return { studio, threads };
}

const panel = (page: Page) => page.getByTestId('game-overlay-panel');
const openContacts = (page: Page, language: 'zh' | 'en' = 'en') => page.getByText(WORDS[language].contacts, { exact: true }).locator('..').tap();

for (const [language, width, height] of [['zh', 390, 844], ['en', 390, 844], ['zh', 320, 568], ['en', 320, 568]] as const) {
  test(`three groups of contacts and a draft on the home page fit in ${language} on ${width} pixels`, async ({ page }) => {
    const words = WORDS[language];
    await page.setViewportSize({ width, height });
    const { studio } = await open(page, { language });
    const shot = async (name: string) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}-${language}-${width}.png` }); } };
    await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/r2/lyra.webp');
    await shot('home');
    await openContacts(page, language);
    await expect(panel(page).getByRole('heading')).toHaveText(words.groups);
    // Nobody comes twice.
    await expect(panel(page).locator('img')).toHaveCount(4);
    await expect(panel(page).locator('img[src="/r2/lyra.webp"]')).toHaveCount(1);
    expect(studio.read.sort()).toEqual([DRAFT, 'unfinished']);
    await shot('contacts');
    const draft = panel(page).getByText(DRAFT_NAME[language], { exact: true });
    await draft.scrollIntoViewIfNeeded();
    expect(await draft.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    await shot('contacts-draft');
    await draft.tap();
    const mark = page.getByTestId('home-draft');
    await expect(mark.getByText(words.badge, { exact: true })).toBeVisible();
    await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/r2/thera.webp');
    await expectLocatorInViewport(mark, 'mark of the draft');
    await expectNoLocatorOverlap(page.locator('.home-container').getByText(DRAFT_NAME[language], { exact: true }), page.getByTestId('home-action-menu'), 'name and the menu');
    await expectNoLocatorOverlap(mark, page.getByTestId('home-action-menu'), 'mark of the draft and the menu');
    await expectNoHorizontalOverflow(page);
    await shot('draft');
    await page.locator('.home-container').getByText(language === 'zh' ? '对话' : 'Dialogue', { exact: true }).tap();
    await expect(page.getByText(words.hello, { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox')).toBeEnabled();
    await expectNoLocatorOverlap(mark, page.getByTestId('home-action-menu'), 'mark of the draft and the menu');
    await shot('draft-chat');
    await expect(mark.getByRole('link', { name: words.edit })).toHaveAttribute('href', `/create/${DRAFT}`);
  });
}

test('a published character says the first words and answers in a conversation of its own', async ({ page }) => {
  const { threads } = await open(page, { path: '/?mode=chat' });
  const runs = runsOf(page);
  // The person of the world greets with the words of the character who speaks for them.
  await expect(page.getByText(official('lyra').greeting.en, { exact: true })).toBeVisible();
  await openContacts(page);
  await panel(page).getByText('Thera', { exact: false }).first().tap();
  await expect(page.getByText(official('thera').greeting.en, { exact: true })).toBeVisible();
  await expect(page.getByText(official('lyra').greeting.en, { exact: true })).toHaveCount(0);
  await page.getByRole('textbox').fill('Is anybody here?');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Mind the stairs.', { exact: true })).toBeVisible();
  await expect(page.getByText(official('thera').greeting.en, { exact: true })).toHaveCount(1);
  expect(runs[0]!.characters).toEqual(['thera']);
  expect([...new Set(threads)]).toEqual(['character:lyra', 'character:thera']);
  await page.reload();
  await expect(page.getByText(official('thera').greeting.en, { exact: true })).toBeVisible();
});

test('a draft that changed starts a new conversation, and one that cannot talk leads back to the contacts', async ({ page }) => {
  await page.addInitScript((uid) => localStorage.setItem('anify-create-connection', JSON.stringify({ uid, using: 'openai', keys: { openai: { key: 'synthetic', model: 'm' } }, playing: true })), e2eUser.uid);
  const { studio, threads } = await open(page);
  const runs = runsOf(page);
  const close = () => page.locator('.home-container').getByText('Close', { exact: true }).tap();
  const chat = () => page.locator('.home-container').getByText('Dialogue', { exact: true }).tap();
  await openContacts(page);
  await panel(page).getByText(DRAFT_NAME.en, { exact: true }).tap();
  await expect(page.getByTestId('home-draft')).toBeVisible();
  await chat();
  await page.getByRole('textbox').fill('Hello');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByText('Mind the stairs.', { exact: true })).toBeVisible();
  expect(runs[0]).toMatchObject({ characters: [`draft-${DRAFT}-1`], ownModel: true });

  await close();
  studio.version = 2;
  const asked = studio.asked;
  await chat();
  await expect(page.getByRole('textbox')).toBeEnabled();
  expect(studio.asked).toBeGreaterThan(asked);
  await expect(page.getByText('Mind the stairs.', { exact: true })).toHaveCount(0);
  expect([...new Set(threads)]).toEqual([`character:draft-${DRAFT}-1`, `character:draft-${DRAFT}-2`]);

  await close();
  studio.status = 500;
  await chat();
  await expect(page.getByTestId('global-request-error')).toBeVisible();
  await expect(page.getByRole('textbox')).toBeDisabled();
  await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/r2/thera.webp');
  studio.status = 200;
  await page.getByTestId('global-request-error').getByRole('button', { name: 'Retry' }).tap();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await expect(page.getByTestId('global-request-error')).toHaveCount(0);

  studio.status = 404;
  await page.reload();
  await expect(panel(page).getByRole('alert')).toContainText(WORDS.en.gone);
  await expect(page.getByTestId('home-draft')).toHaveCount(0);
  // It can be chosen again once its author has mended it.
  studio.status = 200;
  await panel(page).getByText(DRAFT_NAME.en, { exact: true }).tap();
  await expect(page.getByTestId('home-draft')).toBeVisible();
  await expect(page.getByRole('textbox')).toBeEnabled();
});

for (const [language, width, height] of [['zh', 390, 844], ['en', 390, 844], ['zh', 320, 568], ['en', 320, 568]] as const) {
  test(`somebody who is not published cannot be written to, but the earlier chat stays, in ${language} on ${width} pixels`, async ({ page }) => {
    const offline = language === 'zh' ? '现在不能聊天' : 'Cannot chat now';
    await page.setViewportSize({ width, height });
    // Lyra is the default of the world.
    await open(page, { language, path: '/?mode=chat', published: ['lynn', 'thera'] });
    await page.route('**/api/codex/v1/messages?**', (route) => route.fulfill({ json: { nextCursor: null, messages: new URL(route.request().url()).searchParams.get('threadId') === 'character:lyra'
      ? [{ id: 'old', runId: 'old', role: 'assistant', content: 'See you tomorrow.', createdAt: new Date(0).toISOString() }] : [] } }));
    const shot = async (name: string) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}-${language}-${width}.png` }); } };
    await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/r2/lynn.webp');
    await expect(page.getByRole('textbox')).toBeEnabled();
    await expect(page.getByTestId('home-offline')).toHaveCount(0);
    await openContacts(page, language);
    await expect(panel(page).getByText(offline, { exact: true })).toHaveCount(1);
    await shot('contacts-offline');
    await panel(page).getByText('Lyra', { exact: true }).tap();
    await expect(page.getByText('See you tomorrow.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('home-offline')).toHaveText(offline);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(page.locator('#dock-explore')).toBeVisible();
    await expectNoLocatorOverlap(page.getByTestId('home-offline'), page.getByTestId('home-action-menu'), 'mark and the menu');
    await expectNoHorizontalOverflow(page);
    await shot('offline-chat');
    // Somebody else can be written to again.
    await openContacts(page, language);
    await panel(page).getByText('Lynn', { exact: true }).tap();
    await expect(page.getByRole('textbox')).toBeEnabled();
  });
}

test('the default of the world stands there when nobody can talk', async ({ page }) => {
  await open(page, { path: '/?mode=chat', published: [] });
  await expect(page.locator('.home-container').getByText('Lyra', { exact: true })).toBeVisible();
  await expect(page.getByTestId('home-offline')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('without the published characters the people of the world are still there, and the contacts say that some are missing', async ({ page }) => {
  await open(page);
  await page.route('**/api/v1/characters', (route) => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/assets/characters/Lyra-Oravia.webp');
  await expect(page.getByTestId('home-offline')).toHaveCount(0);
  await openContacts(page);
  await expect(panel(page).getByText('Cannot chat now')).toHaveCount(0);
  await expect(panel(page).getByRole('status')).toHaveText('Some characters could not be loaded. Open this again later.');
  await expect(panel(page).getByRole('heading')).toHaveText(['In this world', 'My drafts']);
});

for (const [language, width, height, unread, retry] of [['zh', 390, 844, '没读到这个人物', '重试'], ['en', 320, 568, 'Failed to load', 'Retry']] as const) {
  test(`nobody takes the place of a chosen character while the list cannot be read, in ${language} on ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, { language, path: '/?mode=chat' });
    const home = page.locator('.home-container');
    await openContacts(page, language);
    await panel(page).getByText(official('thera').name[language], { exact: true }).tap();
    await expect(page.getByText(official('thera').greeting[language], { exact: true })).toBeVisible();
    let broken = true;
    await page.route('**/api/v1/characters', (route) => broken ? route.fulfill({ status: 503, json: {} }) : route.fallback());
    await page.reload();
    await expect(home.getByText(unread, { exact: true })).toBeVisible();
    await expect(page.locator('.character-wrapper img')).toHaveCount(0);
    await expect(page.getByRole('textbox')).toBeDisabled();
    const again = home.getByRole('button', { name: retry, exact: true });
    await expectNoLocatorOverlap(again, page.getByTestId('home-action-menu'), 'button and the menu');
    await expectNoHorizontalOverflow(page);
    if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/unread-${language}-${width}.png` }); }
    broken = false;
    await again.tap();
    await expect(page.getByText(official('thera').greeting[language], { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox')).toBeEnabled();
    await expect(again).toHaveCount(0);
  });
}

for (const id of ['player', 'system']) {
  test(`a character with the ID ${id} speaks as a character`, async ({ page }) => {
    await open(page, { path: '/?mode=chat' });
    await page.route('**/api/v1/characters', (route) => route.fulfill({ json: { characters: [official('lyra'), official('lynn'), { ...official('thera'), id }] } }));
    await page.reload();
    await openContacts(page);
    await panel(page).getByText(official('thera').name.en, { exact: true }).tap();
    await page.getByRole('textbox').fill('Is anybody here?');
    await page.getByRole('textbox').press('Enter');
    await expect(page.locator('.home-container .bg-white.text-slate-900')).toHaveText([official('thera').greeting.en, 'Mind the stairs.']);
    await expect(page.locator('.home-container .bg-emerald-500')).toHaveText('Is anybody here?');
  });
}

test('a draft that changed during the chat says so and starts anew, and the words of the player stay', async ({ page }) => {
  const { studio } = await open(page, { path: '/?mode=chat' });
  const runs = runsOf(page);
  let known = 1;
  await page.route('**/api/codex/v1/runs', (route) => {
    const [id] = (route.request().postDataJSON() as { characters: string[] }).characters;
    return id === `draft-${DRAFT}-${known}` ? route.fallback() : route.fulfill({ status: 404, json: { error: `No character has the ID '${id}'.`, code: 'CHARACTER_NOT_FOUND' } });
  });
  const input = page.getByRole('textbox');
  await openContacts(page);
  await panel(page).getByText(DRAFT_NAME.en, { exact: true }).tap();
  await expect(input).toBeEnabled();
  studio.version = known = 2;
  await input.fill('Hello');
  await input.press('Enter');
  await expect(page.getByText('The draft was changed, so the chat starts from the beginning.', { exact: true })).toBeVisible();
  await expect(page.getByText('No character has the ID', { exact: false })).toHaveCount(0);
  await expect(input).toHaveValue('Hello');
  await input.press('Enter');
  await expect(page.getByText('Mind the stairs.', { exact: true })).toBeVisible();
  expect(runs.map(({ characters }) => characters)).toEqual([[`draft-${DRAFT}-1`], [`draft-${DRAFT}-2`]]);

  // Studio has no newer one, so the reason is shown.
  known = 3;
  await input.fill('Hello');
  await input.press('Enter');
  await expect(page.getByTestId('global-request-error')).toBeVisible();
});

for (const [language, width, height] of [['zh', 568, 320], ['en', 568, 320], ['en', 844, 390]] as const) {
  test(`a long name stays beside the buttons on a phone on its side, in ${language} on ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, { language });
    await openContacts(page, language);
    await panel(page).getByText(DRAFT_NAME[language], { exact: true }).tap();
    const menu = page.getByTestId('home-action-menu');
    const name = page.locator('.home-container').getByText(DRAFT_NAME[language], { exact: true });
    await expectNoLocatorOverlap(name, menu, 'name and the menu');
    await expectNoLocatorOverlap(page.getByTestId('home-draft'), menu, 'mark of the draft and the menu');
    await expectLocatorInViewport(menu, 'menu');
    if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/side-${language}-${width}.png` }); }
  });
}

for (const [language, width, height] of [['zh', 390, 844], ['en', 320, 568]] as const) {
  test(`the contacts name who made a character, in ${language} on ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, { language });
    const author = 'Somebody with a very long name of eighty characters, the most that a name can be';
    await page.route('**/api/v1/characters', (route) => route.fulfill({ json: { characters: [official('lyra'), official('lynn'), { ...official('thera'), id: 'other-lyra', name: official('lyra').name, author }] } }));
    await page.reload();
    await openContacts(page, language);
    const by = panel(page).getByText(language === 'zh' ? /^作者：/u : /^By /u);
    await expect(by).toHaveText([`${language === 'zh' ? '作者：' : 'By '}${author}`]);
    await by.scrollIntoViewIfNeeded();
    // One line, or a long one would push the name out of the card.
    expect((await by.boundingBox())!.height).toBeLessThan(30);
    if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/author-${language}-${width}.png` }); }
  });
}

test('the home page says what became of a draft', async ({ page }) => {
  const { studio } = await open(page);
  await openContacts(page);
  await panel(page).getByText(DRAFT_NAME.en, { exact: true }).tap();
  for (const [state, changed, words] of [['draft', false, 'Draft'], ['submitted', false, 'In review'], ['declined', false, 'Not accepted'], ['live', false, 'Live'], ['live', true, 'Live · changed']] as const) {
    Object.assign(studio, { state, changed });
    await page.reload();
    await expect(page.getByTestId('home-draft').locator('span').first()).toHaveText(words);
  }
  // The longest one, where there is the least room.
  await page.setViewportSize({ width: 568, height: 320 });
  if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/side-changed-en-568.png` }); }
  await expectNoLocatorOverlap(page.getByTestId('home-draft'), page.getByTestId('background-music-button'), 'mark of the draft and the music button');
  await expectNoLocatorOverlap(page.getByTestId('home-draft'), page.getByTestId('home-action-menu'), 'mark of the draft and the menu');
});

test('a published draft is among the drafts again once it was changed', async ({ page }) => {
  const { studio } = await open(page);
  studio.state = 'live';
  await page.reload();
  await openContacts(page);
  await expect(panel(page).getByRole('heading')).toHaveText(['In this world', 'Made by players']);
  studio.changed = true;
  await page.reload();
  await openContacts(page);
  await expect(panel(page).getByRole('heading')).toHaveText(WORDS.en.groups);
  await expect(panel(page).getByText(DRAFT_NAME.en, { exact: true })).toBeVisible();
});
