// Embedded play. wasm-gate.js loads this only inside a frame. The contract, version 1, is
// src/explore-ue/bridge.ts in apps/web: this page hands its parent one port, and everything else uses it.
const POINT_ID = {adventure: /^adventure:worlds$/, game: /^game:[0-9a-f]{32}$/, room: /^room:(draft:)?[a-z0-9][a-z0-9-]{1,39}$/};
const ANCHOR_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/;
const MAX_POINTS = 512;
const MAX_TITLE = 80;
const MAX_MODEL = 3 * 1024 * 1024;
const KEYS = {start: ['anchorId', 'points'], points: ['points'], room: ['pointId', 'spawn', 'noCollision', 'model'], pause: [], resume: []};

function hasKeys(value, keys) {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

// UE reads one line per point, so titles must not carry control characters.
function cleanTitle(title) {
  return Array.from(title.replace(/[\s\p{Cc}]+/gu, ' ').trim()).slice(0, MAX_TITLE).join('');
}

// UE checks the numbers and the model again. A model that is missing or too large still reaches UE, which then tells the player.
function parseRoom({pointId, spawn, noCollision, model}) {
  if (typeof pointId !== 'string' || !POINT_ID.room.test(pointId) || (model !== null && !(model instanceof ArrayBuffer))) return null;
  const plan = new TextEncoder().encode(JSON.stringify({pointId, spawn, noCollision}));
  return {kind: 'room', plan, model: new Uint8Array(model && model.byteLength <= MAX_MODEL ? model : 0)};
}

/** Returns {kind, points?, anchorId?, plan?, model?}, or null when any part of the message is off contract. */
export function parseHostMessage(data) {
  const kind = typeof data?.type === 'string' && data.type.startsWith('anify.scene.') ? data.type.slice(12) : '';
  if (!Object.hasOwn(KEYS, kind) || data.v !== 1 || !hasKeys(data, ['type', 'v', ...KEYS[kind]])) return null;
  if (!KEYS[kind].length) return {kind};
  if (kind === 'room') return parseRoom(data);
  if (!Array.isArray(data.points) || data.points.length > MAX_POINTS) return null;
  const seen = new Set();
  const points = [];
  for (const point of data.points) {
    if (!hasKeys(point, ['pointId', 'kind', 'title']) || !Object.hasOwn(POINT_ID, point.kind) ||
        typeof point.pointId !== 'string' || !POINT_ID[point.kind].test(point.pointId) ||
        seen.has(point.pointId) || typeof point.title !== 'string') return null;
    const title = cleanTitle(point.title);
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
  let started = false, paused = false, playable = false, ended = false, frame = false;
  let allowed = new Set(), mailbox, pending, room, failure, lastUse = -Infinity;
  let muted, muteTimer;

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
  window.addEventListener('pagehide', () => clearInterval(heartbeat), {once: true});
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

  // The page and the audio device both resume a suspended context on a click, a key or a tab switch.
  // Block resume() itself while the host holds the scene, also for a context created during the hold.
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

  function setPaused(value) {
    if (paused === value) return;
    paused = value;
    if (mailbox) Atomics.store(mailbox.state, 0, +paused);
    if (paused) {
      canvas.cancelSolaceTouches?.();
      if (document.pointerLockElement) {
        window.Module.ueWebExitingLock = true; // our exit, not the player's Escape
        document.exitPointerLock();
      }
      mute();
      muteTimer = setInterval(mute, 250);
    } else {
      clearInterval(muteTimer);
      unmute();
      lastUse = -Infinity;
      canvas.focus();
    }
  }

  port.onmessage = ({data}) => {
    const message = parseHostMessage(data);
    if (!message || started === (message.kind === 'start')) return;
    started = true;
    if (message.points) {
      allowed = new Set(message.points.map(p => p.pointId));
      pending = {points: message.points, anchorId: message.anchorId ?? pending?.anchorId ?? ''};
      deliver();
    } else if (message.plan) {
      if (!mailbox) return; // nobody has used a door yet
      // UE makes space for both in its next frame and calls takeRoom. A later room replaces one that still waits.
      room = message;
      Atomics.store(mailbox.state, 3, room.model.length);
      Atomics.store(mailbox.state, 2, room.plan.length);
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
      mailbox = {state: new Int32Array(buffer, state, 4), text: new Uint8Array(buffer, text, size)};
      Atomics.store(mailbox.state, 0, +paused);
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
    /** Copies the waiting room into UE's memory. False when it is no longer the one UE made space for. */
    takeRoom(buffer, plan, planSize, model, modelSize) {
      if (!room || room.plan.length !== planSize || room.model.length !== modelSize) return false;
      new Uint8Array(buffer, plan, planSize).set(room.plan);
      new Uint8Array(buffer, model, modelSize).set(room.model);
      room = undefined;
      Atomics.store(mailbox.state, 2, 0);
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
