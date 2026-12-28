// Embedded play. wasm-gate.js loads this only inside a frame. The contract, version 1, is
// src/explore-ue/bridge.ts in apps/web: this page hands its parent one port, and everything else uses it.
const POINT_ID = {adventure: /^adventure:worlds$/, game: /^game:[0-9a-f]{32}$/, room: /^room:(draft:)?[a-z0-9][a-z0-9-]{1,39}$/};
const ANCHOR_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/;
const MAX_POINTS = 512;
const MAX_TITLE = 80;
const MAX_MODEL = 3 * 1024 * 1024;
const KEYS = {start: ['anchorId', 'points'], points: ['points'], open: ['pointId'], room: ['pointId', 'spawn', 'noCollision', 'model'],
  stage: ['pointId', 'model', 'seats'], show: ['ms', 'objects', 'seats'], leave: [], insets: ['top'], language: ['language'], sound: ['on'], pause: [], resume: []};
const MAX_OBJECTS = 300;
const MAX_HAND = 14;
const MAX_SEATS = 3;
const MAX_INSET = 200;

function hasKeys(value, keys) {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function hasOnly(value, required, optional) {
  return hasKeys(value, [...required, ...optional.filter(key => value !== null && typeof value === 'object' && Object.hasOwn(value, key))]);
}

// UE reads one line per point, so titles must not carry control characters.
function clean(text, max) {
  return Array.from(text.replace(/[\s\p{Cc}]+/gu, ' ').trim()).slice(0, max).join('');
}

const isName = value => typeof value === 'string' && /^\P{Cc}{1,64}$/u.test(value);
const isTriple = (value, limit) => Array.isArray(value) && value.length === 3 && value.every(n => typeof n === 'number' && Math.abs(n) <= limit);
const encode = (kind, body) => new TextEncoder().encode(kind + '\n' + JSON.stringify(body));
// A model that is missing or too large still reaches UE, which then reports the failure.
const modelBytes = model => new Uint8Array(model && model.byteLength <= MAX_MODEL ? model : 0);

// UE checks the numbers and the model again.
function parseRoom({pointId, spawn, noCollision, model}) {
  if (typeof pointId !== 'string' || !POINT_ID.room.test(pointId) || (model !== null && !(model instanceof ArrayBuffer))) return null;
  return {kind: 'room', plan: encode('room', {pointId, spawn, noCollision}), model: modelBytes(model)};
}

function parseStage({pointId, model, seats}) {
  if (typeof pointId !== 'string' || !POINT_ID.game.test(pointId) || !(model instanceof ArrayBuffer) ||
      !Array.isArray(seats) || seats.length > MAX_SEATS || !seats.every(seat => hasKeys(seat, ['name']) && typeof seat.name === 'string')) return null;
  return {kind: 'stage', pointId, plan: encode('stage', {seats: seats.map(seat => ({name: clean(seat.name, 24)}))}), model: modelBytes(model)};
}

// UE knows the names of the pieces, so it refuses a show with an unknown one. It compares ids without regard to case.
function parseShow({ms, objects, seats}) {
  if (typeof ms !== 'number' || !(ms >= 0 && ms <= 10000) || !Array.isArray(objects) || objects.length > MAX_OBJECTS ||
      !Array.isArray(seats) || seats.length > MAX_SEATS) return null;
  const ids = new Set(), held = new Set(), touchable = new Set();
  for (const object of objects) {
    const {touch = true, raised = true, turn = [0, 0, 0], scale = 1} = Object(object);
    const inHand = Object.hasOwn(Object(object), 'hand');
    if (!hasOnly(object, ['id', 'piece', inHand ? 'hand' : 'at'], inHand ? ['raised', 'touch'] : ['turn', 'scale', 'touch']) ||
        !isName(object.id) || ids.has(object.id.toLowerCase()) || !isName(object.piece) ||
        touch !== true || raised !== true) return null;
    if (inHand ? !Number.isInteger(object.hand) || object.hand < 0 || object.hand >= MAX_HAND || held.has(object.hand)
      : !isTriple(object.at, 10) || !isTriple(turn, 3600) || typeof scale !== 'number' || !(scale >= 0.25 && scale <= 4)) return null;
    ids.add(object.id.toLowerCase());
    if (inHand) held.add(object.hand);
    if (object.touch) touchable.add(object.id);
  }
  const words = [];
  for (const seat of seats) {
    if (!hasOnly(seat, [], ['note', 'say']) || !Object.values(seat).every(text => typeof text === 'string')) return null;
    words.push({note: clean(seat.note ?? '', 40), say: clean(seat.say ?? '', 60)});
  }
  return {kind: 'show', touchable, plan: encode('show', {ms, objects, seats: words}), model: modelBytes(null)};
}

/** Returns {kind, points?, anchorId?, pointId?, touchable?, plan?, model?, top?, language?, on?}, or null when any part of the message is off contract. */
export function parseHostMessage(data) {
  const kind = typeof data?.type === 'string' && data.type.startsWith('anify.scene.') ? data.type.slice(12) : '';
  if (!Object.hasOwn(KEYS, kind) || data.v !== 1 || !hasKeys(data, ['type', 'v', ...KEYS[kind]])) return null;
  if (kind === 'leave') return {kind, plan: encode(kind, {}), model: modelBytes(null)};
  if (!KEYS[kind].length) return {kind};
  if (kind === 'open') return typeof data.pointId === 'string' && POINT_ID.room.test(data.pointId)
    ? {kind, plan: encode(kind, {pointId: data.pointId}), model: modelBytes(null)} : null;
  if (kind === 'room') return parseRoom(data);
  if (kind === 'stage') return parseStage(data);
  if (kind === 'show') return parseShow(data);
  if (kind === 'insets') return typeof data.top === 'number' && data.top >= 0 && data.top <= MAX_INSET ? {kind, top: data.top} : null;
  if (kind === 'language') return data.language === 'zh' || data.language === 'en' ? {kind, language: data.language} : null;
  if (kind === 'sound') return typeof data.on === 'boolean' ? {kind, on: data.on} : null;
  if (!Array.isArray(data.points) || data.points.length > MAX_POINTS) return null;
  const seen = new Set();
  const points = [];
  for (const point of data.points) {
    if (!hasKeys(point, ['pointId', 'kind', 'title']) || !Object.hasOwn(POINT_ID, point.kind) ||
        typeof point.pointId !== 'string' || !POINT_ID[point.kind].test(point.pointId) ||
        seen.has(point.pointId) || typeof point.title !== 'string') return null;
    const title = clean(point.title, MAX_TITLE);
    if (!title) return null;
    seen.add(point.pointId);
    points.push({pointId: point.pointId, title});
  }
  if (kind === 'points') return {kind, points};
  if (data.anchorId !== null && typeof data.anchorId !== 'string') return null;
  return {kind, points, anchorId: ANCHOR_ID.test(data.anchorId ?? '') ? data.anchorId : ''};
}

// The first line is the requested anchor, then one "id<TAB>title" line per point.
export function encodeScene(points, anchorId) {
  return new TextEncoder().encode([anchorId, ...points.map(p => p.pointId + '\t' + p.title)].join('\n') + '\n');
}

function openScene(canvas, origin) {
  const {port1: port, port2} = new MessageChannel();
  let started = false, paused = false, english = false, playable = false, ended = false, frame = false;
  let allowed = new Set(), touchable = new Set(), parcels = [], mailbox, pending, failure, lastUse = -Infinity, lastButton = -Infinity;
  let sound = false, muted, muteTimer;

  // The engine page focuses the canvas as soon as it can play, without any gesture, and Chrome reports that as a policy
  // violation. Take the keyboard only when the player acts in the scene or the host has focused this frame.
  const focus = canvas.focus.bind(canvas);
  canvas.focus = () => { if (document.hasFocus() || navigator.userActivation?.isActive) focus(); };
  window.addEventListener('focus', () => canvas.focus());

  const send = (type, body) => {
    if (!ended) port.postMessage({type: 'anify.scene.' + type, v: 1, ...body});
  };
  // Report actual milestones, never the loader's time-eased progress bar.
  let tier = 'unknown';
  const report = () => {
    const cover = document.body.dataset.cover || 'loading';
    send('progress', {cover, tier, frame, bound: !!mailbox});
  };
  window.addEventListener('ue-webgpu-tier', ({detail}) => {
    if (['desktop', 'deferred', 'forward', 'mobile'].includes(detail?.tier)) tier = detail.tier;
  });
  const heartbeat = setInterval(report, 1000);
  window.addEventListener('pagehide', () => { clearInterval(heartbeat); clearInterval(muteTimer); }, {once: true});
  const fail = code => {
    clearInterval(heartbeat);
    send('failed', {code});
    ended = true;
    port.onmessage = null;
  };

  function deliver() {
    if (!mailbox || !pending) return;
    if (Atomics.load(mailbox.state, 1)) {
      setTimeout(deliver, 50); // UE has not read the previous list yet
      return;
    }
    const bytes = encodeScene(pending.points, pending.anchorId);
    pending = undefined;
    mailbox.text.set(bytes);
    Atomics.store(mailbox.state, 1, bytes.length);
  }

  // UE makes space for the first parcel in its next frame and calls take. A room waits for the end of a pause, a table does not:
  // the host keeps the scene covered until the table stands. The door has to know the list before it can open a room of it.
  function offer() {
    const [next] = parcels;
    const early = next?.kind === 'open' && (pending || Atomics.load(mailbox.state, 1));
    if (early) setTimeout(offer, 50);
    const ready = next && !early && !(paused && (next.kind === 'room' || next.kind === 'open'));
    Atomics.store(mailbox.state, 3, ready ? next.model.length : 0);
    Atomics.store(mailbox.state, 2, ready ? next.plan.length : 0);
  }
  // What a later message replaces while it still waits.
  const REPLACES = {open: ['open'], room: ['room'], show: ['show'], stage: ['stage', 'show', 'leave'], leave: ['stage', 'show', 'leave']};

  // The page and the audio device both resume a suspended context on a click, a key or a tab switch.
  // Block resume() itself while the host holds the scene or the player has the sound off, also for a context created meanwhile.
  function mute() {
    const context = window.Module?.ueAudioContext;
    if (!context || context === muted) return;
    muted = context;
    context.resume = async () => {};
    context.suspend().catch(() => {});
  }
  function unmute() {
    const context = muted;
    muted = undefined;
    if (!context) return;
    delete context.resume;
    if (!document.hidden && context.state !== 'closed') context.resume().catch(() => {});
  }

  function syncSound() {
    clearInterval(muteTimer);
    if (sound && !paused) return unmute();
    mute();
    muteTimer = setInterval(mute, 250);
  }
  syncSound();

  function setPaused(value) {
    if (paused === value) return;
    paused = value;
    if (mailbox) {
      Atomics.store(mailbox.state, 0, +paused);
      offer();
    }
    syncSound();
    if (paused) {
      canvas.cancelSolaceTouches?.();
      if (document.pointerLockElement) {
        window.Module.ueWebExitingLock = true; // our exit, not the player's Escape
        document.exitPointerLock();
      }
    } else {
      lastUse = -Infinity;
      canvas.focus();
    }
  }

  port.onmessage = ({data}) => {
    const message = parseHostMessage(data);
    // A refused message changes nothing, so say it where the author of a host looks.
    if (!message) console.log('PAGE SCENE refused a message: ' + String(data?.type).slice(0, 40));
    if (!message || started === (message.kind === 'start')) return;
    started = true;
    if (message.points) {
      allowed = new Set(message.points.map(p => p.pointId));
      pending = {points: message.points, anchorId: message.anchorId ?? pending?.anchorId ?? ''};
      deliver();
    } else if (message.plan) {
      if (message.kind === 'stage' && (!mailbox || !allowed.has(message.pointId))) return send('staged', {ok: false});
      if (!mailbox) return; // nobody has used a door yet
      if (message.kind !== 'room' && message.kind !== 'open') touchable = message.touchable ?? new Set();
      parcels = [...parcels.filter(({kind}) => !REPLACES[message.kind].includes(kind)), message];
      offer();
    } else if (message.kind === 'insets') {
      canvas.setSolaceTop?.(message.top); // only the gate of an iPhone has it
    } else if (message.kind === 'language') {
      english = message.language === 'en';
      if (mailbox) Atomics.store(mailbox.state, 4, +english);
    } else if (message.kind === 'sound') {
      sound = message.on;
      syncSound();
    } else {
      setPaused(message.kind === 'pause');
    }
  };

  function checkCover() {
    const cover = document.body.dataset.cover;
    if (cover === 'failed') fail(failure ?? (playable ? 'crashed' : 'load'));
    else if (cover === 'ended') fail('crashed');
    else if (cover === 'lifted' && frame && mailbox && !playable) {
      clearInterval(heartbeat);
      report();
      playable = true;
      send('playable');
    }
  }
  new MutationObserver(checkCover).observe(document.body, {attributes: true, attributeFilter: ['data-cover']});
  window.addEventListener('ue-first-canvas-frame', () => { frame = true; checkCover(); });
  window.addEventListener('ue-error', ({detail}) => {
    if (detail?.stop) failure = 'unsupported';
    else if (detail?.kind === 'device-lost') failure = 'gpu-lost';
  });

  // A frame must not reload itself: the host owns a retry.
  const ownFailures = () => {
    window.restartPage = (marker, fallback) => {
      // Keep the page's own note for its next start, so the host's retry runs the forward renderer.
      try {
        if (fallback) sessionStorage.setItem(gpuFallbackKey, JSON.stringify(fallback));
      } catch { /* storage is off: the retry starts as before */ }
      fail(marker.startsWith('device-lost') ? 'gpu-lost' : 'load');
      return false;
    };
    const lost = window.ueOnWebGPUDeviceLost;
    window.ueOnWebGPUDeviceLost = (...args) => {
      fail('gpu-lost');
      return lost?.(...args);
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ownFailures);
  else ownFailures();

  window.parent.postMessage({type: 'anify.scene.ready', v: 1}, origin, [port2]);

  // Called by SceneBridge.cpp.
  return {
    bind(buffer, state, text, size) {
      mailbox = {state: new Int32Array(buffer, state, 5), text: new Uint8Array(buffer, text, size)};
      Atomics.store(mailbox.state, 0, +paused);
      Atomics.store(mailbox.state, 4, +english);
      deliver();
      checkCover();
    },
    /** True when the page now opens it. UE then waits for a room, but room:new opens a panel of the page and brings none. */
    activate(pointId) {
      const now = performance.now();
      if (paused || !allowed.has(pointId) || now - lastUse < 1000) return false;
      lastUse = now;
      send('activate', {pointId});
      return pointId !== 'room:new';
    },
    /** Copies the first parcel into UE's memory. False when it is no longer the one UE made space for. */
    take(buffer, plan, planSize, model, modelSize) {
      const [next] = parcels;
      if (!next || next.plan.length !== planSize || next.model.length !== modelSize) return false;
      new Uint8Array(buffer, plan, planSize).set(next.plan);
      new Uint8Array(buffer, model, modelSize).set(next.model);
      parcels.shift();
      offer();
      return true;
    },
    staged(ok) {
      send('staged', {ok});
    },
    /** The host hides its own controls while a menu of the scene is open. */
    menu(open) {
      send('menu', {open});
    },
    /** Only a piece that the latest show lets the player choose. */
    pick(id) {
      if (!paused && touchable.has(id)) send('pick', {id});
    },
    /** For the buttons that the host draws. A key held down repeats faster than the host takes messages. */
    button(key) {
      const now = performance.now();
      if ((key === 'previous' || key === 'next') && now - lastButton < 50) return;
      lastButton = now;
      send('button', {key});
    },
    /** The host asks the player before it sends leave back. */
    leave() {
      send('leave');
      return true;
    },
    anchor(anchorId) {
      send('anchor', {anchorId});
    },
  };
}

/** Opens the bridge when the direct parent is listed in this build's own scene-hosts.json. */
export async function connect(canvas) {
  try {
    const origin = location.ancestorOrigins?.[0] ?? (document.referrer && new URL(document.referrer).origin);
    const {origins} = await (await fetch('scene-hosts.json', {cache: 'no-store'})).json();
    if (!origin || !origins.includes(origin)) return false;
    canvas.solaceScene = openScene(canvas, origin);
    return true;
  } catch (error) {
    console.log('PAGE SCENE standalone: ' + error);
    return false;
  }
}
