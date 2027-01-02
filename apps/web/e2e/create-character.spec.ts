import { readFileSync } from 'node:fs';

import { emptyCharacter, type DraftCharacter } from '@anify/module-contract/character';
import { characterModelIssues } from '@anify/module-contract/check-character-model';
import { chatIssues, cleanPortrait, draftIssues, portraitIssues } from '@anify/module-contract/publish-character';
import { expect, test, type Page } from '@playwright/test';

import { figureParts, pack } from '../../../packages/module-contract/tests/sample';
import { CARDS } from '../../../tools/local/character-script';
import { fakeModel } from '../../../tools/local/models';
import { e2eUser } from './fixtures/auth';
import { installGameApiMock } from './fixtures/gameApiMock';
import { storeLanguage } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { expectLocatorInViewport, expectNoHorizontalOverflow } from './mobile-layout-assertions';

const shots = process.env.ANIFY_CREATE_SCREENSHOTS;
const file = (name: string) => readFileSync(new URL(`../../../tools/local/${name}.webp`, import.meta.url));
/** The placeholder figure as Studio keeps it. */
const STORED = Buffer.from(cleanPortrait(new Uint8Array(file('figure'))));
const MO = CARDS[0]![0]!.input as Partial<DraftCharacter>;
const DRAFT = 'mo'.padEnd(32, '0');
const FACE = { x: 0.4, y: 0.15, width: 0.2, height: 0.13 };
const FIGURE = { x: 300 / 1024, y: 180 / 1536, width: 424 / 1024, height: 1200 / 1536 };

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Stands for Studio with one draft, checks what the page saves as the real one does, and holds what somebody else may change. */
async function open(page: Page, { language = 'zh', model = 'fixed-reply' as string | null, artist = 'fixed-figure', character = {} as Partial<DraftCharacter>, portrait = false } = {}) {
  await storeLanguage(page, language);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: language as 'zh' }) });
  if (model) await page.addInitScript(({ uid, model, artist }) => {
    localStorage.setItem('anify-create-connection', JSON.stringify({
      uid, using: 'custom', keys: {}, custom: { format: 'chat', baseUrl: 'https://service.test/v1', key: 'synthetic-key-0001', model }, ...artist && { drawing: { using: 'custom', model: artist } },
    }));
  }, { uid: e2eUser.uid, model, artist });

  const asked: string[] = [];
  const drawn: string[] = [];
  /** Until the test lets it go, a drawing or an answer waits. */
  const held = { drawing: Promise.resolve(), answer: Promise.resolve() };
  await page.route('https://service.test/**', async (route) => {
    const request = route.request();
    const isDrawing = request.url().endsWith('/images/generations');
    if (request.method() === 'POST') (isDrawing ? drawn : asked).push(request.postData()!);
    await (isDrawing ? held.drawing : held.answer);
    const answer = await fakeModel(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }));
    // The player may have stopped it meanwhile.
    await answer.arrayBuffer().then((body) => route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(body) })).catch(() => route.abort().catch(() => undefined));
  });

  const studio = {
    version: Object.keys(character).length || portrait ? 1 : 0,
    character: { ...emptyCharacter(), ...character, ...portrait && { face: FACE, figure: FIGURE } } as DraftCharacter,
    portrait: portrait ? file('figure') : null as Buffer | null,
    model: null as Buffer | null,
    state: 'draft', pullRequest: null as string | null,
    /** Versions that a page tried to save on. */
    saves: [] as number[],
    /** What another page does right before the next saves arrive. */
    others: [] as (() => void)[],
    submits: [] as object[],
    refusal: undefined as { status: number; json: object } | undefined,
  };
  const card = () => {
    const issues = chatIssues(studio.character);
    return {
      version: studio.version, character: studio.character, portrait: studio.portrait && `https://studio.test/character/${DRAFT}/portrait.webp?v=${studio.version}`, model: studio.model?.length ?? null,
      issues: [...issues, ...studio.portrait ? [] : ['portrait.webp: is missing. Draw one or choose a picture first']], trial: studio.version > 0 && issues.length === 0,
    };
  };
  const draft = () => ({ id: DRAFT, kind: 'character', name: studio.character.name.zh, changedAt: '2026-12-28T04:00:00Z', preview: card().portrait, state: studio.state, pullRequest: studio.pullRequest, link: null, guide: 'GUIDE' });
  await page.route(`https://studio.test/character/${DRAFT}/portrait.webp*`, (route) => route.fulfill({ contentType: 'image/webp', body: studio.portrait!, headers: { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } }));
  await page.route('**/api/studio/drafts', (route) => route.request().method() === 'GET' ? route.fulfill({ json: { drafts: [draft()] } })
    : (expect(route.request().postDataJSON()).toEqual({ kind: 'character' }), route.fulfill({ status: 201, json: draft() })));
  await page.route(`**/api/studio/drafts/${DRAFT}`, (route) => route.fulfill({ json: draft() }));
  await page.route(`**/api/studio/drafts/${DRAFT}/submit`, (route) => {
    studio.submits.push(route.request().postDataJSON());
    if (studio.refusal) return route.fulfill(studio.refusal);
    if (route.request().postDataJSON().version !== studio.version) return route.fulfill({ status: 409, json: { error: 'stale' } });
    studio.state = 'submitted';
    return route.fulfill({ json: { state: 'submitted', pullRequest: 'https://github.com/somebody/anify/pull/7' } });
  });
  await page.route(`**/api/studio/drafts/${DRAFT}/character`, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: card() });
    const form = await new Response(new Uint8Array(request.postDataBuffer()!), { headers: { 'content-type': request.headers()['content-type']! } }).formData();
    studio.others.shift()?.();
    const version = Number(form.get('version'));
    studio.saves.push(version);
    if (version !== studio.version) return route.fulfill({ status: 409, json: { error: 'stale' } });
    const character = JSON.parse(form.get('character') as string) as DraftCharacter;
    const picture = form.get('portrait');
    const bytes = picture instanceof Blob ? cleanPortrait(new Uint8Array(await picture.arrayBuffer())) : undefined;
    const shape = form.get('model');
    const model = shape instanceof Blob ? Buffer.from(await shape.arrayBuffer()) : undefined;
    const issues = [...draftIssues(character), ...bytes ? portraitIssues(bytes) : [], ...model ? characterModelIssues(model) : []];
    if (issues.length) return route.fulfill({ status: 400, json: { error: 'character', issues } });
    Object.assign(studio, { version: version + 1, character, ...picture !== null && { portrait: bytes ? Buffer.from(bytes) : null }, ...shape !== null && { model: model ?? null } });
    return route.fulfill({ json: card() });
  });
  return { asked, drawn, held, studio };
}

const say = async (page: Page, text: string) => { const words = page.locator('#anify-chat-message'); await words.fill(text); await words.press('Enter'); };
const steps = (page: Page) => page.locator('p:has(.lucide-check)');
const panel = (page: Page) => page.getByTestId('game-overlay-panel');
const openCard = (page: Page) => page.getByRole('button', { name: '打开名片' }).click();
const choose = (page: Page, name: string, buffer: Buffer, mimeType = 'image/webp') => panel(page).locator('input[type=file][accept="image/webp"]').setInputFiles({ name, mimeType, buffer });
const chooseModel = (page: Page, name: string, buffer: Buffer) => panel(page).getByLabel('glb 文件').setInputFiles({ name, mimeType: 'model/gltf-binary', buffer });

test('the AI writes the card and draws the portrait, and hears what the player changed by hand', async ({ page }) => {
  const { asked, drawn, studio } = await open(page);
  await page.goto('/create/characters');
  await page.getByRole('button', { name: /做一个人物/ }).click();
  await page.waitForURL(`**/create/${DRAFT}`);
  await expect(page.getByText('想做一个什么样的人物？')).toBeVisible();
  await say(page, '做一个灯塔看守');
  await expect(page.getByText(/做好了。/)).toBeVisible();
  await expect(steps(page)).toHaveText(['改了名片', '画立绘']);
  await expect(page.getByRole('heading', { name: '沈灯' })).toBeVisible();
  await expect(page.getByText('34 岁')).toBeVisible();
  await expect(page.getByAltText('立绘')).toBeVisible();
  expect(drawn).toHaveLength(1);
  expect(studio.portrait).toEqual(STORED);
  expect(studio.character.figure).toEqual({ x: expect.closeTo(FIGURE.x, 2), y: expect.closeTo(FIGURE.y, 2), width: expect.closeTo(FIGURE.width, 2), height: expect.closeTo(FIGURE.height, 2) });
  // In the upper quarter of the figure.
  expect(studio.character.face!.y).toBeGreaterThanOrEqual(studio.character.figure!.y);
  expect(studio.character.face!.y + studio.character.face!.height).toBeLessThanOrEqual(studio.character.figure!.y + studio.character.figure!.height / 4);

  await openCard(page);
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await expect.poll(() => studio.character.name).toEqual({ zh: '沈小灯', en: 'Shen Deng' });
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await say(page, '见面第一句冷淡一点');
  await expect(steps(page)).toHaveCount(3);
  await expect(page.getByText(/做好了。/)).toHaveCount(2);
  expect(asked.at(-2)).toContain('沈小灯');
  expect(studio.character.greeting.zh).toBe('灯九点亮，不等人。');
  expect(studio.character.name.zh).toBe('沈小灯');
  // The way to a first chat waits for the last save.
  await openCard(page);
  await panel(page).getByLabel('名字（英文）').fill('Little Shen Deng');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  // What the home page makes of the choice is not part of this page.
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) { if (key === 'anify-active-character') document.documentElement.dataset.chosen ??= value; setItem.call(this, key, value); };
  });
  await page.getByRole('button', { name: '和 TA 聊聊' }).click();
  await page.waitForURL(({ pathname }) => pathname === '/');
  expect(studio.character.name.en).toBe('Little Shen Deng');
  expect(await page.locator('html').getAttribute('data-chosen')).toContain(`"draft-${DRAFT}"`);
  // The instructions and tools stay the same through the conversation, and the page of a room is not there.
  const beginnings = asked.map((body) => { const { messages, tools } = JSON.parse(body); return JSON.stringify([messages[0], tools]); });
  expect(new Set(beginnings).size).toBe(1);
  expect(JSON.parse(asked[0]!).tools.map((tool: { function: { name: string } }) => tool.function.name)).toEqual(['edit_card', 'draw_portrait']);
});

test('without a connection the player fills in the card, chooses a portrait and submits both', async ({ page }) => {
  const { studio } = await open(page, { model: null });
  await page.goto('/create/characters');
  await page.getByRole('button', { name: /做一个人物/ }).click();
  await expect(page.getByText('没连接 AI 也能做')).toBeVisible();
  await openCard(page);
  await expect(panel(page).getByText('还没有选好由谁来画。')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: '画一张' })).toBeDisabled();
  await panel(page).getByLabel('年龄').fill('17');
  await expect(panel(page).getByRole('alert')).toContainText('至少 18 岁');
  const field = (name: string) => panel(page).getByLabel(name, { exact: true });
  await field('名字（中文）').fill(MO.name!.zh);
  await field('名字（英文）').fill(MO.name!.en);
  await field('一句话身份（中文）').fill(MO.title!.zh);
  await field('一句话身份（英文）').fill(MO.title!.en);
  await field('介绍（中文）').fill(MO.description!.zh);
  await field('介绍（英文）').fill(MO.description!.en);
  await field('见面第一句（中文）').fill(MO.greeting!.zh);
  await field('见面第一句（英文）').fill(MO.greeting!.en);
  await field('性格').fill(MO.persona!);
  await field('编号').fill('Lamp Keeper');
  // What is right is saved, although one field is not.
  await expect.poll(() => studio.character.persona).toBe(MO.persona);
  await expect(panel(page).getByRole('alert')).toHaveCount(2);
  expect([studio.character.age, studio.character.id]).toEqual([null, '']);
  await field('年龄').fill('34');
  await field('编号').fill('lamp-keeper');
  await expect.poll(() => [studio.character.age, studio.character.id]).toEqual([34, 'lamp-keeper']);
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  const r18 = panel(page).getByRole('button', { name: /开放 R18/ });
  await expect(r18).toHaveAttribute('aria-pressed', 'false');
  await expect(panel(page).getByText('只有立绘和年龄看上去都是成年人，才可以打开；审核时会看。')).toBeVisible();
  for (const open of [true, false, true]) {
    await r18.click();
    await expect(r18).toHaveAttribute('aria-pressed', String(open));
    await expect.poll(() => studio.character.adult).toBe(open);
  }

  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '发布' }).click();
  await expect(panel(page).getByRole('listitem')).toHaveText(['还没有能用的立绘']);
  await expect(panel(page).getByRole('button', { name: '让 AI 补好' })).toHaveCount(0);
  await panel(page).getByRole('button', { name: '自己改' }).click();
  await choose(page, 'photo.webp', Buffer.from('/9j/AAAA', 'base64'));
  await expect(panel(page).getByRole('alert')).toContainText('不是 webp');
  await choose(page, 'opaque.webp', file('figure-opaque'));
  await expect(panel(page).getByRole('alert')).toContainText('背景不是透明的');
  await choose(page, 'large.webp', Buffer.concat([file('figure'), Buffer.alloc(1_000_000)]));
  await expect(panel(page).getByRole('alert')).toContainText('最大 1 MB');
  expect(studio.portrait).toBeNull();
  await choose(page, 'figure.webp', file('figure'));
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  await panel(page).getByRole('button', { name: '关闭' }).click();

  await page.getByRole('button', { name: '发布' }).click();
  for (const text of [MO.name!.en, MO.description!.zh, MO.description!.en, MO.greeting!.zh, MO.greeting!.en, MO.persona!]) await expect(panel(page).getByText(text, { exact: true })).toBeAttached();
  await expect(panel(page).getByRole('listitem')).toHaveText([/成年人/, /不是真实存在/, /不是照搬/]);
  await expect(panel(page).getByRole('definition').first()).toHaveText('已打开');
  await panel(page).getByLabel('署名').fill('旅人');
  const send = panel(page).getByRole('button', { name: '提交审核', exact: true });
  await expect(send).toBeDisabled();
  await panel(page).getByRole('switch').or(panel(page).getByRole('button', { name: /CC BY 4.0/ })).first().click();
  studio.refusal = { status: 409, json: { error: 'id_taken' } };
  await send.click();
  await expect(panel(page).getByRole('listitem')).toHaveText(['编号和别人的人物撞了，要换一个']);
  studio.refusal = undefined;
  await panel(page).getByRole('button', { name: '自己改' }).click();
  // At once, without a pause for the save.
  await field('编号').fill('lamp-keeper-2');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '发布' }).click();
  await panel(page).getByLabel('署名').fill('旅人');
  await panel(page).getByRole('switch').or(panel(page).getByRole('button', { name: /CC BY 4.0/ })).first().click();
  await send.click();
  await expect(panel(page).getByText('已经提交！')).toBeVisible();
  expect(studio.character.id).toBe('lamp-keeper-2');
  expect(studio.submits.at(-1)).toEqual({ licence: 'CC-BY-4.0', author: '旅人', version: studio.version });
});

test('the player has a portrait drawn from their own words, sees who draws and why it failed, and can stop', async ({ page }) => {
  const { drawn, studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const wish = panel(page).getByLabel('描述想要的样子');
  const draw = panel(page).getByRole('button', { name: '画一张' });
  await expect(panel(page).getByText('由 service.test · fixed-figure 来画，每画一张都会用掉你在那里的额度。')).toBeVisible();
  for (const [failure, words] of [['fail-402', '余额或额度不足'], ['fail-refused', '不愿意画'], ['fail-opaque', '背景不是透明的']] as const) {
    await wish.fill(`A sailor ${failure}`);
    await draw.click();
    await expect(panel(page).getByRole('alert')).toContainText(words);
  }
  await wish.fill('A sailor fail-slow');
  await draw.click();
  await expect(panel(page).getByRole('status')).toContainText('正在画');
  await panel(page).getByRole('button', { name: '停止' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('停下了');
  expect(studio.saves).toEqual([]);
  await wish.fill('A sailor with a red scarf');
  await draw.click();
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  expect(drawn).toHaveLength(5);
  expect(drawn.at(-1)).toContain('A sailor with a red scarf');
  expect(studio.saves).toEqual([1]);
  const questions: string[] = [];
  const press = (accept: boolean) => {
    page.once('dialog', (dialog) => { questions.push(dialog.message()); return accept ? dialog.accept() : dialog.dismiss(); });
    return panel(page).getByRole('button', { name: '删掉立绘' }).click();
  };
  await press(false);
  expect([questions.length, studio.saves.length]).toEqual([1, 1]);
  await press(true);
  await expect.poll(() => [studio.portrait, studio.character.face, studio.character.figure]).toEqual([null, null, null]);
});

test('the player moves and resizes the box for the round picture', async ({ page }) => {
  const { studio } = await open(page, { character: MO, portrait: true });
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  await panel(page).getByRole('button', { name: '调整头像' }).click();
  const box = panel(page).getByRole('button', { name: /头像的范围/ });
  await box.scrollIntoViewIfNeeded();
  const before = (await box.boundingBox())!;
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 20, before.y + before.height / 2 + 30, { steps: 4 });
  await page.mouse.up();
  const after = (await box.boundingBox())!;
  expect([after.x - before.x, after.y - before.y].map(Math.round)).toEqual([20, 30]);
  await expect.poll(() => studio.character.face!.y).toBeGreaterThan(FACE.y + 0.05);
  await panel(page).getByRole('slider', { name: '大小' }).fill('60');
  await expect.poll(() => studio.character.face!.width).toBeCloseTo(0.6 / 1.6, 3);
  const { x } = studio.character.face!;
  await box.press('ArrowLeft');
  await expect.poll(() => studio.character.face!.x).toBeLessThan(x);
  // The portrait itself and the texts stay.
  expect([studio.character.figure, studio.character.name]).toEqual([FIGURE, MO.name]);
});

test('two pages on one card lose nothing: a late save goes on top of the newer card, and one that fails says so', async ({ page }) => {
  const { studio } = await open(page, { character: MO });
  const another = () => { studio.version += 1; studio.character = { ...studio.character, title: { zh: '别处改的身份', en: studio.character.title.en } }; };
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const name = panel(page).getByLabel('名字（中文）');
  await expect(name).toHaveValue('沈灯');
  studio.others = [another];
  await name.fill('沈大灯');
  await expect.poll(() => studio.saves).toEqual([1, 2]);
  await expect(panel(page).getByLabel('一句话身份（中文）')).toHaveValue('别处改的身份');
  expect(studio.character.name.zh).toBe('沈大灯');

  studio.others = [another, another];
  await name.fill('沈老灯');
  await expect(panel(page).getByRole('alert')).toContainText('别的页面正在改这张名片');
  await expect(name).toHaveValue('沈老灯');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  const questions: string[] = [];
  page.once('dialog', (dialog) => { questions.push(dialog.message()); return dialog.dismiss(); });
  await page.getByRole('link', { name: '返回创作' }).click();
  await expect.poll(() => questions).toEqual([expect.stringContaining('还有没存上的内容')]);
  await page.getByRole('button', { name: '再存一次' }).click();
  await expect.poll(() => studio.character.name.zh).toBe('沈老灯');
  await expect(page.getByRole('alert')).toHaveCount(0);
  // What waits for its turn is saved when the player leaves.
  await openCard(page);
  await panel(page).getByLabel('编号').fill('lamp-keeper-3');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('link', { name: '返回创作' }).click();
  await page.waitForURL('**/create/characters');
  await expect.poll(() => studio.character.id).toBe('lamp-keeper-3');
});

test('what somebody wrote elsewhere into the same field stays until the player says otherwise', async ({ page }) => {
  const { studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const persona = panel(page).getByLabel('性格', { exact: true });
  await expect(persona).toHaveValue(MO.persona!);
  const tablet = `${MO.persona} And a long story from the tablet.`;
  studio.others = [() => { studio.version += 1; studio.character = { ...studio.character, persona: tablet }; }];
  await persona.fill(`${MO.persona}!`);
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await expect(panel(page).getByText('这一项在别处也改过。')).toBeVisible();
  // The other changes are saved as ever, and more words make no difference.
  await expect.poll(() => studio.character.name.zh).toBe('沈小灯');
  await persona.fill(`${MO.persona}!!`);
  await expect(panel(page).getByText('这一项在别处也改过。')).toBeVisible();
  await expect(persona).toHaveValue(`${MO.persona}!!`);
  expect(studio.character.persona).toBe(tablet);
  await panel(page).getByRole('button', { name: '再存一次' }).click();
  await expect.poll(() => studio.character.persona).toBe(`${MO.persona}!!`);
  await expect(panel(page).getByRole('alert')).toHaveCount(0);

  // Studio has it, but the answer gets lost, and so does the next request, while the player types on.
  const lost = ['half', undefined];
  await page.route('**/api/studio/drafts/*/character', async (route) => {
    if (route.request().method() !== 'PUT' || !lost.length) return route.fallback();
    const persona = lost.shift();
    if (persona) {
      studio.version += 1;
      studio.character = { ...studio.character, persona };
    }
    await route.abort();
  });
  await persona.fill('half');
  await expect(panel(page).getByRole('alert')).toContainText('没能存上');
  await persona.fill('half and');
  await expect.poll(() => lost.length).toBe(0);
  await expect(panel(page).getByRole('alert')).toContainText('没能存上');
  await persona.fill('half and whole');
  await expect.poll(() => studio.character.persona).toBe('half and whole');
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
});

test('the AI does not write over what the player wrote while it was thinking', async ({ page }) => {
  const { asked, held, studio } = await open(page, { character: { ...MO, greeting: { zh: '你好。', en: 'Hello.' } } });
  const release = Promise.withResolvers<void>();
  held.answer = release.promise;
  await page.goto(`/create/${DRAFT}`);
  // The first script writes the whole card.
  await say(page, '做一个灯塔看守');
  await expect.poll(() => asked.length).toBe(1);
  await openCard(page);
  await panel(page).getByLabel('见面第一句（中文）').fill('这句是我写的。');
  await panel(page).getByLabel('性格', { exact: true }).fill('你是沈灯。');
  await expect.poll(() => studio.character.persona).toBe('你是沈灯。');
  release.resolve();
  await expect(page.getByText(/做好了。/)).toBeVisible();
  expect(studio.character.greeting).toEqual({ zh: '这句是我写的。', en: MO.greeting!.en });
  expect(studio.character.persona).toBe('你是沈灯。');
  // It hears what stayed and what the player wrote.
  expect(asked[1]).toContain('greeting.zh, persona changed since you last saw the card');
  expect(asked[1]).toContain('这句是我写的。');
});

test('the player publishes only what they have read', async ({ page }) => {
  const { studio } = await open(page, { character: MO, portrait: true });
  await page.goto(`/create/${DRAFT}`);
  await page.getByRole('button', { name: '发布' }).click();
  const agree = panel(page).getByRole('switch').or(panel(page).getByRole('button', { name: /CC BY 4.0/ })).first();
  const send = panel(page).getByRole('button', { name: '提交审核', exact: true });
  await panel(page).getByLabel('署名').fill('旅人');
  await agree.click();
  studio.version += 1;
  studio.character = { ...studio.character, persona: '别处改过的性格。' };
  await send.click();
  await expect(panel(page).getByText(/内容刚刚改过了/)).toBeVisible();
  await expect(panel(page).getByText('别处改过的性格。')).toBeAttached();
  await expect(send).toBeDisabled();
  expect(studio.state).toBe('draft');
  // It also counts when the page itself hears of the change.
  await agree.click();
  await expect(send).toBeEnabled();
  studio.version += 1;
  studio.character = { ...studio.character, persona: '又改了一次。' };
  // It reads again when the player comes back, but not every time.
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(panel(page).getByText('又改了一次。')).toBeAttached({ timeout: 500 });
  }).toPass();
  await expect(send).toBeDisabled();
  await agree.click();
  await send.click();
  await expect(panel(page).getByText('已经提交！')).toBeVisible();
  expect(studio.submits.map((submit) => (submit as { version: number }).version)).toEqual([1, 3]);
});

test('what could not be saved without a network is saved when it is back', async ({ page }) => {
  const { studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  await expect(panel(page).getByLabel('名字（中文）')).toHaveValue('沈灯');
  // An answer of the test would come without a network too.
  let isOffline = true;
  await page.route(`**/api/studio/drafts/${DRAFT}/character`, (route) => isOffline ? route.abort() : route.fallback());
  await page.context().setOffline(true);
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await expect(panel(page).getByRole('alert')).toContainText('没能存上');
  isOffline = false;
  await page.context().setOffline(false);
  await expect.poll(() => studio.character.name.zh).toBe('沈小灯');
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
});

test('the portrait before the last one comes back until the player leaves the page', async ({ page }) => {
  const { studio } = await open(page, { character: MO, portrait: true });
  const old = Buffer.from(file('figure'));
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const back = panel(page).getByRole('button', { name: '换回上一张' });
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  await expect(back).toHaveCount(0);
  await panel(page).getByLabel('描述想要的样子').fill('A sailor');
  await panel(page).getByRole('button', { name: '画一张' }).click();
  await back.click();
  await expect.poll(() => studio.saves).toEqual([1, 2]);
  // With its own round picture.
  await expect.poll(() => [studio.character.face, studio.character.figure]).toEqual([FACE, FIGURE]);
  expect(studio.portrait).toEqual(Buffer.from(cleanPortrait(new Uint8Array(old))));
  await expect(back).toBeVisible();
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('link', { name: '返回创作' }).click();
  await page.getByRole('link', { name: /沈灯/ }).click();
  await openCard(page);
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  await expect(back).toHaveCount(0);
});

test('a text that is too long stays whole and says so, and is saved once it fits', async ({ page }) => {
  const { studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const persona = panel(page).getByLabel('性格', { exact: true });
  await persona.fill('长'.repeat(9000));
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await expect(panel(page).getByText('太长了，还没存。最多 6000 字，现在 9000 字。')).toBeVisible();
  await expect.poll(() => studio.character.name.zh).toBe('沈小灯');
  expect((await persona.inputValue()).length).toBe(9000);
  expect(studio.character.persona).toBe(MO.persona);
  await persona.fill('长'.repeat(6000));
  await expect.poll(() => studio.character.persona.length).toBe(6000);
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
});

test('a drawing of the AI goes on when the player leaves, and is neither lost nor paid for twice', async ({ page }) => {
  const { asked, drawn, held, studio } = await open(page);
  const release = Promise.withResolvers<void>();
  held.drawing = release.promise;
  await page.goto(`/create/${DRAFT}`);
  await say(page, '做一个灯塔看守');
  await expect.poll(() => drawn.length).toBe(1);
  // The AI goes on by itself and asks for its drawing again, which is still the same.
  await page.getByRole('link', { name: '返回创作' }).click();
  await page.getByRole('link', { name: /沈灯/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '画完前别切走' })).toBeVisible();
  await expect.poll(() => asked.length).toBe(3);
  // It is done while nobody looks.
  await page.getByRole('link', { name: '返回创作' }).click();
  release.resolve();
  await expect.poll(() => studio.portrait).toEqual(STORED);
  await page.getByRole('link', { name: /沈灯/ }).click();
  await expect(page.getByAltText('立绘')).toBeVisible();
  await expect(page.getByText(/做好了。/)).toBeVisible();
  expect(drawn).toHaveLength(1);
});

test('a drawing of the player is still there after they left and came back, and only they stop it', async ({ page }) => {
  const { drawn, held, studio } = await open(page, { character: MO });
  const release = Promise.withResolvers<void>();
  held.drawing = release.promise;
  await page.goto(`/create/${DRAFT}`);
  const draw = async () => {
    await openCard(page);
    await panel(page).getByLabel('描述想要的样子').fill('A sailor');
    await panel(page).getByRole('button', { name: '画一张' }).click();
  };
  const leaveAndReturn = async () => {
    await panel(page).getByRole('button', { name: '关闭' }).click();
    await page.getByRole('link', { name: '返回创作' }).click();
    await page.getByRole('link', { name: /沈灯/ }).click();
    await openCard(page);
    await expect(panel(page).getByRole('status')).toContainText('画完前别切走');
    await expect(panel(page).getByRole('button', { name: '画一张' })).toHaveCount(0);
  };
  await draw();
  await leaveAndReturn();
  await panel(page).getByRole('button', { name: '停止' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('停下了');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await draw();
  await leaveAndReturn();
  release.resolve();
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  expect(studio.portrait).toEqual(STORED);
  expect(drawn).toHaveLength(2);
});

test('a drawing that could not be saved is not paid for again', async ({ page }) => {
  const { drawn, studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  let broken = true;
  await page.route(`**/api/studio/drafts/${DRAFT}/character`, (route) => broken && route.request().method() === 'PUT' ? route.abort() : route.fallback());
  await openCard(page);
  await panel(page).getByLabel('描述想要的样子').fill('A sailor');
  await panel(page).getByRole('button', { name: '画一张' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('没能存上');
  broken = false;
  await panel(page).getByRole('button', { name: '再存一次' }).click();
  await expect(panel(page).getByAltText('立绘')).toBeVisible();
  expect(drawn).toHaveLength(1);
  expect(studio.portrait).toEqual(STORED);
});

test('a picture that Studio refuses does not hold up the texts', async ({ page }) => {
  const { studio } = await open(page, { character: MO });
  await page.goto(`/create/${DRAFT}`);
  await page.route(`**/api/studio/drafts/${DRAFT}/character`, (route) => route.request().postData()?.includes('name="portrait"')
    ? route.fulfill({ status: 400, json: { error: 'character', issues: ['portrait.webp: has no transparent background'] } }) : route.fallback());
  await openCard(page);
  await choose(page, 'figure.webp', file('figure'));
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await expect(panel(page).getByRole('alert')).toHaveText('这张图不能用作立绘，没有存下来。');
  await expect.poll(() => studio.character.name.zh).toBe('沈小灯');
  expect([studio.portrait, studio.character.figure]).toEqual([null, null]);
});

for (const [language, width, height] of [['zh', 390, 844], ['zh', 320, 568], ['en', 390, 844], ['en', 320, 568]] as const) test(`the pages of a character fit a phone of ${width} in ${language}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const en = language === 'en';
  const shot = async (name: string) => {
    // A panel comes in slowly.
    if (await panel(page).count()) await expect(panel(page)).toHaveCSS('opacity', '1');
    if (shots) await page.screenshot({ path: `${shots}/character-${name}-${language}-${width}.png` });
  };
  await open(page, { language, character: MO, portrait: true });
  await page.goto('/create');
  const work = page.getByRole('link', { name: /沈灯/ });
  await expect(work).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot('home');
  await work.click();
  const card = page.getByRole('button', { name: en ? 'Open the card' : '打开名片' });
  const portrait = page.getByAltText(en ? 'Portrait' : '立绘');
  await expect.poll(() => portrait.evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBe(1024);
  const input = page.locator('#anify-chat-message');
  await expect(input).toBeEnabled();
  const share = page.getByRole('button', { name: en ? 'Publish' : '发布' });
  await expectLocatorInViewport(share, 'the button to submit');
  await expectLocatorInViewport(input, 'the input');
  await expectNoHorizontalOverflow(page);
  await shot('editor');
  // As high as the keyboard of an iPhone.
  await input.focus();
  await page.addStyleTag({ content: `:root { --keyboard-inset-bottom: ${height * 0.38}px !important }` });
  await expect(share).toBeHidden();
  await expectLocatorInViewport(card, 'the card above the keyboard');
  await expectLocatorInViewport(input, 'the input above the keyboard');
  await shot('keyboard');
  await page.addStyleTag({ content: ':root { --keyboard-inset-bottom: 0px !important }' });
  await input.blur();
  await card.click();
  await expect(panel(page).getByAltText(en ? 'Portrait' : '立绘')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot('card');
  await panel(page).getByRole('button', { name: en ? 'Adjust the round picture' : '调整头像' }).click();
  await expect(panel(page).getByRole('slider')).toBeVisible();
  await shot('head');
  const r18 = panel(page).getByRole('button', { name: en ? /Open for R18/ : /开放 R18/ });
  await r18.scrollIntoViewIfNeeded();
  await expect(r18).toHaveAttribute('aria-pressed', 'false');
  await expectNoHorizontalOverflow(page);
  await shot('r18');
  await panel(page).getByLabel(en ? 'Personality' : '性格').scrollIntoViewIfNeeded();
  await shot('fields');
  await panel(page).getByRole('button', { name: en ? 'Close' : '关闭' }).click();
  await share.click();
  await expect(panel(page).getByRole('listitem')).toHaveCount(3);
  await expectNoHorizontalOverflow(page);
  await shot('submit');
  const opened = panel(page).getByRole('definition').first();
  await expect(opened).toHaveText(en ? 'Off' : '没有打开');
  await opened.scrollIntoViewIfNeeded();
  await shot('submit-r18');
});

for (const [language, width, height] of [['zh', 568, 320], ['en', 568, 320], ['en', 844, 390]] as const) test(`the portrait and the conversation both fit a phone on its side of ${width} in ${language}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page, { language, character: MO, portrait: true });
  await page.goto(`/create/${DRAFT}`);
  const portrait = page.getByAltText(language === 'en' ? 'Portrait' : '立绘');
  await expect.poll(() => portrait.evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBe(1024);
  const seen = await page.getByRole('button', { name: language === 'en' ? 'Open the card' : '打开名片' }).boundingBox();
  expect(seen!.height).toBeGreaterThan(100);
  const input = page.locator('#anify-chat-message');
  await expect(input).toBeEnabled();
  await expectLocatorInViewport(input, 'the input');
  await expectLocatorInViewport(page.getByRole('button', { name: language === 'en' ? 'Publish' : '发布' }), 'the button to submit');
  await expectNoHorizontalOverflow(page);
  if (shots) await page.screenshot({ path: `${shots}/character-side-${language}-${width}.png` });
});

test('the player adds a 3D model, learns what is wrong with one, reads that it becomes public, and removes it again', async ({ page }) => {
  const { studio } = await open(page, { character: MO, portrait: true });
  const [glb, draco] = [pack(figureParts()), pack({ ...figureParts(), gltf: { ...figureParts().gltf, extensionsRequired: ['KHR_draco_mesh_compression'] } })];
  await page.goto(`/create/${DRAFT}`);
  await openCard(page);
  const model = panel(page).getByRole('region', { name: '3D 模型' });
  await expect(model.getByRole('button', { name: '删掉 3D 模型' })).toHaveCount(0);
  // Without an upload.
  await chooseModel(page, 'photo.glb', file('figure'));
  await expect(model.getByRole('alert')).toContainText('不是完整的 glb 文件');
  await chooseModel(page, 'large.glb', Buffer.concat([glb, Buffer.alloc(8 * 1024 * 1024)]));
  await expect(model.getByRole('alert')).toContainText('最大 8 MB');
  expect(studio.saves).toEqual([]);
  // Studio finds the rest. What the player wrote together with it is saved all the same.
  await panel(page).getByLabel('名字（中文）').fill('沈小灯');
  await chooseModel(page, 'draco.glb', draco);
  await expect(model.getByRole('alert')).toContainText('Draco');
  await expect.poll(() => studio.character.name.zh).toBe('沈小灯');
  expect(studio.model).toBeNull();

  await chooseModel(page, 'keeper.glb', glb);
  await expect(model.getByText('已经有 3D 模型，0.1 MB。')).toBeVisible();
  await expect(model.getByRole('alert')).toHaveCount(0);
  expect(studio.model).toEqual(glb);
  await model.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  if (shots) await page.screenshot({ path: `${shots}/character-model.png` });
  // A later change leaves it alone.
  await panel(page).getByLabel('名字（中文）').fill('沈大灯');
  await expect.poll(() => studio.character.name.zh).toBe('沈大灯');
  expect(studio.model).toEqual(glb);

  const isPublic = panel(page).getByText('3D 模型（0.1 MB）也会公开，别人可以下载。');
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '发布' }).click();
  await expect(isPublic).toBeVisible();
  await panel(page).getByRole('button', { name: '取消' }).click();
  await openCard(page);
  page.once('dialog', (dialog) => dialog.accept());
  await panel(page).getByRole('button', { name: '删掉 3D 模型' }).click();
  await expect.poll(() => studio.model).toBeNull();
  await panel(page).getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '发布' }).click();
  await expect(panel(page).getByLabel('署名')).toBeVisible();
  await expect(isPublic).toHaveCount(0);
  expect(studio.portrait).not.toBeNull();
});
