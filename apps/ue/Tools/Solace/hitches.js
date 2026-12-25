// Paste once in Web Inspector after entering Solace. No network, storage or per-frame logging.
(() => {
  if (window.solaceTrace) throw new Error('Stop the existing trace first');
  const now = () => performance.now();
  const rows = [], undo = [];
  const memory = window.__harness?.memory || window.Module?.ueFixedMemory?.memory;
  let active = true, label = 'home', previous, frame = 0;
  let submits = 0, submitMs = 0, shaders = 0, pipelines = 0, createMs = 0;
  let touches = 0, delay = 0, grows = 0, growMs = 0, acquired = 0;
  let lastPaint = now(), paintGap = 0;
  function paint() {
    const t = now();
    paintGap = Math.max(paintGap, t - lastPaint);
    lastPaint = t;
    frame = raf(paint);
  }
  const raf = window.requestAnimationFrame.bind(window);
  function hook(proto, key, wrap) {
    const original = proto[key];
    if (!original) return;
    const replacement = wrap(original);
    proto[key] = replacement;
    undo.push(() => { if (proto[key] === replacement) proto[key] = original; });
  }
  function stop() {
    if (!active) return rows;
    active = false;
    cancelAnimationFrame(frame);
    for (const restore of undo) restore();
    delete window.solaceTrace;
    return rows;
  }
  function touch(e) {
    const age = now() - e.timeStamp;
    if (age >= 0 && age < 60000) delay = Math.max(delay, age);
    touches++;
  }
  function record(start, api) {
    const finish = now();
    // Attribute each start-to-start gap to the preceding callback and the wait after it.
    if (previous) {
      previous.gap = start - previous.start;
      previous.wait = start - previous.end;
      previous.rafGap = Math.max(paintGap, start - lastPaint);
      previous.touches = touches;
      previous.touchAge = delay;
      previous.hidden ||= document.hidden;
      rows.push(previous);
      if (rows.length >= 30000) {
        window.solaceResult = stop();
        return;
      }
    }
    previous = {label, api, start, end: finish, work: finish - start, acquired, submits,
      submitMs, shaders, pipelines, createMs, grows, growMs, bytes: memory?.buffer.byteLength ?? null,
      hidden: document.hidden};
    submits = submitMs = shaders = pipelines = createMs = touches = delay = grows = growMs = acquired = paintGap = 0;
  }
  try {
    hook(GPUCanvasContext.prototype, 'getCurrentTexture', fn => function() {
      const texture = fn.call(this);
      acquired++;
      return texture;
    });
    hook(GPUQueue.prototype, 'submit', fn => function(commands) {
      const start = now();
      const result = fn.call(this, commands);
      submits++;
      submitMs += now() - start;
      return result;
    });
    hook(WebAssembly.Memory.prototype, 'grow', fn => function(...args) {
      const start = now();
      const result = fn.apply(this, args);
      grows++;
      growMs += now() - start;
      return result;
    });
    for (const key of ['createShaderModule', 'createRenderPipeline', 'createComputePipeline',
                       'createRenderPipelineAsync', 'createComputePipelineAsync']) {
      hook(GPUDevice.prototype, key, fn => function(desc) {
        const start = now();
        const result = fn.call(this, desc);
        if (key === 'createShaderModule') shaders++;
        else pipelines++;
        createMs += now() - start;
        return result;
      });
    }
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      addEventListener(type, touch, {capture: true, passive: true});
      undo.push(() => removeEventListener(type, touch, true));
    }
    // Shipping can drive the Wasm loop from a timer even while other rAF callbacks run.
    for (const api of ['setTimeout', 'requestAnimationFrame']) {
      hook(window, api, fn => function(cb, ...args) {
        if (typeof cb !== 'function') return fn.call(window, cb, ...args);
        return fn.call(window, function(...values) {
          const start = now(), before = submits;
          const result = cb.apply(this, values);
          if (active && before !== submits) record(start, api);
          return result;
        }, ...args);
      });
    }
    frame = raf(paint);
    window.solaceTrace = {rows, mark(name) { label = name; }, stop};
  } catch (error) {
    stop();
    throw error;
  }
})();
