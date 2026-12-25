// One-time preparation for the four recoverable scene families audited on 2026-09-11.
// Produces local files only; publication is a separate, verified Studio operation.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { decimateSpz } from '../src/tools/spz-decimator.ts';

const outputDirectory = '/tmp/anify-scene-variant-repair';
const sources = [
  { id: 'elder-tree-hollow-indoor', path: '/r2/gs/elder-tree-hollow-indoor.spz' },
  { id: 'glowing-glade-entry', path: '/r2/gs/glowing-glade-entry.spz' },
  { id: 'mystic-forest-gateway', path: '/r2/gs/mystic-forest-gateway_500k.spz' },
  { id: 'vibrant-fantasy-landscape', path: '/r2/gs/vibrant-fantasy-landscape_500k.spz' },
];

function points(bytes: Uint8Array): number {
  const raw = gunzipSync(bytes);
  if (raw.length < 16 || raw.readUInt32LE(0) !== 1347635022 || raw.readUInt32LE(8) === 0) {
    throw new Error('Invalid SPZ source');
  }
  return raw.readUInt32LE(8);
}

await mkdir(outputDirectory, { recursive: true });
const manifest = [];
for (const source of sources) {
  console.log(`Downloading ${source.id}`);
  const response = await fetch(`http://localhost:18787${source.path}`);
  if (!response.ok) throw new Error(`${source.path}: HTTP ${response.status}`);
  const full = new Uint8Array(await response.arrayBuffer());
  const fullPoints = points(full);
  const hash = createHash('sha256').update(full).digest('hex');
  const stem = `${source.id}-${hash.slice(0, 12)}`;
  const mobile = (await decimateSpz(full, { targetPoints: 500_000 })).data;
  const loading = (await decimateSpz(mobile, { targetPoints: 150_000 })).data;
  const files = [];
  for (const [suffix, bytes] of [['.spz', full], ['_500k.spz', mobile], ['_loading.spz', loading]] as const) {
    const name = `${stem}${suffix}`;
    const pointCount = points(bytes);
    await writeFile(`${outputDirectory}/${name}`, bytes);
    files.push({ name, bytes: bytes.length, points: pointCount, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  manifest.push({ id: source.id, sourcePath: source.path, sourcePoints: fullPoints, splatUrl: `/r2/gs/${stem}_500k.spz`, files });
  await writeFile(`${outputDirectory}/manifest.json`, JSON.stringify(manifest, null, 2));
  console.log(`Prepared ${source.id}: ${fullPoints} / ${points(mobile)} / ${points(loading)} points`);
}
