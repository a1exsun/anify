// A page that wires in both ends, as a real host would. consumer.ts builds it with and without the condition.
import {mountOverlay} from '@anify-open/e2e-overlay';
import type {Value} from '@anify-open/e2e-overlay';
import {connectGame} from '@anify-open/e2e-overlay/game';
import models from '#e2e-models';

const {origin} = location, id = 'model.character';
let value: Value = 'default', frame = 0;
const overlay = mountOverlay({gameWindow: window, gameOrigin: origin, focusTarget: document.body, models});
const game = connectGame({origins: [origin], build: 'test', source: 'simulated', models, adapter: {
  describe: async () => [{id, value, initial: 'default', options: ['default', ...Object.keys(models)]}],
  apply: async (_, next) => { value = next; return {[id]: value}; },
  reset: async () => { value = 'default'; return {[id]: value}; },
}});
if (game) setInterval(() => game.metrics(++frame, [20]), 100);
document.title = overlay && game ? 'enabled' : 'disabled';
