// node --test Tools/Solace/frame_clock.test.ts
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {URL} from 'node:url';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../Build/Wasm/Template/wasm-gate.js', import.meta.url), 'utf8');

function page() {
  let tick: ((time: number) => void) | null = null, id = 0;
  const window: {parent?: unknown; startSolaceClock?: (clock: Int32Array) => () => void} = {};
  window.parent = window;
  runInNewContext(source, {
    window, navigator: {userAgent: 'test'}, matchMedia: () => ({matches: false}), document: {querySelector: () => ({})},
    requestAnimationFrame(fn: (time: number) => void) { tick = fn; return ++id; },
    cancelAnimationFrame(key: number) { assert.equal(key, id); tick = null; },
  });
  const clock = new Int32Array(new SharedArrayBuffer(8));
  const stop = window.startSolaceClock!(clock);
  return {
    frame(time: number, rate: number) {
      clock[1] = rate;
      const before = clock[0]!;
      tick!(time);
      if (clock[0] === before) return 0;
      assert.equal(clock[0]! >>> 0, Math.round(time * 1000) >>> 0);
      return 1;
    },
    close() { stop(); assert.equal(tick, null); },
  };
}

test('one signal per eligible display frame, including rounded timestamps', () => {
  for (const hz of [60, 120]) {
    for (const rate of [30, 60, 120]) {
      const p = page();
      const step = Math.max(1, hz / rate);
      for (let i = 0; i < 10 * hz; i++) {
        assert.equal(p.frame(1000 + Math.floor(i * 1000 / hz), rate), +(i % step === 0));
      }
      p.close();
    }
  }
});

test('rate changes and suspended tabs discard elapsed frame debt', () => {
  const p = page();
  assert.equal(p.frame(0.5, 0), 1);
  assert.equal(p.frame(1, 120), 1);
  assert.equal(p.frame(9, 60), 1);
  assert.equal(p.frame(17, 60), 0);
  assert.equal(p.frame(4000, 60), 1);
  assert.equal(p.frame(4008, 60), 0);
  assert.equal(p.frame(4017, 60), 1);
  p.close();
});

test('display time survives missed callbacks and the 32-bit microsecond wrap', () => {
  const p = page();
  const start = 2 ** 32 / 1000 - 5;
  assert.equal(p.frame(start, 120), 1);
  assert.equal(p.frame(start + 8.33, 120), 1);
  assert.equal(p.frame(start + 25, 120), 1);
  assert.equal(p.frame(start + 26, 120), 0);
  assert.equal(p.frame(start + 33.33, 120), 1);
  p.close();
});
