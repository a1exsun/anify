import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { globSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { sampleWorld, testCharacter } from '../../packages/module-contract/tests/sample.ts';
import { homeWorld } from './context.ts';
import { RUNS as ROOM } from './room-script.ts';
import { RUNS as WORLD } from './world-script.ts';

const PORT = Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110) + 30;
const studio = `http://localhost:${PORT + 1}`;
const api = `http://localhost:${PORT + 2}`;
const account = { email: 'player@anify.test', password: 'anify-local' };

/** A save begins in a world. */
const skip = homeWorld().empty;

let local: ChildProcess;
let browser: Browser;
/** Comes along on every trial. */
const characterId = 'lynn';
before(async () => {
  if (skip) return;
  local = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), '--port', String(PORT), '--reset'], { stdio: ['ignore', 'pipe', 'inherit'] });
  for await (const line of createInterface(local.stdout!)) if (line.includes('Ctrl+C')) break;
  browser = await chromium.launch({ args: ['--mute-audio'] });
  await play('POST', 'save', { name: 'Tester', language: 'en' });
});
after(async () => {
  if (skip) return;
  await browser?.close();
  local.kill('SIGINT');
  if (local.exitCode === null) await once(local, 'exit');
});

/** Merges a pull request, or takes a world down, as a maintainer does. */
const maintain = async (path: string) => assert.equal((await fetch(`http://localhost:${PORT}/__local/${path}`)).status, 200, path);
async function engine(method: string, path: string, body?: unknown) {
  const response = await fetch(`${api}/engine/api/v1/${path}`, {
    method, body: JSON.stringify(body),
    headers: { Authorization: 'Bearer local', 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  return { status: response.status, body: await response.json() as any };
}
async function play(method: string, path: string, body?: unknown) {
  const answer = await engine(method, `player/${path}`, body);
  assert.equal(answer.status, 200, `${path}: ${JSON.stringify(answer.body)}`);
  return answer.body;
}
/** Calls a tool of Studio, as an AI does. */
async function call(name: string, args: object) {
  const response = await fetch(`${studio}/mcp`, {
    method: 'POST', headers: { Authorization: 'Bearer local', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const { result } = await response.json() as { result: { isError: boolean; content: { text: string; data: string; mimeType: string }[] } };
  assert.equal(result.isError, false, result.content[0]!.text);
  return { ...JSON.parse(result.content[0]!.text), pictures: result.content.length - 1, content: result.content };
}

const listed = async () => (await engine('GET', 'worlds')).body.map(({ id }: { id: string }) => id);

// First, because the games are open only while the player is on no adventure.
test('every game in the folder can be opened from the apartment', { skip }, async () => {
  const folders = globSync('*/package.json', { cwd: new URL('../../apps/web/games/', import.meta.url) }).length;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
  await page.goto(`http://localhost:${PORT}/login`);
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('input[name="password"]').press('Enter');
  // Vite makes every page on its first request.
  await expect(page).not.toHaveURL(/login/, { timeout: 30_000 });
  await page.goto(`http://localhost:${PORT}/explore`);
  await expect(page.locator('nav [data-point-kind="adventure"]')).toBeVisible({ timeout: 30_000 });
  const games = page.locator('nav [data-point-kind="game"]');
  await expect(games).toHaveCount(folders);
  const host = page.getByTestId('game-host');
  for (const game of await games.all()) {
    await game.click();
    // The words of loading leave once the game has answered from its sandbox and its table stands.
    await expect(host).toBeVisible();
    await expect(host.getByText(/^(Loading|Setting up)/)).toHaveCount(0);
    await host.getByRole('button', { name: /^(Exit game|Leave)$/ }).first().click();
    await page.getByRole('button', { name: 'Confirm exit' }).click();
    await expect(host).toHaveCount(0);
  }
  await page.close();
});

/** What the page of Web asks Studio about the drafts of its player. */
const drafts = async (path = '', method = 'GET', body?: object) => {
  const answer = await fetch(`http://localhost:${PORT}/api/studio/drafts${path}`, { method, headers: { Authorization: 'Bearer local' }, body: body && JSON.stringify(body) });
  return { status: answer.status, body: await answer.json() as any };
};
/** Shows a draft in a frame of the page, as Web does. `ask` sends a message and gives its answer. */
async function framed(page: Page, link: string) {
  await page.evaluate((link) => {
    const frame = Object.assign(document.createElement('iframe'), { src: link });
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 99999';
    const heard: any[] = [];
    addEventListener('message', ({ source, data }) => { if (source === frame.contentWindow) heard.push(data); });
    Object.assign(window, { frame, heard });
    document.body.append(frame);
  }, link);
  const answer = async (matches: object) => {
    let found: any;
    await expect.poll(async () => found = (await page.evaluate('heard') as object[]).find((message) => Object.entries(matches).every(([key, value]) => (message as any)[key] === value)), { timeout: 30_000 }).toBeTruthy();
    return found;
  };
  await answer({ type: 'anify.draft.ready' });
  let count = 0;
  return async (type: 'run' | 'photos', content: string) => {
    const id = String(count += 1);
    await page.evaluate(`(async () => frame.contentWindow.postMessage({ type: 'anify.draft.${type}', id: '${id}', ...${content} }, '*'))()`);
    return answer({ id });
  };
}

test('a player builds a room in a frame of Web, submits it and finds it at the door after the merge', { skip }, async () => {
  const { status, body: { id, link } } = await drafts('', 'POST', { kind: 'room', place: { type: 'apartment', building: 'first', unit: 201 } });
  assert.equal(status, 201);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // The real page of Web, whose headers decide what a frame may show.
  await page.goto(`http://localhost:${PORT}/login`);
  const ask = await framed(page, link);
  const { error, issues } = await ask('run', JSON.stringify({ code: `
    const add = (name, size, ...at) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ color: 'pink' }))
      mesh.name = name
      mesh.position.set(...at)
      scene.add(mesh)
    }
    add('floor', [4, 0.1, 4], 0, -0.05, 0)
    add('wall', [4, 2.8, 0.1], 0, 1.4, -2)
    Object.assign(room, { id: 'players-room', name: { zh: '玩家的房间', en: 'Room of a player' }, description: { zh: '测试', en: 'Test' } })
    look({ from: [2, 2, 4], to: [0, 1, 0], cover: true })` }));
  assert.deepEqual([error, issues], [undefined, []]);
  await page.close();

  const { version } = await (await fetch(`${studio}/room/${id}/room.json`)).json() as { version: number };
  const { body: submitted } = await drafts(`/${id}/submit`, 'POST', { licence: 'CC-BY-4.0', author: 'Lin', version });
  assert.equal(submitted.state, 'submitted');
  await maintain(`merge/${submitted.pullRequest.split('/').pop()}`);
  await expect.poll(async () => (await engine('GET', 'rooms')).body.rooms.map(({ id, author, place }: { id: string; author: string; place: { unit?: number } }) => `${id} by ${author} in ${place.unit}`), { timeout: 15_000 }).toContain('players-room by Lin in 201');
  assert.equal((await drafts()).body.drafts.find((draft: { id: string }) => draft.id === id).state, 'live');
});

test('a player makes a character, can talk to it at once, and every player gets it after the merge', { skip }, async () => {
  const listed = async () => (await engine('GET', 'characters')).body.characters as { id: string; author: string; portrait: string; persona?: string }[];
  const ours = await listed();
  assert.deepEqual(ours.filter(({ author }) => author === 'Anify').map(({ id }) => id), ['lynn', 'lyra', 'thera']);
  assert.equal(ours[0]!.persona, undefined);
  const portrait = new Uint8Array(await (await fetch(`http://localhost:${PORT}${ours[0]!.portrait}`)).arrayBuffer());

  const { status, body: { id, link } } = await drafts('', 'POST', { kind: 'character' });
  assert.deepEqual([status, link], [201, null]);
  const form = new FormData();
  form.set('version', '0');
  form.set('character', JSON.stringify({ ...testCharacter(), id: 'players-friend', author: '' }));
  form.set('portrait', new Blob([portrait]));
  // Through Web, as its page sends it.
  const saved = await fetch(`http://localhost:${PORT}/api/studio/drafts/${id}/character`, { method: 'PUT', headers: { Authorization: 'Bearer local' }, body: form });
  const card = await saved.json() as { version: number; issues: string[]; trial: boolean; portrait: string };
  assert.deepEqual([saved.status, card.issues, card.trial], [200, [], true]);
  assert.equal((await fetch(card.portrait)).headers.get('Content-Type'), 'image/webp');
  const trial = await (await fetch(`${studio}/character/${id}/trial`)).json() as { characterId: string; portrait: string };
  assert.equal(trial.characterId, `draft-${id}-1`);
  assert.equal((await fetch(`http://localhost:${PORT}${trial.portrait}`)).status, 200);

  const { body: submitted } = await drafts(`/${id}/submit`, 'POST', { licence: 'CC-BY-4.0', author: 'Lin', version: card.version });
  await maintain(`merge/${submitted.pullRequest.split('/').pop()}`);
  await expect.poll(async () => (await listed()).map(({ id }) => id), { timeout: 15_000 }).toEqual(['lynn', 'lyra', 'players-friend', 'thera']);
});

test('a player tells a world in a frame of Web, adds a photo, tries it out and submits it', { skip }, async () => {
  const { status, body: { id, link } } = await drafts('', 'POST', { kind: 'world' });
  assert.equal(status, 201);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  await page.addInitScript(() => { if (!('gpu' in navigator)) Object.defineProperty(navigator, 'gpu', { value: {} }); });
  await page.goto(`http://localhost:${PORT}/login`);
  const ask = await framed(page, link);
  const told = await ask('run', JSON.stringify({ code: `
    Object.assign(world, ${JSON.stringify({ ...sampleWorld(), author: '' })})
    world.worldId = 'fern-town'
    for (const [language, name] of [['zh', '蕨镇'], ['en', 'Fern Town']]) {
      const { metadata } = world.locales[language]
      Object.assign(metadata.world, { id: 'fern-town', name })
      for (const realm of metadata.realms) realm.id = 'fern-town'
      for (const place of [...metadata.areas, ...metadata.regions]) if (place.realmId) place.realmId = 'fern-town'
    }` }));
  assert.deepEqual([told.error, told.issues, told.trial], [undefined, [], true]);
  const added = await ask('photos', "{ files: [await (await fetch('/background.webp')).blob()] }");
  assert.deepEqual([added.error, added.paths, added.trial], [undefined, ['pictures/photo-1.jpg'], false]);
  assert.equal((await fetch(`${studio}/world/${id}/trial`)).status, 404);
  const used = await ask('run', JSON.stringify({ code: "for (const { metadata } of Object.values(world.locales)) metadata.world.coverImage = 'pictures/photo-1.jpg'" }));
  assert.deepEqual([used.error, used.issues, used.trial], [undefined, [], true]);
  if (process.env.ANIFY_STATES_SCREENSHOTS) await page.screenshot({ path: `${process.env.ANIFY_STATES_SCREENSHOTS}/world-in-web.png` });

  // The link that tries it out leads over the sign-in to the adventures, where the draft comes first.
  await page.goto(`http://localhost:${PORT}/explore?world=${id}`);
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('input[name="password"]').press('Enter');
  await expect(page.getByTestId(`adventure-entry-world-draft-${id}-3`)).toContainText(/蕨镇|Fern Town/, { timeout: 30_000 });
  const trial = await (await fetch(`${studio}/world/${id}/trial`)).json() as { worldId: string; version: number };
  const active = { worldId: trial.worldId, characterId };
  await play('POST', 'adventure/enter', { ...active, language: 'zh' });
  await play('POST', 'adventure/leave', active);

  const { body: submitted } = await drafts(`/${id}/submit`, 'POST', { licence: 'CC-BY-4.0', author: 'Lin', version: trial.version });
  assert.equal(submitted.state, 'submitted');
  await maintain(`merge/${submitted.pullRequest.split('/').pop()}`);
  await expect.poll(async () => (await engine('GET', 'worlds')).body.map(({ id, author }: { id: string; author: string }) => `${id} by ${author}`), { timeout: 15_000 }).toContain('fern-town by Lin');
  // The list of adventures that players see.
  await page.reload();
  await expect(page.getByTestId('adventure-entry-world-fern-town')).toContainText(/蕨镇|Fern Town/, { timeout: 30_000 });
  await maintain('revert/fern-town');
  await expect.poll(listed).not.toContain('fern-town');
  await page.close();
});

test('a world that is written, submitted and merged in Studio can be played at once', { skip }, async () => {
  const page = await browser.newPage();
  await page.goto(`${studio}/sign-in`);
  await page.getByLabel('Email').fill(account.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Create world' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill('Test town');
  await dialog.getByRole('button', { name: /Create/ }).click();
  await expect(dialog).toBeHidden();

  const both = async (field: string) => {
    await page.getByRole('tabpanel', { name: `${field} 中文` }).getByRole('textbox').fill('文字');
    await page.getByRole('tablist', { name: `${field} language` }).getByRole('tab', { name: 'EN' }).click();
    await page.getByRole('tabpanel', { name: `${field} English` }).getByRole('textbox').fill('Text');
  };
  const save = async () => {
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('No unsaved changes.')).toBeVisible();
  };
  const form = page.getByRole('main');
  await page.goto(`${studio}/content?dimension=metadata:world`);
  await both('Description');
  await page.getByRole('switch', { name: 'Available' }).click();
  await page.getByPlaceholder('Public name, no email address').fill('Tester');
  const worldId = await form.locator('input').first().inputValue();
  await save();
  for (const [id, type, other] of [['town', 'town', 'woods'], ['woods', 'adventure', 'town']] as const) {
    await page.goto(`${studio}/content?dimension=metadata:areas`);
    await page.getByRole('button', { name: 'Add Location' }).click();
    await both('Name');
    await form.getByRole('combobox').first().click();
    await page.getByRole('option', { name: type, exact: true }).click();
    await form.getByPlaceholder('one ID per line').nth(1).fill(other);
    await form.locator('input').first().fill(id);
    await save();
  }
  await page.getByRole('button', { name: 'Submit to repository' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Agree and submit' }).click();
  await maintain(`merge/${(await page.getByRole('link', { name: /\/pull\/\d+$/ }).textContent())!.split('/').at(-1)}`);
  await expect.poll(listed).toContain(worldId);
  assert.equal((await engine('GET', `worlds/${worldId}/metadata`)).body.author, 'Tester');
  await page.close();

  const active = { worldId, characterId };
  await play('POST', 'adventure/enter', { ...active, language: 'en' });
  await play('POST', 'action', { active, command: 'explore.enter woods' });
  const { game } = (await play('GET', 'save')).record;
  assert.deepEqual([game.worldId, game.currentAreaId], [worldId, 'woods']);
  await play('POST', 'adventure/leave', active);
});

test('a world that a program writes on the phone is tried out, merged with its picture and taken down again', { skip }, async () => {
  const { draft, link, guide } = await call('open', { kind: 'world' });
  assert.match(guide, /format/);
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  await phone.goto(link);
  await expect(phone.getByRole('status')).toHaveText('已连接，等 AI 动手');

  const begun = await call('run', { draft, code: `
    Object.assign(world, ${JSON.stringify(sampleWorld())})
    world.worldId = 'moss-town'
    for (const [language, name] of [['zh', '苔镇'], ['en', 'Moss Town']]) {
      const { metadata } = world.locales[language]
      Object.assign(metadata.world, { id: 'moss-town', name, coverImage: 'pictures/cover.jpg' })
      for (const realm of metadata.realms) realm.id = 'moss-town'
      for (const place of [...metadata.areas, ...metadata.regions]) if (place.realmId) place.realmId = 'moss-town'
    }
    return fight(world.locales.en.metadata.enemies[0].id, { level: 1 })` });
  assert.deepEqual(begun.issues, ['world.json: locales.zh.metadata.world.coverImage names pictures/cover.jpg, which does not exist']);
  assert.equal(begun.value.wins + begun.value.losses + begun.value.unfinished, 200);
  await expect(phone.getByRole('link', { name: '试玩' })).toBeHidden();
  assert.equal((await fetch(`${link}/trial`)).status, 404);

  const finished = await call('run', { draft, code: `
    await picture('cover', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><rect width="800" height="450" fill="#476b4a"/><circle cx="600" cy="120" r="50" fill="#ffe9a8"/><path d="M0 330q200-120 400-20t400-40v180H0z" fill="#2b4531"/></svg>')
    await look('pictures/cover.jpg', '/assets/characters/odo.webp')` });
  assert.deepEqual([finished.error, finished.issues, finished.pictures], [undefined, [], 2]);
  await expect(phone.getByRole('link', { name: '试玩' })).toHaveAttribute('href', `http://localhost:${PORT}/explore?world=${draft}`);
  await expect.poll(() => phone.locator('#cover').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1024);
  if (process.env.ANIFY_STATES_SCREENSHOTS) await phone.screenshot({ path: `${process.env.ANIFY_STATES_SCREENSHOTS}/world-page.png` });

  // The trial, as Web asks for it.
  const trial = await (await fetch(`${link}/trial`)).json() as { worldId: string; name: { zh: string }; coverImage: string };
  assert.deepEqual([trial.worldId, trial.name.zh], [`draft-${draft}-2`, '苔镇']);
  const cover = await fetch(`${api}/engine${trial.coverImage}`);
  assert.deepEqual([cover.status, cover.headers.get('content-type')], [200, 'image/jpeg']);
  const active = { worldId: trial.worldId, characterId };
  await play('POST', 'adventure/enter', { ...active, language: 'zh' });
  assert.equal((await play('GET', 'save')).record.game.worldId, trial.worldId);
  await play('POST', 'adventure/leave', active);

  const { pullRequest } = await call('submit', { draft, licence: 'CC-BY-4.0' });
  assert.ok(!(await listed()).includes('moss-town'));
  await maintain(`merge/${pullRequest.split('/').at(-1)}`);
  await expect.poll(listed).toContain('moss-town');
  await play('POST', 'adventure/enter', { worldId: 'moss-town', characterId, language: 'zh' });
  await maintain('revert/moss-town');
  await expect.poll(listed).not.toContain('moss-town');
  await phone.close();
});

test('the room of the fixed replies is built on the real page, has nothing left to correct and can be submitted', { skip }, async () => {
  const { draft, link } = await call('open', { kind: 'room', place: { type: 'apartment', building: 'first', unit: 101 } });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  await phone.goto(link);
  await expect(phone.getByRole('status')).toHaveText('已连接，等 AI 动手');
  for (const [part, { length }] of ROOM.entries()) {
    for (const [step, { code }] of ROOM[part]!.entries()) {
      const done = await call('run', { draft, code });
      assert.deepEqual([done.error, done.issues, done.pictures], [undefined, [], 1], `run ${part + 1}.${step + 1} of ${length}`);
      if (process.env.ANIFY_STATES_SCREENSHOTS) await writeFile(`${process.env.ANIFY_STATES_SCREENSHOTS}/room-${part + 1}-${step + 1}.jpg`, Buffer.from(done.content[1].data, 'base64'));
    }
  }
  assert.match((await call('submit', { draft, licence: 'CC-BY-4.0' })).pullRequest, /\/pull\/\d+$/);
  await phone.close();
});

test('the world of the fixed replies can be tried out on the real page, also with a photo of the player', { skip }, async () => {
  const { body: { link } } = await drafts('', 'POST', { kind: 'world' });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  await page.goto(`http://localhost:${PORT}/login`);
  const ask = await framed(page, link);
  for (const [part, runs] of WORLD.entries()) {
    if (part) assert.deepEqual((await ask('photos', "{ files: [await (await fetch('/background.webp')).blob()] }")).paths, ['pictures/photo-1.jpg']);
    const done = [];
    for (const { code } of runs) done.push(await ask('run', JSON.stringify({ code })));
    assert.deepEqual(done.map(({ error }) => error), runs.map(() => undefined));
    assert.deepEqual([done.at(-1).issues, done.at(-1).trial, done.at(-1).pictures.length], [[], true, 1]);
  }
  await page.close();
});
