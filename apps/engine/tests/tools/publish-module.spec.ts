import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { PublishedCharacter } from '@anify/module-contract/character';
import type { PublishedRoom } from '@anify/module-contract/room';
import { figureParts, pack, sampleCharacter, sampleRoom, sampleWorld } from '../../../../packages/module-contract/tests/sample.ts';
import { createEnv, MemoryKV, send } from '../helpers/engine-env.ts';

const engine = join(import.meta.dirname, '../..');

/** A copy of the script beside a stand-in for Wrangler, which writes down its calls and keeps every file. Nothing reaches Cloudflare. */
function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'anify-publish-module-test-'));
  for (const folder of ['engine/scripts', 'engine/node_modules/.bin', 'ue/host', 'kept']) mkdirSync(join(root, folder), { recursive: true });
  cpSync(join(engine, 'scripts/publish-module.ts'), join(root, 'engine/scripts/publish-module.ts'));
  symlinkSync(join(engine, 'node_modules/@anify'), join(root, 'engine/node_modules/@anify'));
  for (const file of ['release.ts', 'notices.ts']) cpSync(join(engine, '../ue/host', file), join(root, 'ue/host', file));
  for (const folder of ['rooms/test-room', 'worlds/test-bay', 'characters/test-friend']) mkdirSync(join(root, folder), { recursive: true });
  for (const [name, bytes] of Object.entries(sampleRoom())) writeFileSync(join(root, 'rooms/test-room', name), bytes);
  writeFileSync(join(root, 'worlds/test-bay/world.json'), JSON.stringify(sampleWorld()));
  for (const [name, bytes] of Object.entries(sampleCharacter())) writeFileSync(join(root, 'characters/test-friend', name), bytes);
  const wrangler = join(root, 'engine/node_modules/.bin/wrangler');
  writeFileSync(wrangler, `#!${process.execPath}
const { appendFileSync, copyFileSync, writeFileSync } = require('node:fs'), root = ${JSON.stringify(root)}
const args = process.argv.slice(2), [, , step, key] = args, at = args.findIndex((arg) => arg === '--file' || arg === '--path')
const kept = root + '/kept/' + encodeURIComponent(key), file = args[at + 1]
if (at > 0) args.splice(at, 2)
appendFileSync(root + '/calls', args.join(' ') + '\\n')
if (step === 'list') console.log(process.env.LISTED ?? '[]')
if (step === 'put') copyFileSync(file, kept)
if (step === 'get') process.env.DAMAGED ? writeFileSync(file, 'other') : copyFileSync(kept, file)
`);
  chmodSync(wrangler, 0o755);
  return {
    room: join(root, 'rooms/test-room'),
    world: join(root, 'worlds/test-bay'),
    character: join(root, 'characters/test-friend'),
    calls: () => existsSync(join(root, 'calls')) ? readFileSync(join(root, 'calls'), 'utf8').trim().split('\n') : [],
    kept: (key: string) => readFileSync(join(root, 'kept', encodeURIComponent(key)), 'utf8'),
    step: (args: string[], env: Record<string, string> = { WORLD_DATA_ID: 'worlds' }) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'engine/scripts/publish-module.ts'), ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
      return `${status} ${stdout}${stderr}`;
    },
    remove: () => rmSync(root, { recursive: true }),
  };
}

test('a checked room is stored under the names of its content, listed for players and taken down again', async (t) => {
  const { room, step, calls, kept, remove } = workspace();
  t.after(remove);
  assert.match(step([room]), /^0 .* can be published\. Add --write/u);
  const before = readFileSync(join(room, 'room.json'));
  writeFileSync(join(room, 'room.json'), JSON.stringify({ ...JSON.parse(before.toString()), 'a\n::notice::b\r::c': 1 }));
  assert.match(step([room]), /^1 [\s\S]*\nroom\.json: a ::notice::b ::c is not part of the room format\n/u);
  writeFileSync(join(room, 'room.json'), before);
  assert.match(step([room, '--write'], {}), /^1 [\s\S]*Set WORLD_DATA_ID/u);
  assert.deepEqual(calls(), []);

  assert.match(step([room, '--write']), /^0 rooms:test-room is published\.\n$/u);
  const published = JSON.parse(kept('rooms:test-room')) as PublishedRoom;
  assert.match(published.model, /^\/r2\/modules\/rooms\/[0-9a-f]{64}\.glb$/u);
  assert.match(published.preview, /^\/r2\/modules\/rooms\/[0-9a-f]{64}\.jpg$/u);
  assert.deepEqual(published, { ...JSON.parse(readFileSync(join(room, 'room.json'), 'utf8')), model: published.model, preview: published.preview });
  const [model, preview] = [published.model, published.preview].map((path) => path.replace('/r2/', 'anify/'));
  assert.deepEqual(calls(), [
    'kv key list --prefix rooms:test-room --namespace-id worlds --remote',
    `r2 object put ${model} --content-type model/gltf-binary --remote`, `r2 object get ${model} --remote`,
    `r2 object put ${preview} --content-type image/jpeg --remote`, `r2 object get ${preview} --remote`,
    'kv key put rooms:test-room --metadata {"revision":1} --namespace-id worlds --remote',
  ]);

  const other = { ...published, id: 'attic' };
  const env = createEnv({ worldData: new MemoryKV({ 'rooms:test-room': JSON.stringify(published), 'rooms:attic': JSON.stringify(other), 'worlds:x:published': '{}' }) });
  assert.equal((await send(env, '/api/v1/rooms', { token: null })).status, 401);
  assert.deepEqual(await (await send(env, '/api/v1/rooms')).json(), { rooms: [other, published] });

  assert.match(step(['--remove', 'rooms/test-room']), /^0 rooms:test-room is removed\.\n$/u);
  assert.equal(calls().at(-1), 'kv key delete rooms:test-room --namespace-id worlds --remote');
});

test('a world is stored with its pictures and the next revision', async (t) => {
  const { world, step, calls, kept, remove } = workspace();
  t.after(remove);
  const file = join(world, 'world.json');
  mkdirSync(join(world, 'pictures'));
  writeFileSync(join(world, 'pictures/cover.jpg'), sampleRoom()['preview.jpg']);
  assert.match(step([world]), /^1 [\s\S]*pictures\/cover\.jpg: is not used in world\.json/u);
  const source = JSON.parse(readFileSync(file, 'utf8'));
  for (const { metadata } of Object.values<any>(source.locales)) metadata.world.coverImage = 'pictures/cover.jpg';
  writeFileSync(file, JSON.stringify(source));

  const LISTED = JSON.stringify([{ name: 'worlds:test-bay:published', metadata: { revision: 4 } }]);
  assert.match(step([world, '--write'], { WORLD_DATA_ID: 'worlds', LISTED }), /^0 worlds:test-bay:published is published\.\n$/u);
  const published = JSON.parse(kept('worlds:test-bay:published'));
  assert.match(published.locales.en.metadata.world.coverImage, /^\/r2\/modules\/worlds\/[0-9a-f]{64}\.jpg$/u);
  assert.equal(published.revision, 5);
  assert.equal(calls().at(-1), 'kv key put worlds:test-bay:published --metadata {"revision":5} --namespace-id worlds --remote');

  const env = createEnv({ worldData: new MemoryKV({ 'worlds:test-bay:published': JSON.stringify(published) }) });
  const worlds = await (await send(env, '/api/v1/worlds')).json() as { id: string }[];
  assert.deepEqual(worlds.map(({ id }) => id), ['test-bay']);
});

test('a character is stored with its persona, and the list for players leaves that out', async (t) => {
  const { character, step, calls, kept, remove } = workspace();
  t.after(remove);
  writeFileSync(join(character, 'model.glb'), pack(figureParts()));
  assert.match(step([character, '--write']), /^0 characters:test-friend is published\.\n$/u);
  const published = JSON.parse(kept('characters:test-friend')) as PublishedCharacter;
  assert.match(published.portrait!, /^\/r2\/modules\/characters\/[0-9a-f]{64}\.webp$/u);
  assert.deepEqual(published, { ...JSON.parse(readFileSync(join(character, 'character.json'), 'utf8')), portrait: published.portrait, model: published.model });
  assert.match(published.model!, /^\/r2\/modules\/characters\/[0-9a-f]{64}\.glb$/u);
  assert.ok(calls().some((call) => call.endsWith('.glb --content-type model/gltf-binary --remote')), calls().join('\n'));

  const { persona, ...listed } = published;
  assert.notEqual(persona, '');
  const tried = { ...published, id: 'draft-x-1', author: '', portrait: null, model: null };
  const env = createEnv({ worldData: new MemoryKV({ 'characters:test-friend': JSON.stringify(published), 'trials:characters:draft-x-1': JSON.stringify(tried), 'characters:broken': '{', 'characters:empty': 'null', 'characters:other': JSON.stringify(published), 'rooms:broken': '{', 'rooms:attic': '{}' }) });
  const lines: object[] = [];
  for (const method of ['error', 'warn'] as const) t.mock.method(console, method, (line: string) => { lines.push(JSON.parse(line)); });
  assert.equal((await send(env, '/api/v1/characters', { token: null })).status, 401);
  // One that nobody can read is left out and named.
  assert.deepEqual(await (await send(env, '/api/v1/characters')).json(), { characters: [listed] });
  assert.deepEqual(await (await send(env, '/api/v1/rooms')).json(), { rooms: [{}] });
  assert.deepEqual(lines, [...['broken', 'empty', 'other'].map((characterId) => ({ code: 'ANIFY_CHARACTER_INVALID', characterId })), { code: 'ANIFY_ROOM_INVALID', roomId: 'broken' }]);

  assert.match(step(['--remove', 'characters/test-friend']), /^0 characters:test-friend is removed\.\n$/u);
  assert.equal(calls().at(-1), 'kv key delete characters:test-friend --namespace-id worlds --remote');
});

test('nothing is published from a wrong room, a damaged upload or a wrong command', (t) => {
  const { room, step, calls, remove } = workspace();
  t.after(remove);
  assert.match(step([room, '--write'], { WORLD_DATA_ID: 'worlds', DAMAGED: '1' }), /^1 [\s\S]*holds other content[\s\S]*not published/u);
  const before = calls();
  assert.equal(before.some((call) => call.startsWith('kv key put')), false);
  assert.match(step([room, '--wirte']), /^1 [\s\S]*Usage/u);
  assert.match(step(['--remove']), /^1 [\s\S]*Usage/u);
  assert.match(step(['--remove', 'test-room']), /^1 [\s\S]*Usage/u);
  assert.match(step([join(room, '..')]), /^1 [\s\S]*must be a folder in rooms\/, worlds\/ or characters\//u);
  writeFileSync(join(room, 'preview.jpg'), Buffer.alloc(100_001));
  writeFileSync(join(room, 'room.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(room, 'room.json'), 'utf8')), id: 'attic', author: '' }));
  assert.match(step([room, '--write']), /^1 [\s\S]*author: must not be empty[\s\S]*id must be the name[\s\S]*not a JPEG[\s\S]*is 100001 bytes; the maximum is 100000/u);
  assert.deepEqual(calls(), before);
});
