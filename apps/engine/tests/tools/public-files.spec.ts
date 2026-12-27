import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const engine = join(import.meta.dirname, '../..');
const listed = JSON.parse(readFileSync(join(engine, 'public-files.json'), 'utf8')) as Record<string, { type: string }>;
const picture = 'gs/grand hall 印.png';
const song = 'music/a.mp3';
const content: Record<string, string> = { [picture]: 'picture', [song]: 'song' };

// The script runs in a copy of its folders, where a stand-in for Wrangler keeps the bucket in a folder. Nothing reaches R2.
const wranglerFor = (root: string) => `#!${process.execPath}
const { appendFileSync, cpSync, existsSync, mkdirSync } = require('node:fs'), { dirname, join } = require('node:path')
const [, , , , step, key, , file, ...rest] = process.argv, kept = join(${JSON.stringify(root)}, 'bucket', key)
if (existsSync(join(${JSON.stringify(root)}, 'signed-out'))) { console.error('Authentication error'); process.exit(1) }
if (step === 'get' && !existsSync(kept)) { console.error('The specified key does not exist.'); process.exit(1) }
if (step === 'put') { mkdirSync(dirname(kept), { recursive: true }); appendFileSync(join(${JSON.stringify(root)}, 'puts'), [key, ...rest].join(' ') + '\\n') }
cpSync(...(step === 'put' ? [file, kept] : [kept, file]))
`;

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'anify-public-files-test-'));
  for (const folder of ['engine/scripts', 'engine/node_modules/.bin', 'ue/host', 'files/gs', 'files/music']) mkdirSync(join(root, folder), { recursive: true });
  cpSync(join(engine, 'scripts/public-files.ts'), join(root, 'engine/scripts/public-files.ts'));
  for (const file of ['release.ts', 'notices.ts']) cpSync(join(engine, '../ue/host', file), join(root, 'ue/host', file));
  const wrangler = join(root, 'engine/node_modules/.bin/wrangler');
  writeFileSync(wrangler, wranglerFor(root));
  chmodSync(wrangler, 0o755);
  for (const path of [picture, song]) writeFileSync(join(root, 'files', path), content[path]!);
  writeFileSync(join(root, 'engine/public-files.json'), JSON.stringify(Object.fromEntries([picture, song].map((path) => [path, {
    size: content[path]!.length, sha256: createHash('sha256').update(content[path]!).digest('hex'), type: path === song ? 'audio/mpeg' : 'image/png',
  }]))));
  const step = (...args: string[]) => new Promise<string>((done) => {
    const child = spawn(process.execPath, [join(root, 'engine/scripts/public-files.ts'), ...args]);
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => { output += String(part); });
    child.on('close', (code) => done(`${code} ${output}`));
  });
  return { root, step };
}

test('the list names every file with a type that a browser shows', () => {
  for (const [path, { type }] of Object.entries(listed)) assert.match(`${path} ${type}`, /\.(png image\/png|webp image\/webp|mp3 audio\/mpeg|mp4 video\/mp4)$/u);
  // The files that the code names. The others come from the published world.
  for (const path of ['web/v1/music/explore-04.mp3', 'web/v1/prologue/9.webp', 'intro/immersive-3.png', 'intro/gen-1.mp4']) assert.ok(listed[path], path);
});

test('check finds a missing file, a page in place of a picture and other content', async (t) => {
  const { root, step } = workspace();
  const answers: Record<string, [number, string, string]> = {};
  const intact = () => Object.assign(answers, { [picture]: [200, 'image/png', content[picture]!], [song]: [200, 'audio/mpeg', content[song]!] });
  const server = createServer(({ url }, response) => {
    const [status, type, body] = answers[decodeURIComponent(url!.slice('/r2/'.length))]!;
    response.writeHead(status, { 'content-type': type }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); rmSync(root, { recursive: true }); });
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  intact();
  assert.match(await step('check', site), /^0 2 files on .* match\./u);
  answers[picture] = [200, 'text/html; charset=utf-8', '<!doctype html>'];
  answers[song] = [404, 'text/plain', 'Not found'];
  assert.match(await step('check', site), /^1 gs\/grand hall 印\.png: text\/html instead of image\/png\nmusic\/a\.mp3: status 404\n[\s\S]*2 of 2 files are wrong/u);
  intact();
  answers[song] = [200, 'audio/mpeg', 'sonG'];
  assert.match(await step('check', site), /^1 music\/a\.mp3: other content, 4 instead of 4 bytes\n[\s\S]*1 of 2 files are wrong/u);
});

test('upload writes only with --write, only what is missing or different, and nothing from an incomplete folder', async (t) => {
  const { root, step } = workspace();
  t.after(() => rmSync(root, { recursive: true }));
  const files = join(root, 'files');
  const puts = () => existsSync(join(root, 'puts')) ? readFileSync(join(root, 'puts'), 'utf8').trim().split('\n').sort() : [];

  assert.match(await step('upload', files), /^0 gs\/grand hall 印\.png: not in the bucket\nmusic\/a\.mp3: not in the bucket\n2 of 2 files to upload\. Add --write/u);
  assert.deepEqual(puts(), []);
  assert.match(await step('upload', files, '--write'), /2 files uploaded and read back\.\n$/u);
  assert.deepEqual(puts(), [`anify/${picture} --content-type image/png --remote`, `anify/${song} --content-type audio/mpeg --remote`]);
  assert.match(await step('upload', files, '--write'), /^0 0 of 2 files to upload\.\n$/u);

  writeFileSync(join(root, 'bucket/anify', song), 'noise');
  assert.match(await step('upload', files, '--write'), /^0 music\/a\.mp3: other content in the bucket\n1 files uploaded/u);
  assert.equal(puts().length, 3);

  writeFileSync(join(root, 'signed-out'), '');
  assert.match(await step('upload', files), /^1 [\s\S]*Authentication error/u);
  rmSync(join(root, 'signed-out'));
  rmSync(join(root, 'bucket'), { recursive: true });
  rmSync(join(files, song));
  assert.match(await step('upload', files, '--write'), /^1 music\/a\.mp3: not in .*\n[\s\S]*Nothing was uploaded/u);
  assert.match(await step('upload', files, '--wirte'), /^1 [\s\S]*Usage/u);
  assert.equal(puts().length, 3);
});
