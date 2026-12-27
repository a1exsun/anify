// node --test Tools/Solace/uploads.test.ts
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {URL} from 'node:url';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../Build/Wasm/Template/wasm-gate.js', import.meta.url), 'utf8');

test('an upload buffer is destroyed after the commands that read it are submitted, and no other buffer is', () => {
  class GPUBuffer { destroyed = false; destroy() { this.destroyed = true; } }
  class GPUDevice { createBuffer(_: object) { return new GPUBuffer(); } }
  class GPUCommandEncoder { copyBufferToBuffer(..._: unknown[]) {} finish() { return {}; } }
  class GPUQueue { submit(list: Iterable<object>) { assert.ok(list); assert.equal(upload.destroyed, false); } }
  const window: Record<string, unknown> = {GPUDevice};
  window.parent = window;
  runInNewContext(source, {window, GPUDevice, GPUCommandEncoder, GPUQueue, GPUBufferUsage: {COPY_SRC: 4},
    navigator: {userAgent: 'test'}, matchMedia: () => ({matches: false}), document: {querySelector: () => ({})}});
  const device = new GPUDevice(), queue = new GPUQueue(), encoder = new GPUCommandEncoder(), other = new GPUCommandEncoder();
  const upload = device.createBuffer({mappedAtCreation: true, usage: 4}), kept = device.createBuffer({usage: 4});
  encoder.copyBufferToBuffer(upload, 0, kept, 0, 4);
  encoder.copyBufferToBuffer(kept, 0, upload, 0, 4);
  queue.submit([other.finish()]);
  assert.equal(upload.destroyed, false);
  queue.submit([encoder.finish()]);
  assert.deepEqual([upload.destroyed, kept.destroyed], [true, false]);
});
