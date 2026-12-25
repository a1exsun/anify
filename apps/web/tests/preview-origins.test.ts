import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPreviewOrigins } from '../scripts/check-preview-origins.ts';

test('Preview accepts independent frames or empty settings and rejects mixed trust boundaries', () => {
  const games = 'https://anify-games-preview.xsun.workers.dev';
  const scene = 'https://ue-preview.anify.ai/?sw=0';
  checkPreviewOrigins();
  checkPreviewOrigins(games, scene);
  checkPreviewOrigins('', scene);
  checkPreviewOrigins(games);
  assert.throws(() => checkPreviewOrigins(games, `${games}/`));
  for (const origin of ['https://preview.anify.ai', 'https://anify.ai', 'https://api.preview.anify.ai',
    'http://localhost:8080', 'https://anify-oiy-ai.firebaseapp.com', '*', 'https://user@evil.example']) {
    assert.throws(() => checkPreviewOrigins(origin, scene));
    assert.throws(() => checkPreviewOrigins(games, `${origin}/`));
  }
});
