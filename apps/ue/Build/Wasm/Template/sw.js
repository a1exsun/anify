// Keeps the engine's large files in this browser, in place of the engine's own sw.js, which stores nothing in a frame of Safari
// because its bodies are Blobs. parts.json (host/release.ts) lists the files. The .wasm is kept whole and every other file in
// parts named by their SHA-256, so a new package only brings the parts that changed. Only what the engine reads is downloaded.
// Everything else goes to the host, also index.html and parts.json, so nobody opens the scene without its login check.
const CACHE = 'anify-scene';
const keyOf = sha256 => new URL('/parts/' + sha256, location.origin).href;
let kept;    // {files, cache, stored}: parts.json, the cache and the hashes in it
const coming = new Map();    // hash -> a promise of its bytes, until the cache has them

async function open() {
  const answer = await fetch('/parts.json', {cache: 'no-cache'});
  if (!answer.ok) throw new Error('parts.json: ' + answer.status);
  const files = new Map(Object.entries(await answer.json()).map(([path, file]) => ['/' + path, file]));
  const cache = await caches.open(CACHE);
  const listed = new Set([...files.values()].flatMap(file => file.parts ? file.parts.map(([sha256]) => sha256) : file.sha256));
  const stored = new Set();
  // Another package goes before this one is stored, because a phone may not have the room for both.
  for (const request of await cache.keys()) {
    const sha256 = request.url.split('/').pop();
    if (listed.has(sha256)) stored.add(sha256);
    else await cache.delete(request);
  }
  return {files, cache, stored};
}

async function readWhole(event, {cache, stored}, {sha256}) {
  if (stored.has(sha256)) {
    const answer = await cache.match(keyOf(sha256));
    if (answer) return answer;
  }
  const answer = await fetch(event.request, {cache: 'no-store'});
  // The tag names the plain file and its encoding. During a release the host may already send the next package.
  if (answer.status === 200 && answer.headers.get('ETag')?.includes(sha256)) {
    // Without room the next visit downloads it again.
    event.waitUntil(cache.put(keyOf(sha256), answer.clone()).then(() => stored.add(sha256), () => {}));
  }
  return answer;
}

// Downloads parts that follow each other with one request and keeps those whose bytes match their name.
async function download(event, {cache, stored}, path, run) {
  const start = run[0][1];
  const [, last, size] = run.at(-1);
  const answer = await fetch(path, {cache: 'no-store', headers: {Range: `bytes=${start}-${last + size - 1}`}});
  if (answer.status !== 206) throw new Response(null, {status: answer.ok ? 502 : answer.status});
  const bytes = new Uint8Array(await answer.arrayBuffer());
  const parts = new Map();
  for (const [sha256, at, length] of run) {
    const part = bytes.slice(at - start, at - start + length);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', part));
    if (Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') !== sha256) throw new Response(null, {status: 502});
    parts.set(sha256, part);
  }
  // Without room the part is downloaded again when it is read again.
  event.waitUntil(Promise.all(Array.from(parts, ([sha256, part]) => cache.put(keyOf(sha256), new Response(part)).then(() => stored.add(sha256), () => {})))
    .then(() => { for (const sha256 of parts.keys()) coming.delete(sha256); }));
  return parts;
}

async function readParts(event, scene, path, range) {
  const file = scene.files.get(path);
  const from = range ? Number(range[1]) : 0;
  const to = Math.min(range?.[2] ? Number(range[2]) + 1 : file.size, file.size);
  const wanted = file.parts.filter(([, start, size]) => start < to && start + size > from);
  // Which parts are missing is settled before the first wait, so two reads at once never download the same part.
  const runs = [];
  let previous;
  for (const part of wanted) {
    if (scene.stored.has(part[0]) || coming.has(part[0])) { previous = undefined; continue; }
    if (previous) previous.push(part);
    else runs.push(previous = [part]);
  }
  const start = run => {
    const parts = download(event, scene, path, run);
    for (const [sha256] of run) {
      const part = parts.then(done => done.get(sha256));
      part.catch(() => coming.delete(sha256));
      coming.set(sha256, part);
    }
  };
  runs.forEach(start);
  const body = new Uint8Array(to - from);
  try {
    await Promise.all(wanted.map(async part => {
      const [sha256, at] = part;
      const hit = coming.has(sha256) ? undefined : await scene.cache.match(keyOf(sha256));
      if (!hit && !coming.has(sha256)) {
        // The browser made room and dropped it.
        scene.stored.delete(sha256);
        start([part]);
      }
      const bytes = hit ? new Uint8Array(await hit.arrayBuffer()) : await coming.get(sha256);
      body.set(bytes.subarray(Math.max(0, from - at), to - at), Math.max(0, at - from));
    }));
  } catch (failure) {
    if (failure instanceof Response) return failure.clone();
    throw failure;
  }
  const headers = {
    'Content-Type': 'application/octet-stream', 'Content-Length': body.length,
    'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (range) headers['Content-Range'] = `bytes ${from}-${to - 1}/${file.size}`;
  return new Response(body, {status: range ? 206 : 200, headers});
}

async function answer(event) {
  const {request} = event;
  let scene;
  try {
    scene = await (kept ??= open());
  } catch {
    // No login, no list or no storage: this visit runs without a cache.
    return fetch(request);
  }
  // The engine asks for <folder>//<name>.
  const path = new URL(request.url).pathname.replace(/\/{2,}/g, '/');
  const file = scene.files.get(path);
  if (!file) return fetch(request);
  if (!file.parts) return readWhole(event, scene, file);
  const asked = request.headers.get('Range');
  const range = /^bytes=(\d+)-(\d*)$/.exec(asked ?? '');
  if (asked && !(range && Number(range[1]) < file.size && (!range[2] || Number(range[2]) >= Number(range[1])))) return fetch(request);
  return readParts(event, scene, path, range);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => { if (event.data?.type === 'claim') event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') kept = undefined;    // A new visit reads the current list.
  else if (event.request.method === 'GET' && new URL(event.request.url).origin === location.origin) event.respondWith(answer(event));
});
