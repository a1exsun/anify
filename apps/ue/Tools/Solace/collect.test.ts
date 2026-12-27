// node --test Tools/Solace/collect.test.ts
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {URL} from 'node:url';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../Build/Wasm/Template/wasm-gate.js', import.meta.url), 'utf8');

/** Runs the gate as a browser of this vendor. Returns the timers it set and what its Worker class was made from. */
function run(vendor: string) {
  const timers: number[] = [], made: {url: string; options?: {name?: string}}[] = [], blobs: string[] = [];
  class Worker { constructor(url: string, options?: {name?: string}) { made.push({url, options}); } }
  const window: Record<string, unknown> = {Worker};
  window.parent = window;
  runInNewContext(source, {window, Worker, navigator: {userAgent: 'test', vendor}, matchMedia: () => ({matches: false}),
    document: {querySelector: () => ({})}, setInterval: (_: () => void, ms: number) => { timers.push(ms); },
    Blob: class { constructor([text]: [string]) { blobs.push(text); } }, URL: {createObjectURL: () => 'blob:own'}});
  return {timers, made, blobs, Worker: window.Worker as typeof Worker};
}

test('in Safari the file worker drops large empty buffers only while it reads, and other workers stay as they are', () => {
  const page = run('Apple Computer, Inc.');
  assert.deepEqual(page.timers, [5000]);
  new page.Worker('blob:engine', {name: 'ue-io'});
  new page.Worker('blob:other', {name: 'em-pthread'});
  assert.deepEqual(page.made.map(({url}) => url), ['blob:own', 'blob:other']);
  let tick = () => {}, buffers = 0, imported = '', read = 0;
  const worker = {fetch: () => ++read, setInterval: (run: () => void) => { tick = run; }, importScripts: (url: string) => { imported = url; },
    ArrayBuffer: class { constructor() { buffers++; } }};
  runInNewContext(page.blobs[0]!, worker);
  assert.equal(imported, 'blob:engine');
  tick();
  assert.equal(buffers, 0);
  assert.equal(worker.fetch(), 1);
  for (let i = 0; i < 60; i++) tick();
  assert.equal(buffers, 50);
});

test('other browsers keep their own Worker', () => {
  const page = run('Google Inc.');
  assert.deepEqual(page.timers, []);
  new page.Worker('blob:engine', {name: 'ue-io'});
  assert.deepEqual([page.made[0]!.url, page.blobs], ['blob:engine', []]);
});
