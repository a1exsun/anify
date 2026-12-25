import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const homeSource = readFileSync(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const exploreSource = readFileSync(new URL('../src/routes/_game/_trpg/explore.tsx', import.meta.url), 'utf8');
const enSource = readFileSync(new URL('../src/i18n/resources/en.ts', import.meta.url), 'utf8');
const zhSource = readFileSync(new URL('../src/i18n/resources/zh.ts', import.meta.url), 'utf8');

test('home keeps mobile launch mode from exposing voice as a primary mobile action', () => {
  assert.match(homeSource, /const\s+isMobileLaunchDevice\s*=\s*isMobileDevice\(\)/);
  assert.match(homeSource, /normalModeMenuItems\.filter\(\(item\)\s*=>\s*!\(isMobileLaunchDevice\s*&&\s*item\.key\s*===\s*["']voice["']\)\)/);
});

test('the same apartment points are available on mobile', () => {
  assert.match(exploreSource, /<PointDirectory adapter=/);
  assert.match(exploreSource, /createGameHostAdapter\(\{\s*uid, suspendInput, AdventureEntry,/);
  assert.doesNotMatch(exploreSource, /isMobileDevice|mobileLaunchUnavailable/);
});

test('obsolete mobile-only exploration fallback copy is removed', () => {
  assert.doesNotMatch(enSource, /mobileLaunchUnavailable/);
  assert.doesNotMatch(zhSource, /mobileLaunchUnavailable/);
});
