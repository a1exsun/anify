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
    root.dataset.solace = 'S14';
    window.solaceMeasure = (...args) => measureSolace(canvas, ...args);
    holdSolaceTouches(canvas);

    const version = document.createElement('small');
    version.style.cssText = 'position:absolute;bottom:calc(16px + env(safe-area-inset-bottom));left:16px';
    version.hidden = embedded;
    cover.append(version);

    // A translucent iOS web app can start at y=0 with innerHeight, 100dvh and
    // visualViewport all excluding the status bar. Size the root and both
    // surfaces to the large viewport before UE samples canvas.clientHeight.
    root.style.overscrollBehavior = 'none';
    root.style.height = cover.style.height = '100lvh';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100lvh';

    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
    document.body.append(probe);
    let lastHeight, insets;
    const sync = () => {
      const style = getComputedStyle(probe);
      const height = canvas.clientHeight;
      if (insets && height) {
        const scale = canvas.height / height;
        const pixels = v => Math.round(parseFloat(v) * scale);
        Atomics.store(insets, 0, pixels(style.paddingTop) | (pixels(style.paddingBottom) << 16));
      }
      // Loading-only diagnostic: physical screen in CSS pixels / visual viewport / canvas.
      version.textContent = `Solace · ${root.dataset.solace}  ·  ${screen.height}/${Math.round(visualViewport.height)}/${height}`;
      if (height !== lastHeight) {
        // WasmApplication resizes its backing buffer on window resize.
        lastHeight = height;
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      }
    };
    canvas.bindSolaceInsets = view => { insets = view; sync(); };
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

// Installed on demand from the standalone iPhone settings menu.
// A device's lost promise cannot be unsubscribed. Keep one boolean per device
// and never capture the session, its samples or DOM in that continuation.
const deviceStatus = new WeakMap();
function watchDevice(device) {
  if (!deviceStatus.has(device)) {
    const state = {lost:false};
    deviceStatus.set(device, state);
    device.lost.then(() => { state.lost = true; });
  }
  return deviceStatus.get(device);
}

function measureSolace(canvas, initial, cap, scenePercent, select) {
  if (document.getElementById('solace-meter')) return;
  const panel = document.createElement('div');
  panel.id = 'solace-meter';
  panel.style.cssText = 'position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top) + 8px);left:calc(env(safe-area-inset-left) + 8px);right:calc(env(safe-area-inset-right) + 8px);padding:8px;border-radius:12px;color:white;background:#111c23ea;font:13px/1.6 system-ui;white-space:pre-line;text-align:left;touch-action:manipulation';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', '画质预设测试');
  document.body.append(panel);
  const text = document.createElement('div');
  const controls = document.createElement('div');
  panel.append(text, controls);
  function button(label, action) {
    const el = document.createElement('button');
    el.textContent = label;
    el.style.cssText = 'margin:3px;padding:7px 11px;min-height:44px;border:0;border-radius:8px;background:#326b72;color:white;font:14px system-ui';
    el.onclick = action;
    controls.append(el);
  }

  function close() {
    select(-2);
    panel.remove();
  }
  const names = ['标准', '高', '极高'];
  function choose() {
    text.textContent = '画质预设测试\n预热 2 秒后，试着同时走动和转镜。最长 30 秒。\n场景比例 ' + scenePercent.join('% / ') + '%，界面保持原分辨率。\n结束后恢复原画质。';
    controls.replaceChildren();
    for (const value of names.keys()) {
      button((value === initial ? '当前 ' : '') + names[value], () => run(value));
    }
    button('关闭', close);
  }
  function run(value) {
    const ctx = canvas.getContext('webgpu');
    const acquire = ctx.getCurrentTexture;
    const proto = GPURenderPassEncoder.prototype;
    const viewport = proto.setViewport;
    const encoder = GPUCommandEncoder.prototype;
    const begin = encoder.beginRenderPass;
    const scenePasses = new WeakMap();
    const samples = [];
    const listeners = new AbortController();
    let previous, last = 0, view, extent, ambiguous = false, confirmed = 0;
    let hidden = 0, pauses = 0, pausedAt = 0, started = performance.now();
    let active = true;
    const device = ctx.getConfiguration?.()?.device;
    const status = device && watchDevice(device);
    const create = device?.createTexture;
    const feature = name => device ? (device.features.has('texture-compression-'+name) ? '开' : '关') : '未知';
    let errors = 0, scene, far, near;
    function observe(desc) {
      const t = create.call(this, desc);
      const info = t.width+'×'+t.height+' '+t.format;
      if (t.label === 'SceneColor') scene = {width:t.width, height:t.height, format:t.format};
      if (t.label === 'T_SolaceFar') far = info;
      if (t.label === 'T_SolaceNear') near = info;
      return t;
    }
    function detach() {
      if (encoder.beginRenderPass === identify) encoder.beginRenderPass = begin;
      if (proto.setViewport === inspect) proto.setViewport = viewport;
      if (device && device.createTexture === observe) delete device.createTexture;
    }
    if (device) {
      device.addEventListener('uncapturederror', () => ++errors, {signal:listeners.signal});
      device.createTexture = observe;
    }

    select(value + 1);
    // Mobile forward loads stencil and preserves scene depth. The iOS 26
    // compatibility path uses a writable depth attachment with an explicit load.
    function identify(desc) {
      const pass = begin.call(this, desc);
      const color = desc.colorAttachments[0], depth = desc.depthStencilAttachment;
      if (desc.colorAttachments.length === 1 && color?.loadOp === 'clear' &&
          color.storeOp === 'store' && depth?.stencilLoadOp === 'load' &&
          (depth.depthReadOnly || depth.depthLoadOp === 'load')) {
        scenePasses.set(pass, null);
      }
      return pass;
    }
    // UE sets the allocation first and the active view next, even at native scale.
    function inspect(x, y, w, h, min, max) {
      const allocation = scenePasses.get(this);
      if (allocation === null) {
        scenePasses.set(this, {width:w, height:h});
      } else if (allocation) {
        // A slow device may still be finishing frames from the previous preset.
        // Only report a measured view after two matching passes at the new scale.
        const scale = scenePercent[value] / 100;
        if (Math.abs(w - canvas.width * scale) > 1 || Math.abs(h - canvas.height * scale) > 1) {
          confirmed = 0;
          return viewport.call(this, x, y, w, h, min, max);
        }
        if (x || y || !w || !h || w > allocation.width || h > allocation.height ||
            w > canvas.width || h > canvas.height ||
            (view && (view.width !== w || view.height !== h))) ambiguous = true;
        view = {width:w, height:h, canvasWidth:canvas.width, canvasHeight:canvas.height};
        extent = allocation;
        ++confirmed;
      }
      return viewport.call(this, x, y, w, h, min, max);
    }
    function activeView() {
      return confirmed >= 2 && !ambiguous && view?.canvasWidth === canvas.width && view.canvasHeight === canvas.height
        ? view.width+'×'+view.height : '';
    }
    const visible = now => (pausedAt || now) - started - hidden;
    // Count browser callbacks separately from acquired textures during the test.
    // A 120 FPS game cap cannot raise the page's rendering cadence.
    let rafId, lastRaf, rafTime = 0, rafCount = 0;
    function countRaf(now) {
      if (!active) return;
      if (!pausedAt && visible(now) >= 2000) {
        if (lastRaf !== undefined) {
          rafTime += now - lastRaf;
          ++rafCount;
        }
        lastRaf = now;
      }
      rafId = requestAnimationFrame(countRaf);
    }
    function collect() {
      const texture = acquire.call(this);
      if (texture !== previous && !pausedAt) {
        previous = texture;
        const now = performance.now();
        if (visible(now) >= 2000) {
          if (last) samples.push(now-last);
          else detach();
          last = now;
        }
      }
      return texture;
    }
    function pause() {
      if (!pausedAt) {
        pausedAt = performance.now();
        ++pauses;
        last = 0;
        lastRaf = undefined;
      }
    }
    function resume() {
      if (pausedAt && !document.hidden) {
        hidden += performance.now() - pausedAt;
        pausedAt = 0;
      }
    }
    function update() {
      if (pausedAt) return;
      const elapsed = visible(performance.now());
      if (status?.lost || elapsed >= 32000) return stop();
      if (elapsed >= 500 && elapsed < 2000 && proto.setViewport === viewport && encoder.beginRenderPass === begin) {
        encoder.beginRenderPass = identify;
        proto.setViewport = inspect;
      }
      if (elapsed >= 2000) detach();
      text.textContent = '画质测试 · ' + names[value] + ' · ' + (activeView() || (elapsed < 2000 ? '检测中' : '未知')) + ' · ' +
        (elapsed < 2000 ? '预热' : Math.floor((elapsed-2000)/1000) + ' 秒');
    }
    function stop(cancelled = false) {
      if (!active) return;
      active = false;
      cancelAnimationFrame(rafId);
      clearInterval(timer);
      listeners.abort();
      if (ctx.getCurrentTexture === collect) delete ctx.getCurrentTexture;
      detach();
      if (cancelled) return close();
      select(-1);
      const rect = activeView();
      const format = scene && scene.width === extent?.width && scene.height === extent.height ? ' '+scene.format : '';
      const lines = [
        document.documentElement.dataset.solace + ' · WebGPU 取帧 · ' + (cap ? '上限 ' + cap : '不限帧') + ' · ' + names[value],
        '场景视口 ' + (rect || '未知'),
        ...(rect ? ['主缓冲 '+extent.width+'×'+extent.height+format] : []),
        '画布 ' + canvas.width+'×'+canvas.height+' '+(previous?.format || '未知'),
        '设备 BC '+feature('bc')+' · ASTC '+feature('astc'),
        ...(far || near ? ['远层 '+(far || '未知')+' · 近层 '+(near || '未知')] : []),
        device ? '未捕获错误 '+errors+' · 设备'+(status.lost ? '已丢失' : '在线') : '设备状态未知',
      ];
      const seconds = samples.reduce((a,b) => a+b, 0)/1000;
      if (rafTime > 0) lines.push('浏览器回调 ' + (1000 * rafCount / rafTime).toFixed(1) + ' 次/秒');
      if (samples.length) {
        samples.sort((a,b) => a-b);
        const percentile = q => samples[Math.ceil(samples.length*q)-1].toFixed(1);
        lines.push(samples.length+' 个有效样本 · '+seconds.toFixed(1)+' 秒 · '+(samples.length/seconds).toFixed(1)+' 次/秒',
          'P50 / P95 / P99  '+[.5,.95,.99].map(percentile).join(' / ')+' ms');
        if (cap) lines.push('超过帧预算 25% 的间隔 '+(100*samples.filter(t=>t>1250/cap).length/samples.length).toFixed(1)+'%');
      } else lines.push('采样时间不足');
      lines.push('隐藏或冻结 '+pauses+' 次 · '+(hidden/1000).toFixed(1)+' 秒');
      text.textContent = lines.join('\n');
      controls.replaceChildren();
      button('再测一次', choose);
      button('关闭', close);
    }
    const opts = {signal:listeners.signal, capture:true};
    window.addEventListener('visibilitychange', () => document.hidden ? pause() : resume(), opts);
    window.addEventListener('freeze', pause, opts);
    window.addEventListener('resume', resume, opts);
    window.addEventListener('pagehide', pause, opts);
    window.addEventListener('pageshow', resume, opts);

    ctx.getCurrentTexture = collect;
    rafId = requestAnimationFrame(countRaf);
    controls.replaceChildren();
    button('结束测试', () => stop());
    button('取消', () => stop(true));
    const timer = setInterval(update, 500);
    update();
  }
  choose();
}
