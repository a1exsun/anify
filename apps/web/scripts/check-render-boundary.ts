#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const webRoot = process.cwd();
const srcRoot = path.join(webRoot, 'src');
const testsRoot = path.join(webRoot, 'tests');
const allowlistPath = path.join(webRoot, 'scripts', 'render-boundary-allowlist.txt');

const PLATFORM_RULES = [
  { id: 'fetch', regex: /\bfetch\s*\(/ },
  { id: 'localStorage', regex: /\blocalStorage\b/ },
  { id: 'WebSocket', regex: /\bWebSocket\b/ },
  { id: 'firebase-direct', regex: /from\s+['"]firebase(?:\/|['"])/ },
  { id: 'node-builtin', regex: /from\s+['"]node:/ },
];

const BUSINESS_RULES = [
  { id: 'local-marker-orchestration', regex: /function\s+useMarkerHandler|handleMarker\s*=\s*useCallback/ },
  { id: 'local-adventure-orchestration', regex: /class\s+AdventureHandler|requestNarration\s*\(/ },
  { id: 'local-chat-orchestration', regex: /class\s+ChatSession|new\s+StreamProcessor\s*\(/ },
  { id: 'gm-orchestration', regex: /new\s+GMCoordinator\s*\(/ },
];

const FORBIDDEN_REFERENCE_RULES = [
  { id: 'engine-package-import', regex: /from\s+['"]anify-engine(?:\/|['"])/ },
  { id: 'engine-link-dependency', regex: /link:\.\.\/anify-engine/ },
  { id: 'engine-workspace-path', regex: /\.\.\/anify-engine\// },
  { id: 'dev-scene-save-fallback', regex: /\/__dev-api\/save-scene/ },
];

function normalizeRel(filePath: string): string {
  return path.relative(webRoot, filePath).replaceAll(path.sep, '/');
}

function shouldScan(filePath: string): boolean {
  const rel = normalizeRel(filePath);
  if (!rel.startsWith('src/')) return false;
  if (!/\.(ts|tsx|js|jsx)$/.test(rel)) return false;
  if (rel.endsWith('.d.ts')) return false;
  if (rel.startsWith('src/routes/_test/')) return false;
  return true;
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }

  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
      continue;
    }
    if (shouldScan(full)) {
      out.push(full);
    }
  }
  return out;
}

function shouldScanForbiddenReference(filePath: string): boolean {
  const rel = normalizeRel(filePath);
  if (rel === 'package.json' || rel === 'vite.config.ts') return true;
  if (!/\.(ts|tsx|js|jsx|mjs)$/.test(rel)) return false;
  if (rel.endsWith('.d.ts')) return false;
  return rel.startsWith('src/') || rel.startsWith('tests/');
}

function collectForbiddenReferenceTargets() {
  const candidateTargets = [
    path.join(webRoot, 'package.json'),
    path.join(webRoot, 'vite.config.ts'),
    ...walkFiles(srcRoot),
    ...walkFiles(testsRoot),
  ];

  return candidateTargets.filter((filePath, index, all) => (
    all.indexOf(filePath) === index && shouldScanForbiddenReference(filePath)
  ));
}

function readAllowlist() {
  const entries = new Map<string, string>();
  const malformed: { line: number; value: string }[] = [];

  if (!fs.existsSync(allowlistPath)) {
    return { entries, malformed };
  }

  const lines = fs.readFileSync(allowlistPath, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const parts = trimmed.split('|');
    if (parts.length < 2) {
      malformed.push({ line: index + 1, value: line });
      return;
    }

    const target = parts[0].trim();
    const reason = parts.slice(1).join('|').trim();
    if (!target || !reason) {
      malformed.push({ line: index + 1, value: line });
      return;
    }

    entries.set(target, reason);
  });

  return { entries, malformed };
}

const files = walkFiles(srcRoot);
const forbiddenReferenceTargets = collectForbiddenReferenceTargets();
const { entries: allowlist, malformed } = readAllowlist();

if (malformed.length > 0) {
  console.error('[boundary] Allowlist format errors:');
  for (const item of malformed) {
    console.error(`  line ${item.line}: ${item.value}`);
  }
  process.exit(1);
}

const violations: { file: string; rules: string[] }[] = [];
const forbiddenReferenceViolations: { file: string; rules: string[] }[] = [];
const usedAllowlist = new Set<string>();

for (const file of files) {
  const rel = normalizeRel(file);
  const content = fs.readFileSync(file, 'utf8');

  const fileRules: string[] = [];

  for (const rule of PLATFORM_RULES) {
    if (rule.regex.test(content)) {
      fileRules.push(`platform:${rule.id}`);
    }
  }

  for (const rule of BUSINESS_RULES) {
    if (rule.regex.test(content)) {
      fileRules.push(`business:${rule.id}`);
    }
  }

  if (fileRules.length === 0) continue;

  if (allowlist.has(rel)) {
    usedAllowlist.add(rel);
    continue;
  }

  violations.push({
    file: rel,
    rules: fileRules,
  });
}

for (const file of forbiddenReferenceTargets) {
  const rel = normalizeRel(file);
  const content = fs.readFileSync(file, 'utf8');

  const matchedRules = FORBIDDEN_REFERENCE_RULES
    .filter((rule) => rule.regex.test(content))
    .map((rule) => `forbidden:${rule.id}`);

  if (matchedRules.length === 0) continue;

  forbiddenReferenceViolations.push({
    file: rel,
    rules: matchedRules,
  });
}

if (usedAllowlist.size > 0) {
  console.log('[boundary] Allowlist exceptions in use:');
  for (const file of [...usedAllowlist].sort()) {
    console.log(`  - ${file} | ${allowlist.get(file)}`);
  }
}

const unusedAllowlist = [...allowlist.keys()].filter((file) => !usedAllowlist.has(file));
if (unusedAllowlist.length > 0) {
  console.error('[boundary] Unused allowlist entries:');
  for (const file of unusedAllowlist.sort()) {
    console.error(`  - ${file} | ${allowlist.get(file)}`);
  }
  process.exit(1);
}

if (violations.length > 0) {
  console.error('[boundary] Violations detected:');
  for (const violation of violations) {
    console.error(`  - ${violation.file}`);
    console.error(`    rules: ${violation.rules.join(', ')}`);
  }
  process.exit(1);
}

if (forbiddenReferenceViolations.length > 0) {
  console.error('[boundary] Forbidden dependency references detected:');
  for (const violation of forbiddenReferenceViolations) {
    console.error(`  - ${violation.file}`);
    console.error(`    rules: ${violation.rules.join(', ')}`);
  }
  process.exit(1);
}

console.log(`[boundary] OK (${files.length} files scanned)`);
