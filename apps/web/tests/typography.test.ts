import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// The browser tests measure only the pages they open. This rule also covers the states that they do not reach.
test('application styles never opt into a font size below the base type scale', () => {
  const root = new URL('../src/', import.meta.url);
  const violations: string[] = [];
  for (const file of readdirSync(root, { recursive: true }).map(String)) {
    if (!/\.(?:css|tsx?)$/u.test(file)) continue;
    const source = readFileSync(new URL(file, root), 'utf8');
    for (const [index, line] of source.split('\n').entries()) {
      if (/\btext-(?:xs|sm)\b/u.test(line) && !/^\s*--text-.*: initial;/u.test(line)) {
        violations.push(`${file}:${index + 1}: ${line.trim()}`);
      }
      for (const match of line.matchAll(/(?:font-size:\s*|fontSize\s*[:=]\s*["'{]?|text-\[)(\d*\.?\d+)\s*(px|rem|em|%)?/gu)) {
        const size = Number(match[1]);
        const unit = match[2] ?? 'px';
        const minimum = unit === 'px' ? 16 : unit === '%' ? 100 : 1;
        if (size < minimum) violations.push(`${file}:${index + 1}: ${match[0]}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});
