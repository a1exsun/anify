import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import type {TestContext} from 'node:test';
import {fileURLToPath} from 'node:url';
import {brotliCompressSync, gzipSync} from 'node:zlib';
import {catalogWith, message, parseCommand, parseEvent, parseHello, parseReady} from '../src/protocol.ts';
import type {Models} from '../src/protocol.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const session = 'a'.repeat(32);
const exposure = {id: 'light.exposure', value: 0, initial: 0, min: -1, max: 1};
const cap = {id: 'run.maxFps', value: 90, initial: 60, options: [30, 60]};
const ready = (over = {}) => message('ready', {session, source: 'ue', build: 'test', params: [exposure, cap], ...over});
const {params} = parseReady(ready())!;

test('ready accepts only known parameters within catalog limits, from non-shipping builds', () => {
  assert.equal(params.size, 2);
  const bad = [
    {build: 'shipping'}, {source: 'browser'}, {params: [exposure, exposure]}, {params: [{...exposure, max: 9}]},
    {params: [{...exposure, extra: 1}]}, {params: [{...exposure, id: 'console'}]}, {params: [{...exposure, id: 'constructor'}]},
    {params: [{...cap, options: [240]}]}, {params: [{...cap, options: []}]}, {params: [{...exposure, value: NaN}]}, {params: null},
  ];
  for (const over of bad) assert.equal(parseReady(ready(over)), null, JSON.stringify(over));
  assert.equal(parseReady({...ready(), v: 2}), null);
});

test('commands outside the declared range, type or whitelist are refused', () => {
  const set = (id: unknown, value: unknown) => parseCommand(message('set', {seq: 1, id, value}), params);
  assert.deepEqual(set('light.exposure', 1), {kind: 'set', seq: 1, id: 'light.exposure', value: 1});
  assert.deepEqual(set('run.maxFps', 30), {kind: 'set', seq: 1, id: 'run.maxFps', value: 30});
  for (const [id, value] of [['light.exposure', 1.01], ['light.exposure', '1'], ['light.exposure', NaN], ['light.exposure', Infinity],
    ['run.maxFps', 120], ['light.bloom', 1], ['r.ScreenPercentage', 100], ['__proto__', 1]]) assert.equal(set(id, value), null, `${id}${value}`);
  assert.equal(parseCommand(message('exec', {seq: 1, id: 'quit', value: ''}), params), null);
  assert.equal(parseCommand({...message('set', {seq: 1, id: 'light.exposure', value: 1}), command: 'quit'}, params), null);
  assert.equal(parseCommand(message('reset', {seq: 1, id: 'light.bloom'}), params), null);
  assert.equal(parseCommand(message('reset', {seq: 1, id: null}), params)?.kind, 'reset');
});

test('events and hello are checked in full', () => {
  const metrics = (frame: unknown, frameMs: unknown) => parseEvent(message('metrics', {frame, frameMs}), params);
  assert.ok(metrics(5, [16.7]));
  for (const [frame, ms] of [[-1, [16]], [1.5, [16]], [5, []], [5, [0]], [5, [Infinity]], [5, Array(241).fill(1)], [5, 16]]) assert.equal(metrics(frame, ms), null);
  const state = (values: object) => parseEvent(message('state', {seq: 1, error: null, values}), params);
  assert.ok(state({'run.maxFps': 90}));
  assert.equal(state({'light.bloom': 1}), null);
  assert.equal(state({'light.exposure': 'x'}), null);
  assert.equal(parseHello(message('hello', {session})), session);
  assert.equal(parseHello(message('hello', {session: 'short'})), null);
  assert.equal(parseHello(message('hello', {session: [session]})), null);
});

test('a second model needs the list of this end; the message cannot bring its own', () => {
  const model = (over = {}) => ready({params: [{id: 'model.character', value: 'default', initial: 'default', options: ['default', 'model-b'], ...over}]});
  const catalog = catalogWith({'model-b': 'B'});
  assert.equal(parseReady(model()), null); // the built-in list is default alone
  assert.ok(parseReady(model({options: ['default']})));
  const {params} = parseReady(model(), catalog)!;
  const set = (value: unknown) => parseCommand(message('set', {seq: 1, id: 'model.character', value}), params);
  assert.deepEqual(set('model-b'), {kind: 'set', seq: 1, id: 'model.character', value: 'model-b'});
  for (const value of ['model-c', '/Game/Model.Model', '../model-b', 'MODEL-B', '', '__proto__', 1, null, ['model-b']]) assert.equal(set(value), null, String(value));
  for (const over of [{options: ['default', 'model-c']}, {value: 'model-c'}, {initial: '/Game/Model'}, {labels: {'model-c': 'C'}}]) {
    assert.equal(parseReady(model(over), catalog), null, JSON.stringify(over));
  }
  const reads = (value: unknown) => parseEvent(message('state', {seq: 0, error: null, values: {'model.character': value}}), params, catalog);
  assert.ok(reads('model-b'));
  assert.equal(reads('model-c'), null);
  // Declared by neither list nor build: a build with fewer models still refuses the ones it did not declare.
  assert.equal(parseCommand(message('set', {seq: 1, id: 'model.character', value: 'model-b'}), parseReady(model({options: ['default']}), catalog)!.params), null);
});

const characters = (models?: Models) => {
  const entry = catalogWith(models)['model.character'];
  assert.ok(entry.kind === 'choice');
  return entry.options;
};

test('a model list holds plain names only, and is fixed once taken', () => {
  for (const bad of [{'/Game/Model': 'B'}, {'a.b': 'B'}, {'../b': 'B'}, {B: 'B'}, {'': 'B'}, {['b'.repeat(33)]: 'B'}, {default: 'B'}, {b: ''}, {b: 1}]) {
    assert.throws(() => catalogWith(bad as object as Models), /bad model list/, JSON.stringify(bad));
  }
  const models: Record<string, string> = {b: 'B'}, options = characters(models);
  models.c = 'C';
  assert.deepEqual(options, [['default', '默认角色'], ['b', 'B']]);
  assert.equal(characters().length, 1);
});

test('ordinary builds resolve to a stub that cannot be enabled', () => {
  const resolve = (flags: string[], entry: string) => execFileSync(process.execPath,
    [...flags, '-e', `import(${JSON.stringify(entry)}).then(m => console.log(JSON.stringify([m.mountOverlay?.({}) ?? null, m.connectGame?.({}) ?? null])))`],
    {cwd: root, encoding: 'utf8'}).trim();
  assert.equal(resolve([], '@anify-open/e2e-overlay'), '[null,null]');
  assert.equal(resolve([], '@anify-open/e2e-overlay/game'), '[null,null]');
  const deep = spawnSync(process.execPath, ['-e', 'import("@anify-open/e2e-overlay/src/overlay.ts")'], {cwd: root, encoding: 'utf8'});
  assert.match(deep.stderr, /ERR_PACKAGE_PATH_NOT_EXPORTED/);
});

/** Writes the files into one folder, checks it, and returns the exit code. The list of models is written beside it. */
function check(t: TestContext, files: Record<string, string | Buffer>, models: unknown = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'e2e-overlay-')), directory = join(folder, 'package'), list = join(folder, 'models.mjs');
  t.after(() => rmSync(folder, {recursive: true}));
  mkdirSync(directory);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(directory, name), content);
  writeFileSync(list, 'export default ' + JSON.stringify(models));
  return spawnSync(process.execPath, [join(root, 'scripts/check-package.ts'), directory, list]).status;
}

test('the package check finds plain, UTF-16 and compressed traces, and passes the stub', t => {
  assert.equal(check(t, {'a.js': 'export const mountOverlay = () => null;'}), 0);
  assert.equal(check(t, {'a.js': 'x="anify.e2e."'}), 1);
  assert.equal(check(t, {'a.wasm': Buffer.from('anifyE2E', 'utf16le')}), 1);
  assert.equal(check(t, {'a.js.gz': gzipSync('anify.e2e.')}), 1);
  assert.equal(check(t, {}), 1);
});

test('the package check finds a single listed name or label, and leaves other models alone', t => {
  const models = {'crate-7': '试验 "箱" 七', 'fox-2': 'Fox under test'}, utf16 = (text: string) => Buffer.from('ab\0' + text + '\0cd', 'utf16le');
  const left: Record<string, string | Buffer>[] = [
    {'a.js': 'x={"crate-7":1}'}, {'a.js': 'x="Fox under test"'}, {'a.js': `x='试验 "箱" 七'`}, {'a.js': 'x="试验 \\"箱\\" 七"'},
    {'a.js': 'x="\\u8BD5\\u9A8C \\"\\u7BB1\\" \\u4E03"'}, {'a.js': `x='\\u8bd5\\u9a8c "\\u7bb1" \\u4e03'`}, {'a.wasm': utf16('fox-2')}, {'a.wasm': utf16('Fox under test')},
    {'a.wasm': 'one\0crate-7\0two'}, {'a.js.br': brotliCompressSync('"fox-2"')}, {'crate-7.glb': 'mesh'},
  ];
  for (const files of left) assert.equal(check(t, files, models), 1, JSON.stringify(files));
  const ordinary = `x={"default":"默认角色","crate-71":1,"big-crate-7":2,"crate-7-b":3,"fox-3":"Fox","hero":"试验"}`;
  assert.equal(check(t, {'a.js': ordinary, 'b.wasm': utf16('big-crate-7')}, models), 0);
  assert.equal(check(t, {'a.js': 'x="crate-7"'}), 0); // an empty list says that there are no test names
  for (const list of [null, ['fox'], 'fox', {'/Game/Fox': 'Fox'}, {default: 'Fox'}]) assert.equal(check(t, {'a.js': ''}, list), 1, JSON.stringify(list));
});
