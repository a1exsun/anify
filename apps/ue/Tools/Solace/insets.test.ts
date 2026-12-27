// node --test Tools/Solace/insets.test.ts
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {URL} from 'node:url';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../Build/Wasm/Template/wasm-gate.js', import.meta.url), 'utf8');

test('on an iPhone the height that the host sends is added to the top inset, before and after UE binds', () => {
  const element = () => ({style: {}, classList: {add() {}}, append() {}, addEventListener() {}});
  const canvas = {...element(), clientHeight: 844, height: 2532} as ReturnType<typeof element> &
    {clientHeight: number; height: number; setSolaceTop(top: number): void; bindSolaceInsets(view: Int32Array): void};
  const window: Record<string, unknown> = {addEventListener() {}};
  window.parent = window;
  class Observer { observe() {} }
  runInNewContext(source, {window, Atomics, navigator: {userAgent: 'iPhone', standalone: true}, visualViewport: element(),
    document: {...element(), documentElement: element(), body: element(), createElement: element, querySelector: () => ({}),
      getElementById: (id: string) => id === 'canvas' ? canvas : element()},
    getComputedStyle: () => ({paddingTop: '1px', paddingBottom: '34px'}),
    MutationObserver: Observer, ResizeObserver: Observer, requestAnimationFrame() {}});
  const view = new Int32Array(new SharedArrayBuffer(4));
  const insets = () => [view[0]! & 0xffff, view[0]! >> 16];
  canvas.setSolaceTop(59);
  canvas.bindSolaceInsets(view);
  assert.deepEqual(insets(), [180, 102]);
  canvas.setSolaceTop(0);
  assert.deepEqual(insets(), [3, 102]);
});
