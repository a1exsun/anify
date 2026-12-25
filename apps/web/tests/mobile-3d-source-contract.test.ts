import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sceneSource = readFileSync(new URL('../src/components/GaussSplattingScene/index.tsx', import.meta.url), 'utf8');
const splatMeshSource = readFileSync(new URL('../src/components/GaussSplattingScene/SplatMeshComponent.tsx', import.meta.url), 'utf8');
const urlsSource = readFileSync(new URL('../src/lib/sceneUrlHelper.ts', import.meta.url), 'utf8');

test('Studio preview splats stay capped at mobile quality', () => {
  assert.match(urlsSource, /EXPLORE_SPLAT_CAP_500K_SCENE_IDS/);
  assert.match(urlsSource, /capAll\s*\|\|\s*EXPLORE_SPLAT_CAP_500K_SCENE_IDS\.has\(sceneId\)/);
});

test('GaussSplattingScene exposes recoverable scene error UI', () => {
  assert.match(sceneSource, /sceneLoadError/);
  assert.match(sceneSource, /data-testid=["']scene-error-retry["']/);
  assert.match(sceneSource, /window\.location\.reload\(\)/);
  assert.doesNotMatch(sceneSource, /unhandledrejection/);
  assert.match(sceneSource, /onError=\{handleSceneLoadError\}/);
});

test('SplatMeshComponent reports scene-scoped mesh initialization failures', () => {
  assert.match(splatMeshSource, /onError\?:\s*\(error:\s*Error\)\s*=>\s*void/);
  assert.match(splatMeshSource, /callbacksRef\.current\s*=\s*\{\s*onPreviewLoaded,\s*onFullLoaded,\s*onError\s*\}/);
  assert.match(splatMeshSource, /error instanceof Error\s*\?\s*error\s*:\s*new Error\(String\(error\)\)/);
  assert.match(splatMeshSource, /callbacksRef\.current\.onError\?\.\(/);
  assert.equal((splatMeshSource.match(/\.initialized\.then\(/g) ?? []).length, 2);
  assert.equal((splatMeshSource.match(/\}\)\.catch\(/g) ?? []).length, 2);
  assert.doesNotMatch(splatMeshSource, /onLoad:/);
});
