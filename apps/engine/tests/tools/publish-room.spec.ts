import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { PublishedRoom } from '@anify/module-contract/room';
import { createEnv, MemoryKV, send } from '../helpers/engine-env.ts';

const engine = join(import.meta.dirname, '../..');

/** A copy of the script beside a stand-in for Wrangler, which writes down its calls and keeps every file. Nothing reaches Cloudflare. */
function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'anify-publish-room-test-'));
  for (const folder of ['engine/scripts', 'engine/node_modules/.bin', 'ue/host', 'kept']) mkdirSync(join(root, folder), { recursive: true });
  cpSync(join(engine, 'scripts/publish-room.ts'), join(root, 'engine/scripts/publish-room.ts'));
  symlinkSync(join(engine, 'node_modules/@anify'), join(root, 'engine/node_modules/@anify'));
  for (const file of ['release.ts', 'notices.ts']) cpSync(join(engine, '../ue/host', file), join(root, 'ue/host', file));
  cpSync(join(engine, '../../rooms/pink-room'), join(root, 'pink-room'), { recursive: true });
  const wrangler = join(root, 'engine/node_modules/.bin/wrangler');
  writeFileSync(wrangler, `#!${process.execPath}
const { appendFileSync, copyFileSync, writeFileSync } = require('node:fs'), root = ${JSON.stringify(root)}
const args = process.argv.slice(2), [, , step, key] = args, at = args.findIndex((arg) => arg === '--file' || arg === '--path')
const kept = root + '/kept/' + encodeURIComponent(key), file = args[at + 1]
if (at > 0) args.splice(at, 2)
appendFileSync(root + '/calls', args.join(' ') + '\\n')
if (step === 'put') copyFileSync(file, kept)
if (step === 'get') process.env.DAMAGED ? writeFileSync(file, 'other') : copyFileSync(kept, file)
`);
  chmodSync(wrangler, 0o755);
  return {
    room: join(root, 'pink-room'),
    calls: () => existsSync(join(root, 'calls')) ? readFileSync(join(root, 'calls'), 'utf8').trim().split('\n') : [],
    kept: (key: string) => readFileSync(join(root, 'kept', encodeURIComponent(key)), 'utf8'),
    step: (args: string[], env: Record<string, string> = { WORLD_DATA_ID: 'worlds' }) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'engine/scripts/publish-room.ts'), ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
      return `${status} ${stdout}${stderr}`;
    },
    remove: () => rmSync(root, { recursive: true }),
  };
}

test('a checked room is stored under the names of its content, listed for players and taken down again', async (t) => {
  const { room, step, calls, kept, remove } = workspace();
  t.after(remove);
  assert.match(step([room]), /^0 .* can be published\. Add --write/u);
  assert.match(step([room, '--write'], {}), /^1 [\s\S]*Set WORLD_DATA_ID/u);
  assert.deepEqual(calls(), []);

  assert.match(step([room, '--write']), /^0 rooms:pink-room is published\.\n$/u);
  const published = JSON.parse(kept('rooms:pink-room')) as PublishedRoom;
  assert.match(published.model, /^\/r2\/modules\/rooms\/[0-9a-f]{64}\.glb$/u);
  assert.match(published.preview, /^\/r2\/modules\/rooms\/[0-9a-f]{64}\.jpg$/u);
  assert.deepEqual(published, { ...JSON.parse(readFileSync(join(room, 'room.json'), 'utf8')), model: published.model, preview: published.preview });
  const [model, preview] = [published.model, published.preview].map((path) => path.replace('/r2/', 'anify/'));
  assert.deepEqual(calls(), [
    `r2 object put ${model} --content-type model/gltf-binary --remote`, `r2 object get ${model} --remote`,
    `r2 object put ${preview} --content-type image/jpeg --remote`, `r2 object get ${preview} --remote`,
    'kv key put rooms:pink-room --namespace-id worlds --remote',
  ]);

  const other = { ...published, id: 'attic' };
  const env = createEnv({ worldData: new MemoryKV({ 'rooms:pink-room': JSON.stringify(published), 'rooms:attic': JSON.stringify(other), 'worlds:x:published': '{}' }) });
  assert.equal((await send(env, '/api/v1/rooms', { token: null })).status, 401);
  assert.deepEqual(await (await send(env, '/api/v1/rooms')).json(), { rooms: [other, published] });

  assert.match(step(['--remove', 'pink-room']), /^0 rooms:pink-room is removed\.\n$/u);
  assert.equal(calls().at(-1), 'kv key delete rooms:pink-room --namespace-id worlds --remote');
});

test('nothing is published from a wrong room, a damaged upload or a wrong command', (t) => {
  const { room, step, calls, remove } = workspace();
  t.after(remove);
  assert.match(step([room, '--write'], { WORLD_DATA_ID: 'worlds', DAMAGED: '1' }), /^1 [\s\S]*holds other content[\s\S]*not published/u);
  const before = calls();
  assert.equal(before.some((call) => call.startsWith('kv')), false);
  assert.match(step([room, '--wirte']), /^1 [\s\S]*Usage/u);
  assert.match(step(['--remove']), /^1 [\s\S]*Usage/u);
  writeFileSync(join(room, 'preview.jpg'), Buffer.alloc(100_001));
  writeFileSync(join(room, 'room.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(room, 'room.json'), 'utf8')), id: 'attic', author: '' }));
  assert.match(step([room, '--write']), /^1 [\s\S]*author: must not be empty[\s\S]*id must be the name[\s\S]*not a JPEG[\s\S]*is 100001 bytes; the maximum is 100000/u);
  assert.deepEqual(calls(), before);
});
