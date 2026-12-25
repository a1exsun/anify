// The overlay's end: handshake, liveness, one command in flight, and confirmed values only.
import {isAllowed, matches, message, parseEvent, parseReady, PREFIX} from './protocol.js';

const HELLO_MS = 1000, LOST_MS = 2000, ACK_MS = 3000, SEND_GAP_MS = 100, HISTORY = 120;

const newSession = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/** Frames per second over the last second of UE frame times. */
export function fpsOf(frameMs) {
  let sum = 0, count = 0;
  while (count < frameMs.length && sum < 1000) sum += frameMs[frameMs.length - ++count];
  return sum ? count * 1000 / sum : null;
}

/**
 * state.phase is connecting, live, lost or rejected. Each entry of state.params holds the value last read back
 * from UE, the requested value and a status: null, pending, ok, mismatch, timeout or an error code.
 */
export function openLink({gameWindow, gameOrigin, onChange, catalog, self = window}) {
  const state = {phase: 'connecting', source: null, build: null, params: new Map(), frameMs: []};
  const queue = new Map(); // parameter id, or '*' for a full reset, to its latest command
  let session = newSession(), port, inflight, sendTimer;
  let lastHello = -Infinity, lastSeen = 0, lastSend = -Infinity, lastFrame = -1, seq = 0;

  const affected = command => command.id === null ? [...state.params.keys()] : [command.id];

  function drop(phase) {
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
    if (state.phase !== 'live' || inflight || sendTimer || !queue.size) return;
    const wait = lastSend + SEND_GAP_MS - performance.now();
    if (wait > 0) {
      sendTimer = setTimeout(() => { sendTimer = undefined; pump(); }, wait);
      return;
    }
    const [key, command] = queue.entries().next().value;
    queue.delete(key);
    lastSend = performance.now();
    inflight = {...command, seq: ++seq, at: lastSend};
    const {kind, id, value} = command;
    port.postMessage(message(kind, kind === 'set' ? {seq, id, value} : {seq, id}));
  }

  function enqueue(key, command) {
    queue.set(key, command);
    for (const id of affected(command)) {
      const param = state.params.get(id);
      param.requested = command.kind === 'set' ? command.value : param.initial;
      param.status = 'pending';
    }
    onChange(state);
    pump();
  }

  function settle(command, status) {
    inflight = undefined;
    for (const id of affected(command)) {
      const param = state.params.get(id);
      if (queue.has(id) || queue.has('*')) continue; // a newer request is waiting
      param.status = status ?? (matches(id, param.value, param.requested) ? 'ok' : 'mismatch');
    }
  }

  function onEvent({data}) {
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
        const param = state.params.get(id);
        param.value = value;
        if (param.status !== 'pending') param.status = param.status === 'timeout' && matches(id, value, param.requested) ? 'ok' : null;
      }
      if (inflight?.seq === event.seq) {
        const complete = affected(inflight).every(id => Object.hasOwn(event.values, id));
        settle(inflight, event.error ?? (complete ? undefined : 'failed'));
      }
    }
    onChange(state);
    pump();
  }

  function onReady(event) {
    if (port || event.source !== gameWindow || event.origin !== gameOrigin ||
        event.data?.type !== PREFIX + 'ready' || event.data.session !== session) return;
    const ready = parseReady(event.data, catalog);
    if (!ready || event.ports.length !== 1) {
      clearInterval(timer);
      return drop('rejected');
    }
    Object.assign(state, ready);
    for (const param of state.params.values()) Object.assign(param, {requested: param.value, status: null});
    lastFrame = -1;
    lastSeen = performance.now();
    [port] = event.ports;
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
    set(id, value) {
      const param = state.params.get(id);
      if (state.phase === 'live' && param && isAllowed(param, value)) enqueue(id, {kind: 'set', id, value});
    },
    /** Without an id every parameter returns to the value UE had before the first override. */
    reset(id = null) {
      if (state.phase !== 'live' || (id !== null && !state.params.has(id))) return;
      if (id === null) queue.clear();
      enqueue(id ?? '*', {kind: 'reset', id});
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
