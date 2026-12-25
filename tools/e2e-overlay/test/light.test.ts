import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createScaledLight} from '../demo/light.ts';

const base = (position: number) => .8 + .3 * position;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

/** What any engine must satisfy for a multiplier while movement keeps changing the base light. */
function checkScale(light: ReturnType<typeof createScaledLight>) {
  const walk = (expected: number) => {
    for (const position of [0, .4, .4, 1, -1, .4, 0]) {
      light.move(position);
      near(light.output(), base(position) * expected);
      near(light.read(), expected);
    }
  };
  walk(1);
  for (const scale of [1.5, 1.5, .5, 0, 2, 1]) { // the last one is a reset
    light.setScale(scale);
    near(light.output(), base(0) * scale); // at once, without waiting for a step
    walk(scale);
  }
}

test('a multiplier neither accumulates nor gets lost while movement changes the base light', () => {
  checkScale(createScaledLight(base));
});

interface Engine {move(output: number, next: number, scale: number, position: number): number; echo?: boolean}

test('the check catches an engine that accumulates, one that writes once, and one that echoes the request', () => {
  const engine = ({move, echo}: Engine) => {
    let position = 0, scale = 1, output = base(0);
    return {
      move(next: number) { output = move(output, next, scale, position); position = next; },
      setScale(next: number) { scale = next; output = base(position) * scale; },
      output: () => output,
      read: () => echo ? scale : output / base(position),
    };
  };
  assert.throws(() => checkScale(engine({move: (output, _, scale) => output * scale})));
  assert.throws(() => checkScale(engine({move: (_, next) => base(next)})));
  assert.throws(() => checkScale(engine({move: (_, next) => base(next), echo: true})));
});
