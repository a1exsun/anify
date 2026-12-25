#!/usr/bin/env node
// Bounded header audit. Full decoding and visual identity remain browser checks.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createGunzip, constants } from 'node:zlib';
import sharp from 'sharp';
import { getProgressiveUrls } from '../src/lib/sceneUrlHelper.ts';

const origin = process.env.ANIFY_ASSET_ORIGIN ?? 'https://anify-web-preview.xsun.workers.dev';
const output = process.argv[2] ?? '/tmp/anify-scene-assets.json';
const fetchJson = async path => {
  const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
  return response.json();
};
const [metadata, catalog] = await Promise.all([
  fetchJson('/api/v1/worlds/anthromyth/metadata?language=zh'), fetchJson('/api/v1/home/scenes'),
]);
const assets = new Map();
const add = (path, kind, reference) => {
  if (!path) return;
  const url = new URL(path, origin).href;
  const entry = assets.get(url) ?? { url, kind, references: [] };
  entry.references.push(reference);
  assets.set(url, entry);
};
const ids = new Set(catalog.scenes.map(entry => entry.sceneId));
for (const area of metadata.areas) {
  if (area.scene) ids.add(area.scene);
  add(area.backgroundUrl, 'image', `area:${area.id}:background`);
}
for (const entry of catalog.scenes) {
  if (!entry.thumbnail) throw Error(`Missing catalog thumbnail: ${entry.id}`);
  add(entry.thumbnail, 'image', `catalog:${entry.id}:thumbnail`);
}
for (const id of ids) {
  const scene = metadata.scenes[id];
  if (!scene) throw Error(`Missing scene ${id}`);
  for (const [level, url] of Object.entries(getProgressiveUrls(scene.splatUrl))) add(url, 'spz', `scene:${id}:${level}`);
}
const gzipHeader = bytes => new Promise((resolve, reject) => {
  const stream = createGunzip({ finishFlush: constants.Z_SYNC_FLUSH });
  stream.once('error', reject);
  stream.once('data', chunk => { resolve(chunk.subarray(0, 16)); stream.destroy(); });
  stream.once('end', () => reject(Error('No decompressed header')));
  stream.end(bytes);
});
const audit = async entry => {
  try {
    const response = await fetch(entry.url, { headers: { Range: 'bytes=0-65535' }, signal: AbortSignal.timeout(20000) });
    if (!response.ok) { await response.body?.cancel(); throw Error(`HTTP ${response.status}`); }
    const reader = response.body.getReader();
    const chunks = [];
    let bytes = 0;
    try {
      while (bytes < 65536) {
        const part = await reader.read();
        if (part.done) break;
        const chunk = part.value.subarray(0, 65536 - bytes);
        chunks.push(chunk); bytes += chunk.length;
      }
    } finally { await reader.cancel(); }
    const prefix = Buffer.concat(chunks);
    const common = { status: response.status, bytesRead: bytes, contentLength: response.headers.get('content-length'), contentRange: response.headers.get('content-range'), etag: response.headers.get('etag') };
    if (entry.kind === 'image') {
      const info = await sharp(prefix).metadata();
      if (!info.width || !info.height) throw Error('Empty image dimensions');
      return { ...entry, ...common, ok: true, format: info.format, width: info.width, height: info.height };
    }
    const header = await gzipHeader(prefix);
    if (header.length < 16 || header.readUInt32LE(0) !== 1347635022) throw Error('Invalid SPZ magic/header');
    const version = header.readUInt32LE(4), points = header.readUInt32LE(8), shDegree = header[12];
    if (version < 1 || version > 3 || points < 1 || shDegree > 3) throw Error('Unsupported or empty SPZ header');
    return { ...entry, ...common, ok: true, version, points, shDegree };
  } catch (error) { return { ...entry, ok: false, error: String(error) }; }
};
const queue = [...assets.values()], results = [];
let cursor = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < queue.length) results.push(await audit(queue[cursor++]));
}));
results.sort((a, b) => a.url.localeCompare(b.url));
const failures = results.filter(result => !result.ok);
const report = { generatedAt: new Date().toISOString(), origin, scope: 'response and bounded format headers; not full integrity or visual identity', sceneCount: ids.size, scenes: Object.fromEntries([...ids].map(id => [id, metadata.scenes[id]])), catalog: catalog.scenes, assetCount: results.length, bytesRead: results.reduce((n, r) => n + (r.bytesRead ?? 0), 0), failures: failures.length, results };
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ sceneCount: report.sceneCount, assetCount: report.assetCount, bytesRead: report.bytesRead, failures, output }, null, 2));
if (failures.length) process.exitCode = 1;
