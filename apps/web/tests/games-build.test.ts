import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';

import { buildGame } from '../games/build.ts';

test('a game that draws in 3D by itself is not built, and is told to use the table', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'anify-game-'));
  t.after(() => rmSync(folder, { recursive: true }));
  for (const name of ['src', 'static']) mkdirSync(join(folder, name));
  writeFileSync(join(folder, 'static/index.html'), '<script src="game.js"></script>');
  const build = (code: string) => {
    writeFileSync(join(folder, 'src/main.ts'), code);
    return buildGame(relative(join(import.meta.dirname, '../games'), folder));
  };
  const canvas = "document.createElement('canvas')";
  for (const code of [
    `${canvas}.getContext('webgl2')`,
    `for (const kind of ['webgl', 'experimental-webgl']) ${canvas}.getContext(kind)`,
    `${canvas}.getContext('webgpu')`,
    'void navigator.gpu.requestAdapter()',
    'const { gpu } = navigator; void gpu.requestAdapter()',
  ]) await assert.rejects(build(code), /uses WebGL or WebGPU.*table/, code);
  assert.ok((await build(`${canvas}.getContext('2d')!.fillText('No WebGL here', 0, 0)`)).has('game.js'));
});
