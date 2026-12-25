// Load before the game in a separate Shipping copy only. Pair it with hitches.js.
(() => {
  // This function runs inside the existing ue-io worker. Match the completion flag
  // used by WasmIoWorker.cpp, without exporting addresses or looking at payloads.
  function observeIO() {
    const pending = new Map();
    let origin, current;
    addEventListener('message', e => {
      if (e.data?.solaceClock === undefined) return;
      e.stopImmediatePropagation();
      origin = e.data.solaceClock;
      pending.clear();
      postMessage({solaceIO: 'ready'});
    });
    const now = () => performance.timeOrigin + performance.now() - origin;
    const proto = BroadcastChannel.prototype;
    const handler = Object.getOwnPropertyDescriptor(proto, 'onmessage');
    Object.defineProperty(proto, 'onmessage', {...handler, set(fn) {
      handler.set.call(this, function(event) {
        const data = event.data;
        if (!origin || !['ranges', 'read', 'size'].includes(data.Kind)) return fn.call(this, event);
        const ranges = data.Kind === 'ranges';
        const flag = ranges ? data.State : data.Reply + 8;
        current = {kind: data.Kind, posted: ranges ? data.PostedAt - origin : null,
          received: now(), count: data.NumRanges ?? 1, requests: []};
        pending.set(flag, current);
        try { return fn.call(this, event); }
        finally { current = undefined; }
      });
    }});
    // FetchRanges starts each request synchronously in its message handler.
    const fetchFile = self.fetch;
    self.fetch = function(url, options) {
      if (!current) return fetchFile.apply(this, arguments);
      const item = {ucas: /\.ucas(?:\?|$)/.test(url), range: options?.headers?.Range, start: now()};
      current.requests.push(item);
      const promise = fetchFile.apply(this, arguments);
      promise.then(response => { item.headers = now(); item.status = response.status; },
        () => { item.failed = now(); });
      return promise;
    };
    const notify = Atomics.notify;
    Atomics.notify = function(view, index) {
      const woken = notify.apply(Atomics, arguments);
      if (pending.size) {
        const flag = view.byteOffset + index * view.BYTES_PER_ELEMENT;
        const batch = pending.get(flag);
        if (batch) {
          pending.delete(flag);
          postMessage({solaceIO: {...batch, notified: now(), woken}});
        }
      }
      return woken;
    };
  }

  const NativeWorker = window.Worker;
  let io;
  window.Worker = new Proxy(NativeWorker, {
    construct(target, args) {
      if (args[1]?.name !== 'ue-io') return Reflect.construct(target, args);
      const source = '(' + observeIO.toString() + ')();importScripts(' + JSON.stringify(args[0]) + ');';
      const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
      io = new NativeWorker(url, args[1]);
      window.Worker = NativeWorker;
      io.addEventListener('message', () => URL.revokeObjectURL(url), {once: true});
      return io;
    }
  });

  window.startSolaceIO = function() {
    if (!io || !window.solaceTrace || window.stopSolaceIO) throw Error('Check worker and frame recorder');
    const trace = window.solaceTrace, undo = [], batches = [], gpu = {};
    let ready = false, total = 0;
    function receive(e) {
      const batch = e.data?.solaceIO;
      if (!batch) return;
      if (batch === 'ready') { ready = true; return; }
      batches[total++ % 2048] = batch;
    }
    io.addEventListener('message', receive);
    io.postMessage({solaceClock: performance.timeOrigin});
    for (const [proto, name] of [[GPUQueue.prototype, 'onSubmittedWorkDone'], [GPUBuffer.prototype, 'mapAsync'],
      [GPUDevice.prototype, 'createRenderPipelineAsync'], [GPUDevice.prototype, 'createComputePipelineAsync']]) {
      const original = proto[name], pending = new Set();
      const stats = gpu[name] = {count: 0, max: 0, slow: 0, spans: []};
      const wrapped = function(...args) {
        const promise = original.apply(this, args);
        const span = {start: performance.now(), size: this.size, bytes: args[2]};
        pending.add(span);
        stats.count++;
        const done = () => {
          pending.delete(span);
          span.end = performance.now();
          const elapsed = span.end - span.start;
          stats.max = Math.max(stats.max, elapsed);
          if (elapsed >= 120) stats.spans[stats.slow++ % 512] = span;
        };
        promise.then(done, done);
        return promise;
      };
      proto[name] = wrapped;
      undo.push(() => {
        if (proto[name] === wrapped) proto[name] = original;
        stats.pending = [...pending];
      });
    }
    window.stopSolaceIO = function() {
      for (const restore of undo) restore();
      io.removeEventListener('message', receive);
      io.postMessage({solaceClock: 0});
      delete window.stopSolaceIO;
      const rows = trace.stop();
      const tails = [];
      rows.forEach((row, i) => {
        if (row.gap >= 120) tails.push({before: row, after: rows[i + 1]});
      });
      return {ready, total, batches, gpu, tails, frames: rows.length,
        first: rows[0]?.start, last: rows.at(-1)?.start};
    };
  };
})();
