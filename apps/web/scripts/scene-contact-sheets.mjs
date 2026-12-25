#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
const reportPath = process.argv[2] ?? '/tmp/anify-p06-visual/report.json';
const report = JSON.parse(await readFile(reportPath, 'utf8'));
const manifest = JSON.parse(await readFile(process.argv[3] ?? 'docs/testing/2026-09-18-scene-asset-headers.json', 'utf8'));
const output = join(dirname(reportPath), 'contact-sheets');
await mkdir(output, { recursive: true });
const decoded = new Map();
for (const entry of manifest.results.filter(entry => entry.kind === 'image')) {
  const url = entry.url;
  const key = createHash('sha256').update(`${url}:${entry.etag ?? ''}`).digest('hex').slice(0, 16);
  const path = join(output, `${key}.jpg`);
  let bytes;
  try { bytes = await readFile(path); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error(`Thumbnail HTTP ${response.status}: ${url}`);
    bytes = await sharp(Buffer.from(await response.arrayBuffer())).resize(160, 90, { fit: 'contain', background: '#111' }).jpeg().toBuffer();
    await writeFile(path, bytes);
  }
  decoded.set(url, bytes);
}
const thumbnails = new Map(manifest.catalog.map(entry => [entry.splatUrl, decoded.get(new URL(entry.thumbnail, manifest.origin).href)]));
const rows = report.results.filter(entry => entry.ok);
const pages = [];
const xml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
for (let offset = 0; offset < rows.length; offset += 12) {
  const batch = rows.slice(offset, offset + 12), layers = [];
  for (const [index, row] of batch.entries()) {
    const y = index * 112;
    const label = `${row.id} | ${row.level} | reference / 0 / 90 / 180 / 270`;
    layers.push({ input: Buffer.from(`<svg width="800" height="22"><rect width="800" height="22" fill="#171717"/><text x="5" y="15" font-family="sans-serif" font-size="12" fill="white">${xml(label)}</text></svg>`), left: 0, top: y });
    const thumbnail = thumbnails.get(manifest.scenes[row.id].splatUrl);
    if (thumbnail) layers.push({ input: thumbnail, left: 0, top: y + 22 });
    for (const [column, shot] of row.shots.entries()) layers.push({ input: await sharp(shot.file).resize(160, 90).toBuffer(), left: (column + 1) * 160, top: y + 22 });
  }
  const file = join(output, `sheet-${String(pages.length + 1).padStart(2, '0')}.jpg`);
  await sharp({ create: { width: 800, height: batch.length * 112, channels: 3, background: '#111' } }).composite(layers).jpeg({ quality: 85 }).toFile(file);
  pages.push({ file, cases: batch.map(row => `${row.id}:${row.level}`) });
}
await writeFile(join(output, 'index.json'), JSON.stringify({ completed: report.completed, planned: report.planned, decodedImages: decoded.size, pages }, null, 2));
console.log(JSON.stringify({ cases: rows.length, sheets: pages.length, output }));
