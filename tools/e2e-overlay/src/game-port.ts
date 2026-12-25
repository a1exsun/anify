// Runs in the page that owns the UE canvas. It trusts neither the overlay nor its host page.
import {BUILDS, catalogWith, field, message, parseCommand, parseHello, parseReady} from './protocol.ts';
import type {Adapter, Build, ErrorCode, Models, ReadyParam, Source, Values} from './protocol.ts';

const MAX_COMMANDS_PER_SECOND = 20;

export interface GameOptions {
  origins: string[];
  build: Build;
  source: Source;
  adapter: Adapter;
  models?: Models;
  self?: Window;
}
export type GamePort = ReturnType<typeof connectGame>;

/**
 * adapter.describe() resolves to the supported parameters; adapter.apply(id, value) and adapter.reset(id | null)
 * resolve, after UE has applied the change, to the values read back from UE. models is this end's own list; see CONTRACT.md.
 */
export function connectGame({origins, build, source, adapter, models, self = window}: GameOptions) {
  if (!BUILDS.includes(build)) throw new Error('E2E overlay: development or test builds only');
  if (!origins.every(origin => URL.canParse(origin) && new URL(origin).origin === origin)) {
    throw new Error('E2E overlay: origins must be exact');
  }
  const catalog = catalogWith(models);
  const peer = self.parent; // the window itself when it is not framed
  let session = '', port: MessagePort | undefined, params = new Map<string, ReadyParam>(), busy = false, lastFrame = -1, recent: number[] = [];

  async function answer(asked: MessagePort, data: unknown) {
    // A change that outlives its session is still news to the next one, as an unprompted update.
    const reply = (seq: number, error: ErrorCode | null, values: Values = {}) =>
      port?.postMessage(message('state', port === asked ? {seq, error, values} : {seq: 0, error: null, values}));
    const seq = field(data, 'seq');
    if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return;
    const now = performance.now();
    recent = recent.filter(time => now - time < 1000);
    if (recent.length >= MAX_COMMANDS_PER_SECOND) return reply(seq, 'rate');
    recent.push(now);
    const command = parseCommand(data, params);
    if (!command) return reply(seq, 'invalid');
    if (busy) return reply(seq, 'busy');
    busy = true;
    try {
      reply(seq, null, await (command.kind === 'set' ? adapter.apply(command.id, command.value) : adapter.reset(command.id)));
    } catch (error) {
      console.error('E2E overlay:', error);
      reply(seq, 'failed');
    } finally {
      busy = false;
    }
  }

  async function onHello(event: MessageEvent<unknown>) {
    if (event.source !== peer || !origins.includes(event.origin)) return;
    const next = parseHello(event.data);
    if (!next || next === session) return;
    session = next;
    port?.close();
    port = undefined;
    try {
      const ready = message('ready', {session: next, source, build, params: await adapter.describe()});
      if (session !== next) return;
      const checked = parseReady(ready, catalog);
      if (!checked) throw new Error('adapter.describe() is off contract');
      params = checked.params;
      const {port1, port2} = new MessageChannel();
      port = port1;
      port1.onmessage = ({data}) => answer(port1, data);
      peer.postMessage(ready, event.origin, [port2]);
    } catch (error) {
      console.error('E2E overlay:', error);
      if (session === next) session = ''; // let the next hello try again
    }
  }
  self.addEventListener('message', onHello);

  return {
    /** frame is UE's own frame counter and frameMs its wall-clock frame times. A stalled counter sends nothing. */
    metrics(frame: number, frameMs: number[]) {
      if (frame <= lastFrame) return;
      lastFrame = frame;
      port?.postMessage(message('metrics', {frame, frameMs}));
    },
    /** UE changed values on its own, e.g. from its settings menu. */
    changed(values: Values) {
      port?.postMessage(message('state', {seq: 0, error: null, values}));
    },
    close() {
      self.removeEventListener('message', onHello);
      port?.close();
      port = undefined;
    },
  };
}
