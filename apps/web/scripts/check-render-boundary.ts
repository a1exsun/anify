#!/usr/bin/env node
// Only the files in the allowlist may touch the platform. See docs/render-boundary.md.
import fs from 'node:fs';

const PLATFORM = {
  fetch: /\bfetch\s*\(/,
  localStorage: /\blocalStorage\b/,
  WebSocket: /\bWebSocket\b/,
  firebase: /from\s+['"]firebase[/'"]/,
  node: /from\s+['"]node:/,
};

const allowed = new Set<string>();
const problems: string[] = [];
for (const line of fs.readFileSync('scripts/render-boundary-allowlist.txt', 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [file, reason] = line.split('|').map((part) => part.trim());
  if (!reason) problems.push(`allowlist: no reason in "${line}"`);
  allowed.add(file);
}

const files = fs.globSync('src/**/*.{ts,tsx}').filter((file) => !file.endsWith('.d.ts'));
if (files.length === 0) problems.push('no files found, run this in apps/web');
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const used = Object.entries(PLATFORM).filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
  if (used.length > 0 && !allowed.delete(file)) problems.push(`${file}: uses ${used.join(', ')}`);
}
for (const file of allowed) problems.push(`allowlist: ${file} needs no exception any more`);

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`[boundary] OK (${files.length} files scanned)`);
