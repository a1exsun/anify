// Publish at most one tick per browser frame to the single-threaded UE game
// worker. Preserve phase over small variations, discard debt after a stall.
window.startSolaceClock = function(clock) {
  let id, rate, next;
  function tick(now) {
    const requested = Atomics.load(clock, 1);
    if (requested !== rate) {
      rate = requested;
      next = now;
    }
    // Integer-millisecond timestamps can round adjacent callbacks in opposite
    // directions. Allow one millisecond without advancing the target phase.
    if (!rate || now + 1 >= next) {
      const period = rate ? 1000 / rate : 0;
      next = (now - next >= period ? now : next) + period;
      Atomics.store(clock, 0, Math.round(now * 1000));
      Atomics.notify(clock, 0, 1);
    }
    id = requestAnimationFrame(tick);
  }
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
};

function holdSolaceTouches(canvas) {
  // The Wasm blur callback releases keys only. Finish outstanding canvas
  // touches through the same path as a native cancel, including UE touch IDs.
  let active = [];
  for (const type of ['touchstart', 'touchend', 'touchcancel']) {
    canvas.addEventListener(type, event => { active = Array.from(event.targetTouches); }, {capture: true});
  }
  const cancel = () => {
    if (!active.length) return;
    const event = new Event('touchcancel', {bubbles: true, cancelable: true});
    Object.assign(event, {changedTouches: active, touches: [], targetTouches: []});
    canvas.dispatchEvent(event);
  };
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  window.addEventListener('pageshow', cancel);
  document.addEventListener('visibilitychange', cancel);
  canvas.cancelSolaceTouches = cancel;
}

function startGate(embedded) {
  if (!/iPhone/.test(navigator.userAgent)) {
    if (embedded) {
      document.documentElement.classList.add('any-orientation');
      holdSolaceTouches(document.getElementById('canvas'));
    }
    // The loader reads this after the gate. Leave touch density alone.
    // On Retina desktops reserve room for the 2x scene pass inside 8192.
    if (matchMedia('(pointer: fine)').matches) {
      const edge = Math.max(screen.width, screen.height, innerWidth, innerHeight);
      const meta = document.querySelector('meta[name="ue-max-dpr"]');
      if (meta) meta.content = String(Math.max(1, Math.min(1.5, 4096 / edge)));
    }
    return Promise.resolve();
  }

  document.documentElement.classList.add('any-orientation');
  if (embedded || navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
    const canvas = document.getElementById('canvas');
    const root = document.documentElement;
    const cover = document.getElementById('cover');
    holdSolaceTouches(canvas);

    // A translucent iOS web app can start at y=0 with innerHeight, 100dvh and
    // visualViewport all excluding the status bar. Size the root and both
    // surfaces to the large viewport before UE samples canvas.clientHeight.
    root.style.overscrollBehavior = 'none';
    root.style.height = cover.style.height = '100lvh';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100lvh';

    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
    document.body.append(probe);
    let lastHeight, insets, hostTop = 0;
    const sync = () => {
      const style = getComputedStyle(probe);
      const height = canvas.clientHeight;
      if (insets && height) {
        const scale = canvas.height / height;
        const pixels = v => Math.round(parseFloat(v) * scale);
        Atomics.store(insets, 0, pixels(parseFloat(style.paddingTop) + hostTop) | (pixels(style.paddingBottom) << 16));
      }
      if (height !== lastHeight) {
        // WasmApplication resizes its backing buffer on window resize.
        lastHeight = height;
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      }
    };
    canvas.bindSolaceInsets = view => { insets = view; sync(); };
    // The safe area of a frame is 0 even where the status bar covers it. Only the host can measure that.
    canvas.setSolaceTop = top => { hostTop = top; sync(); };
    new MutationObserver(sync).observe(canvas, {attributes:true, attributeFilter:['height']});
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(probe, {box: 'border-box'});
    observer.observe(canvas);
    visualViewport.addEventListener('resize', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    return Promise.resolve();
  }

  const cover = document.getElementById('cover');
  cover.setAttribute('aria-busy', 'false');
  const card = document.createElement('dialog');
  card.style.cssText = 'max-width: min(78vw, 24rem); padding: 24px; border: 0; border-radius: 18px; color: #254337; background: #fffaf0; line-height: 1.65';
  card.innerHTML = '<h1>Anify</h1>' +
    '<p>请在 Safari 中轻点“分享”，选择“添加到主屏幕”，开启“作为网页 App 打开”。</p>' +
    '<p>添加后，从主屏幕轻点 Anify 图标，竖屏进入公寓。</p>';
  cover.hidden = true;
  document.body.appendChild(card);
  card.addEventListener("cancel", event => event.preventDefault());
  card.showModal();
  return new Promise(() => {});
}

// A host draws its own loading text and buttons over the frame. Hide the engine page's start-up steps, title, progress bar,
// sound prompt and notes there. The first touch still starts the sound, and the bridge reports every failure to the host.
function showPageText(shown) {
  for (const id of ['steps', 'art', 'corner']) document.getElementById(id).style.visibility = shown ? '' : 'hidden';
}

// UE uploads each change of a buffer, about 30 in a frame, through a buffer that it uses once and only lets go. Safari collects those
// after minutes, and until then they fill the memory of a phone. Destroy each one when the commands that read it are submitted.
function destroyUploads() {
  const uploads = new WeakSet();
  const read = new WeakMap();    // an encoder, then its commands -> the uploads they read
  const after = (type, name, then) => {
    const call = type.prototype[name];
    type.prototype[name] = function (...args) {
      const result = call.apply(this, args);
      then(this, result, ...args);
      return result;
    };
  };
  after(GPUDevice, 'createBuffer', (device, buffer, {mappedAtCreation, usage}) => {
    if (mappedAtCreation && usage === GPUBufferUsage.COPY_SRC) uploads.add(buffer);
  });
  after(GPUCommandEncoder, 'copyBufferToBuffer', (encoder, _, source) => {
    if (!uploads.has(source)) return;
    if (!read.has(encoder)) read.set(encoder, new Set());
    read.get(encoder).add(source);
  });
  after(GPUCommandEncoder, 'finish', (encoder, commands) => { read.set(commands, read.get(encoder) ?? []); });
  after(GPUQueue, 'submit', (queue, _, list) => {
    for (const commands of list) for (const buffer of read.get(commands) ?? []) buffer.destroy();
  });
}
if (window.GPUDevice) destroyUploads();

// Safari collects what a script has dropped only once that is about as large as everything it still holds, and here that counts the
// memory of the engine. The engine's file worker (WasmIoWorker.cpp) kept 600 MB of read file pieces that way, and the page 8 MB more
// each second. No call starts a collection, but a large new buffer counts like dropped memory, and unwritten it takes no room.
function collectSooner() {
  const drop = () => { try { new ArrayBuffer(2 ** 29); } catch { /* no address space left: collected as before */ } };
  // Only while files come in and for ten seconds after: the worker drops nothing else.
  const inWorker = `const read = fetch; let ticks = 0; fetch = (...args) => { ticks = 50; return read(...args); }; setInterval(() => { if (ticks) { ticks--; (${drop})(); } }, 200);`;
  window.Worker = class extends Worker {
    constructor(url, options) {
      const own = options?.name === 'ue-io' && URL.createObjectURL(new Blob([`${inWorker} importScripts(${JSON.stringify(String(url))});`], {type: 'text/javascript'}));
      super(own || url, options);
    }
  };
  setInterval(drop, 5000);
}
if (/^Apple/.test(navigator.vendor)) collectSooner();

// Our sw.js reports no byte counts. Without them the page would not wait for the last graphics pipelines when it runs.
document.querySelector('meta[name="ue-pipeline-hold"]').content = 'always';

// The UE loader and prewarmer both wait for this promise. A frame first looks for a trusted host.
if (window.parent === window) {
  window.ueStartGate = startGate(false);
} else {
  showPageText(false);
  window.ueStartGate = import('./scene-bridge.js').then(bridge => bridge.connect(document.getElementById('canvas')), () => false).then(embedded => {
    if (!embedded) showPageText(true);
    return startGate(embedded);
  });
}
