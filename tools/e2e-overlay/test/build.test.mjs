import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';
import {buildConsumer, E2E, root} from './consumer.mjs';
import models from './consumer/e2e-models.js';

const LIST = join(root, 'test/consumer/e2e-models.js');

/** Builds the consumer page for real. Returns the package check's result and which test names and labels the output holds. */
async function checked(t, config, {edit, change = () => {}} = {}) {
  const {outDir, remove} = await buildConsumer(config, edit);
  t.after(remove);
  change(outDir);
  const {status, stdout} = spawnSync(process.execPath, [join(root, 'scripts/check-package.mjs'), outDir, LIST], {encoding: 'utf8'});
  const text = readdirSync(outDir, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile())
    .map(entry => readFileSync(join(entry.parentPath, entry.name), 'utf8')).join('\n');
  return [status, stdout.split(/[:\n]/)[0], Object.entries(models).flat().filter(word => text.includes(word))];
}
const CLEAN = [0, 'clean', []], FOUND = [1, 'E2E overlay found in'], WORDS = Object.entries(models).flat();

test('a page that uses the overlay ships none of it, nor its test models, in an ordinary build, in any mode', async t => {
  for (const mode of ['production', 'development', 'test', 'anify-e2e']) assert.deepEqual(await checked(t, {mode}), CLEAN, mode);
});

test('only the explicit condition builds the overlay and the test models in, and the package check refuses that build', async t => {
  assert.deepEqual(await checked(t, E2E), [...FOUND, WORDS]);
});

test('an ordinary build with one overlay file left behind is refused', async t => {
  for (const file of ['overlay.js', 'protocol.js']) {
    assert.deepEqual(await checked(t, {}, {change: outDir => copyFileSync(join(root, 'src', file), join(outDir, file))}), [...FOUND, []], file);
  }
});

test('an ordinary build of a page that writes the test models inline is refused', async t => {
  const edit = folder => {
    const file = join(folder, 'main.js'), code = readFileSync(file, 'utf8');
    const inline = code.replace("import models from '#e2e-models';", `const models = ${JSON.stringify(models)};`);
    assert.notEqual(inline, code);
    writeFileSync(file, inline);
  };
  assert.deepEqual(await checked(t, {}, {edit}), [...FOUND, WORDS]);
});
