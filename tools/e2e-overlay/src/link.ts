// The overlay's end: handshake, liveness, one command in flight, and confirmed values only.
import {field, isAllowed, matches, message, parseEvent, parseReady, PREFIX} from './protocol.ts';
import type {Build, Catalog, ErrorCode, ParamId, ReadyParam, Source, Value} from './protocol.ts';

const HELLO_MS = 1000, LOST_MS = 2000, ACK_MS = 3000, SEND_GAP_MS = 100, HISTORY = 120;

export type LinkParam = ReadyParam & {requested: Value; status: 'pending' | 'ok' | 'mismatch' | 'timeout' | ErrorCode | null};
export interface LinkState {
  phase: 'connecting' | 'live' | 'lost' | 'rejected';
  source: Source | null;
  build: Build | null;
  params: Map<string, LinkParam>;
  frameMs: number[];
}
export type Link = ReturnType<typeof openLink>;
type Request = {kind: 'set'; id: ParamId; value: Value} | {kind: 'reset'; id: ParamId | null};
interface LinkOptions {
  gameWindow: Window;
  gameOrigin: string;
  onChange(state: LinkState): void;
  catalog?: Catalog;
  self?: Window;
}

const newSession = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/** Frames per second over the last second of UE frame times. */
export function fpsOf(frameMs: number[]) {
  let sum = 0, count = 0;
  while (count < frameMs.length && sum < 1000) sum += frameMs[frameMs.length - ++count]!;
  return sum ? count * 1000 / sum : null;
}

/**
 * state.phase is connecting, live, lost or rejected. Each entry of state.params holds the value last read back
 * from UE, the requested value and a status: null, pending, ok, mismatch, timeout or an error code.
 */
export function openLink({gameWindow, gameOrigin, onChange, catalog, self = window}: LinkOptions) {
  const state: LinkState = {phase: 'connecting', source: null, build: null, params: new Map(), frameMs: []};
  const queue = new Map<string, Request>(); // parameter id, or '*' for a full reset, to its latest command
  let session = newSession(), port: MessagePort | undefined, inflight: Request & {seq: number; at: number} | undefined;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let lastHello = -Infinity, lastSeen = 0, lastSend = -Infinity, lastFrame = -1, seq = 0;

  const affected = (command: Request) => command.id === null ? [...state.params.values()] : [state.params.get(command.id)!];

  function drop(phase: LinkState['phase']) {
    port?.close();
    port = inflight = undefined;
    session = newSession();
    queue.clear();
    clearTimeout(sendTimer);
    sendTimer = undefined;
    state.phase = phase;
    state.frameMs = [];
    // UE may or may not have applied these. The next handshake reads the truth.
    for (const param of state.params.values()) if (param.status === 'pending') param.status = 'timeout';
    onChange(state);
  }

  function pump() {
    const next = queue.entries().next().value;
    if (state.phase !== 'live' || inflight || sendTimer || !next) return;
    const wait = lastSend + SEND_GAP_MS - performance.now();
    if (wait > 0) {
      sendTimer = setTimeout(() => { sendTimer = undefined; pump(); }, wait);
      return;
    }
    const [key, command] = next;
    queue.delete(key);
    lastSend = performance.now();
    inflight = {...command, seq: ++seq, at: lastSend};
    port!.postMessage(message(command.kind, command.kind === 'set' ? {seq, id: command.id, value: command.value} : {seq, id: command.id}));
  }

  function enqueue(key: string, command: Request) {
    queue.set(key, command);
    for (const param of affected(command)) {
      param.requested = command.kind === 'set' ? command.value : param.initial;
      param.status = 'pending';
    }
    onChange(state);
    pump();
  }

  function settle(command: Request, status?: ErrorCode | 'timeout') {
    inflight = undefined;
    for (const param of affected(command)) {
      const {id} = param;
      if (queue.has(id) || queue.has('*')) continue; // a newer request is waiting
      param.status = status ?? (matches(id, param.value, param.requested) ? 'ok' : 'mismatch');
    }
  }

  function onEvent({data}: MessageEvent<unknown>) {
    const event = parseEvent(data, state.params, catalog);
    if (!event) return;
    if (event.kind === 'metrics') {
      // Repeated frames, or more samples than frames, are not evidence that UE is running.
      if (event.frame <= lastFrame || (lastFrame >= 0 && event.frameMs.length > event.frame - lastFrame)) return;
      lastFrame = event.frame;
      lastSeen = performance.now();
      state.phase = 'live';
      state.frameMs = [...state.frameMs, ...event.frameMs].slice(-HISTORY);
    } else {
      for (const [id, value] of Object.entries(event.values)) {
        const param = state.params.get(id)!;
        param.value = value;
        if (param.status !== 'pending') param.status = param.status === 'timeout' && matches(param.id, value, param.requested) ? 'ok' : null;
      }
      if (inflight?.seq === event.seq) {
        const complete = affected(inflight).every(({id}) => Object.hasOwn(event.values, id));
        settle(inflight, event.error ?? (complete ? undefined : 'failed'));
      }
    }
    onChange(state);
    pump();
  }

  function onReady(event: MessageEvent<unknown>) {
    if (port || event.source !== gameWindow || event.origin !== gameOrigin ||
        field(event.data, 'type') !== PREFIX + 'ready' || field(event.data, 'session') !== session) return;
    const ready = parseReady(event.data, catalog);
    if (!ready || event.ports.length !== 1) {
      clearInterval(timer);
      return drop('rejected');
    }
    Object.assign(state, ready);
    for (const param of state.params.values()) Object.assign(param, {requested: param.value, status: null});
    lastFrame = -1;
    lastSeen = performance.now();
    port = event.ports[0]!;
    port.onmessage = onEvent;
    onChange(state);
  }

  function tick() {
    const now = performance.now();
    if (port && now - lastSeen > LOST_MS) drop(state.phase === 'connecting' ? 'connecting' : 'lost');
    if (!port && now - lastHello >= HELLO_MS) {
      lastHello = now;
      gameWindow.postMessage(message('hello', {session}), gameOrigin);
    }
    if (inflight && now - inflight.at > ACK_MS) {
      settle(inflight, 'timeout');
      onChange(state);
      pump();
    }
  }

  self.addEventListener('message', onReady);
  const timer = setInterval(tick, 250);
  tick();

  return {
    state,
    set(id: string, value: Value) {
      const param = state.params.get(id);
      if (state.phase === 'live' && param && isAllowed(param, value)) enqueue(id, {kind: 'set', id: param.id, value});
    },
    /** Without an id every parameter returns to the value UE had before the first override. */
    reset(id: string | null = null) {
      const param = id === null ? null : state.params.get(id);
      if (state.phase !== 'live' || param === undefined) return;
      if (id === null) queue.clear();
      enqueue(id ?? '*', {kind: 'reset', id: param && param.id});
    },
    close() {
      clearInterval(timer);
      clearTimeout(sendTimer);
      self.removeEventListener('message', onReady);
      port?.close();
      port = undefined;
    },
  };
}
