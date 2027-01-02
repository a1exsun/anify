// Embedded play. wasm-gate.js loads this only inside a frame. The contract, version 1, is
// src/explore-ue/bridge.ts in apps/web: this page hands its parent one port, and everything else uses it.
const POINT_ID = {adventure: /^adventure:worlds$/, game: /^game:[0-9a-f]{32}$/, room: /^room:(draft:)?[a-z0-9][a-z0-9-]{1,39}$/};
const ANCHOR_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/;
const MAX_POINTS = 512;
const MAX_TITLE = 80;
const MAX_MODEL = 3 * 1024 * 1024;
const KEYS = {start: ['anchorId', 'points'], points: ['points'], open: ['pointId'], room: ['pointId', 'spawn', 'noCollision', 'model'],
  stage: ['pointId', 'model', 'seats'], show: ['ms', 'objects', 'seats'], leave: [], insets: ['top'], language: ['language'], sound: ['on'], pause: [], resume: [],
  settings: ['settings'], move: ['x', 'y'], look: ['x', 'y'], press: ['key', 'down'], reset: [], exit: [], stand: []};
// Bits that SceneBridge.h names too.
const PRESS = {interact: 1, jump: 2, sprint: 4, crouch: 8, gait: 16};
const HELD = PRESS.jump | PRESS.sprint;
const COMMAND = {reset: 1, exit: 2, stand: 4};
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
const isWithin = (value, low, high) => typeof value === 'number' && value >= low && value <= high;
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

function parseSettings(settings) {
  const {yaw, pitch, fov, invertX, invertY, walk, quality, fps, vsync} = Object(settings);
  return hasKeys(settings, ['yaw', 'pitch', 'fov', 'invertX', 'invertY', 'walk', 'quality', 'fps', 'vsync']) &&
    isWithin(yaw, 0.2, 3) && isWithin(pitch, 0.2, 3) && isWithin(fov, 65, 105) && [0, 1, 2].includes(quality) && [0, 30, 60, 120].includes(fps) &&
    [invertX, invertY, walk, vsync].every(value => typeof value === 'boolean')
    ? {kind: 'settings', plan: encode('settings', settings), model: modelBytes(null)} : null;
}

/** Returns {kind, points?, anchorId?, pointId?, touchable?, plan?, model?, top?, language?, on?, x?, y?, key?, down?}, or null when any part of the message is off contract. */
export function parseHostMessage(data) {
  const kind = typeof data?.type === 'string' && data.type.startsWith('anify.scene.') ? data.type.slice(12) : '';
  if (!Object.hasOwn(KEYS, kind) || data.v !== 1 || !hasKeys(data, ['type', 'v', ...KEYS[kind]])) return null;
  if (kind === 'leave') return {kind, plan: encode(kind, {}), model: modelBytes(null)};
  if (!KEYS[kind].length) return {kind};
  if (kind === 'open') return typeof data.pointId === 'string' && POINT_ID.room.test(data.pointId)
    ? {kind, plan: encode(kind, {pointId: data.pointId}), model: modelBytes(null)} : null;
  if (kind === 'room') return parseRoom(data);
  if (kind === 'settings') return parseSettings(data.settings);
  // A little more than 1, because the length of a full push is rounded.
  if (kind === 'move') return isWithin(data.x, -1, 1) && isWithin(data.y, -1, 1) && Math.hypot(data.x, data.y) <= 1.001 ? {kind, x: data.x, y: data.y} : null;
  if (kind === 'look') return isWithin(data.x, -360, 360) && isWithin(data.y, -360, 360) ? {kind, x: data.x, y: data.y} : null;
  if (kind === 'press') return typeof data.key === 'string' && Object.hasOwn(PRESS, data.key) && typeof data.down === 'boolean' ? {kind, key: data.key, down: data.down} : null;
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

// The keys that walk: W A S D and the arrows, by the code that UE reads.
const WALK = [87, 65, 83, 68, 37, 38, 39, 40];
const HINT = {
  zh: {keys: '点击画面或按 WASD 继续', click: '点击画面继续', then: '之后按住 Left Alt 显示鼠标，按 Esc 打开菜单'},
  en: {keys: 'Click the scene or press WASD to continue', click: 'Click the scene to continue',
    then: 'Then hold Left Alt to free the mouse, or press Esc for the menu'},
};

/**
 * While the scene wants the mouse and does not have it, a walking key takes it as a click does. A dimmed layer says so, and under
 * it no key and no mouse reaches UE. Touches pass, so a player may change to them.
 */
function askForMouse(canvas, {isLive, needsNoMouse, language}) {
  if (!canvas.requestPointerLock) return; // an iPad with a keyboard could never lift the layer
  // Chrome also gives the lock to a frame without the focus. A player who has just clicked a button of the host needs the mouse there.
  let away = false;
  const request = canvas.requestPointerLock.bind(canvas);
  canvas.requestPointerLock = async options => {
    if (away) throw new DOMException('The focus is in the host.', 'WrongDocumentError');
    return request(options);
  };
  const layer = document.createElement('div');
  layer.id = 'ask-mouse';
  layer.setAttribute('role', 'status');
  const style = document.createElement('style');
  style.textContent = `#ask-mouse{position:fixed;inset:0;z-index:3;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
    padding:24px;box-sizing:border-box;color:#fff;font:600 22px/1.4 system-ui,sans-serif;text-align:center;text-wrap:balance}
    #ask-mouse:not(:empty){background:#000a}#ask-mouse p{margin:0}#ask-mouse p+p{font-size:15px;font-weight:400}
    canvas.asks-mouse{cursor:pointer !important}`;
  document.head.append(style);
  document.body.append(layer);

  const held = new Map(); // the first keydown of each key that is down
  let shown = false, lackingSince, relaying = false;
  const isLacking = () => isLive() && !!window.Module?.ueWebPageWanted && !document.pointerLockElement;
  const lock = () => {
    document.dispatchEvent(new Event('click')); // the engine page sets up its lock on the first click, and a key is none
    window.Module.ueWebPage.lock();
  };
  const relay = (type, events) => {
    relaying = true;
    for (const event of events) window.dispatchEvent(new KeyboardEvent(type, event));
    relaying = false;
  };

  function update() {
    // A lock that comes back by itself takes a moment after the scene wants it.
    if (isLacking() && !needsNoMouse()) lackingSince ??= performance.now();
    else lackingSince = undefined;
    const show = performance.now() - lackingSince >= 300;
    if (show !== shown) {
      shown = show;
      canvas.classList.toggle('asks-mouse', show);
      if (show) relay('keyup', held.values());
    }
    const hint = HINT[language()];
    const lines = show ? [document.hasFocus() ? hint.keys : hint.click, hint.then] : []; // no key arrives without the focus
    if (layer.textContent === lines.join('')) return;
    layer.lang = language();
    layer.replaceChildren(...lines.map(line => Object.assign(document.createElement('p'), {textContent: line})));
  }
  const timer = setInterval(update, 100);
  document.addEventListener('pointerlockchange', () => {
    update();
    if (document.pointerLockElement) relay('keydown', WALK.flatMap(code => held.get(code) ?? []));
  });

  // These run before the listeners of the engine, which starts later.
  function onKey(event) {
    if (relaying) return;
    away = false;
    // Windows opens the menu of the browser on Alt and goes back a page on Alt with an arrow.
    if (event.key === 'Alt' || (event.altKey && event.key.startsWith('Arrow'))) event.preventDefault();
    // While Command is down, macOS reports no key that comes up.
    if (event.type === 'keyup') return void (event.key === 'Meta' ? held.clear() : held.delete(event.keyCode));
    if (!held.has(event.keyCode) && !event.metaKey) held.set(event.keyCode, event);
    const takes = isLacking() && WALK.includes(event.keyCode) && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (takes && !event.repeat) lock();
    if (!takes && !shown) return;
    event.stopImmediatePropagation();
    // The engine page keeps Tab from leaving the frame, but when it loads later than this it no longer hears of the key.
    if (event.key === 'Tab') event.preventDefault();
  }
  function onMouse(event) {
    if (event.type === 'mousedown') away = false; // the focus follows only after this event
    if (!shown) return;
    event.stopImmediatePropagation();
    if (event.type === 'mousedown') lock();
  }
  for (const type of ['keydown', 'keyup']) window.addEventListener(type, onKey, true);
  for (const type of ['mousedown', 'mousemove', 'wheel']) window.addEventListener(type, onMouse, true);
  window.addEventListener('focus', () => { away = false; });
  window.addEventListener('blur', () => {
    away = true;
    held.clear();
    // The engine opens the menu when the focus goes after a refused lock. The layer already says what to do, and a menu would
    // take the button away that the player clicks in the host.
    window.Module?.ueWebLockRefusedEnd?.();
  });
  window.addEventListener('pagehide', () => clearInterval(timer), {once: true});
}

function openScene(canvas, origin) {
  const {port1: port, port2} = new MessageChannel();
  let started = false, paused = false, english = false, playable = false, ended = false, frame = false, device = 'keys';
  let allowed = new Set(), touchable = new Set(), parcels = [], mailbox, pending, failure, lastUse = -Infinity, lastButton = -Infinity;
  let sound = false, muted, muteTimer;
  let promptText = '', prompted = '0';

  // The engine page focuses the canvas as soon as it can play, without any gesture, and Chrome reports that as a policy
  // violation. Take the keyboard only when the player acts in the scene or the host has focused this frame.
  const focus = canvas.focus.bind(canvas);
  canvas.focus = () => { if (document.hasFocus() || navigator.userActivation?.isActive) focus(); };
  window.addEventListener('focus', () => canvas.focus());

  askForMouse(canvas, {isLive: () => playable && !paused && !ended, needsNoMouse: () => device === 'gamepad', language: () => english ? 'en' : 'zh'});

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
  const REPLACES = {settings: ['settings'], open: ['open'], room: ['room'], show: ['show'], stage: ['stage', 'show', 'leave'], leave: ['stage', 'show', 'leave']};

  // The controls of the host. UE reads them once a frame, so turns add up and a short tap is not lost.
  function control({kind, x, y, key, down}) {
    const {state} = mailbox;
    if (kind === 'move') Atomics.store(state, 5, Math.round(x * 32767) << 16 | Math.round(y * 32767) & 0xffff);
    else if (kind === 'look') {
      Atomics.add(state, 6, Math.round(x * 1000));
      Atomics.add(state, 7, Math.round(y * 1000));
    } else if (down) {
      Atomics.or(state, 8, PRESS[key] & HELD);
      Atomics.or(state, 9, PRESS[key]);
    } else Atomics.and(state, 8, ~PRESS[key]);
  }

  // UE moves the place of the prompt in memory with each frame. Post it only when it has changed.
  function watchPrompt() {
    if (ended) return;
    requestAnimationFrame(watchPrompt);
    const place = promptText ? Atomics.load(mailbox.state, 11) : 0;
    const next = promptText + place;
    if (!playable || next === prompted) return;
    prompted = next;
    send('prompt', {text: promptText || null, x: (place >>> 16) / 65535, y: (place & 0xffff) / 65535});
  }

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
      // A pause lets go of everything.
      if (paused) for (const index of [5, 6, 7, 8, 9]) Atomics.store(mailbox.state, index, 0);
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
      if (!mailbox && message.kind !== 'settings') return; // nobody has used a door yet
      if (!['room', 'open', 'settings'].includes(message.kind)) touchable = message.touchable ?? new Set();
      const rest = parcels.filter(({kind}) => !REPLACES[message.kind].includes(kind));
      // A room that waits for the end of a pause must not hold up the settings.
      parcels = message.kind === 'settings' ? [message, ...rest] : [...rest, message];
      if (mailbox) offer();
    } else if (message.kind === 'insets') {
      canvas.setSolaceTop?.(message.top); // only the gate of an iPhone has it
    } else if (message.kind === 'language') {
      english = message.language === 'en';
      if (mailbox) Atomics.store(mailbox.state, 4, +english);
    } else if (message.kind === 'sound') {
      sound = message.on;
      syncSound();
    } else if (Object.hasOwn(COMMAND, message.kind)) {
      if (mailbox) Atomics.or(mailbox.state, 10, COMMAND[message.kind]);
    } else if (message.kind === 'pause' || message.kind === 'resume') {
      setPaused(message.kind === 'pause');
    } else if (mailbox && !paused) {
      control(message);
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
      send('device', {device});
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
      mailbox = {state: new Int32Array(buffer, state, 12), text: new Uint8Array(buffer, text, size)};
      Atomics.store(mailbox.state, 0, +paused);
      Atomics.store(mailbox.state, 4, +english);
      deliver();
      offer();
      checkCover();
      watchPrompt();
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
    /** The player wants the settings, which the host draws. */
    menu() {
      send('menu');
    },
    /** What the player uses: "keys", "gamepad" or "touch". */
    device(name) {
      device = name;
      if (playable) send('device', {device});
    },
    /** What the player can use now, empty for nothing. Its place is in the memory. */
    prompt(text) {
      promptText = text;
    },
    /** The host lets the player choose one of several games or rooms. */
    list(kind) {
      send('list', {kind});
    },
    /** The display of the computer fills the frame. */
    seated() {
      send('seated');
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
