import assert from 'node:assert/strict';
import test from 'node:test';

import { localMediaUrl } from '../src/lib/adventure-media-display.ts';
import { parseAdventureMediaList, retainValidMediaUrls } from '../src/lib/adventure-media-list.ts';
import { parseMediaBookmarks, retainBookmarkUrls } from '../src/lib/media-bookmarks.ts';

const PAGE = 'http://127.0.0.1:4173';
const ENGINE = 'http://127.0.0.1:18787';
const PREVIEW = 'https://api.preview.anify.ai';
const FILES = ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4'].map((name) => `/r2/intro/${name}`);
const unchanged = (url: string, page: string, origin: string | undefined) => assert.equal(localMediaUrl(url, page, origin), url, `${url} on ${page} with ${origin}`);

test('a local page loads the five fixed files from itself when their one origin is declared', () => {
  for (const page of [PAGE, 'http://localhost:4173', 'https://localhost', 'http://[::1]:4173']) {
    for (const origin of [ENGINE, 'http://localhost:18787', 'http://[::1]:18787', PREVIEW]) {
      for (const path of FILES) for (const url of [path, origin + path]) assert.equal(localMediaUrl(url, page, origin), page + path);
    }
  }
});

test('any other file, spelling or origin keeps its own URL', () => {
  const [path] = FILES;
  for (const origin of [ENGINE, PREVIEW]) {
    for (const variant of [
      '/r2/intro/immersive-4.png', '/r2/intro/immersive-1.png.bak', '/r2/intro/Immersive-1.png', '/r2/intro/gen-1.webm', '/r2/gs/gen-1.png', '/r2/intro/',
      '/r2/private-adventure-media/task.png', '/api/v1/adventure-media/task/asset?uid=a&expires=1&signature=0',
      `${path}?`, `${path}?v=1`, `${path}#`, `${path}#t=1`, `${path}/`, ` ${path}`, `${path}\n`, `/${path}`,
      '/r2/intro/../intro/immersive-1.png', '/r2/./intro/immersive-1.png', '/r2//intro/immersive-1.png', '/r2/intro/immersive%2D1.png', '/r2%2Fintro/immersive-1.png', '\\r2\\intro\\immersive-1.png',
    ]) for (const url of [variant, origin + variant]) unchanged(url, PAGE, origin);
  }
  for (const other of [
    'http://127.0.0.1:18788', 'http://127.0.0.1', 'http://localhost:18787', 'https://127.0.0.1:18787', 'http://127.0.0.1:18787@evil.example', 'http://user:pass@127.0.0.1:18787',
    'http://127.0.0.1:187870', 'http://127.1:18787', 'HTTP://127.0.0.1:18787', 'http://127.0.0.1.evil.example:18787', PREVIEW, 'https://evil.example', '//127.0.0.1:18787',
  ]) unchanged(other + path, PAGE, ENGINE);
  for (const other of ['http://api.preview.anify.ai', 'https://api.preview.anify.ai:443', 'https://api.preview.anify.ai.', 'https://preview.anify.ai', 'https://api.anify.ai', ENGINE]) unchanged(other + path, PAGE, PREVIEW);
});

test('nothing is mapped without exactly one accepted origin, or on an unrelated page', () => {
  for (const origin of [
    undefined, '', '*', 'null', `${ENGINE}/`, ` ${ENGINE}`, `${ENGINE},${PREVIEW}`, `${ENGINE}/r2`, `${ENGINE}?a`, 'http://127.0.0.1', 'http://127.0.0.1:80', 'http://127.0.0.1:018787', 'http://127.0.0.1:99999',
    'http://127.0.0.1:*', 'https://127.0.0.1:18787', 'http://user@127.0.0.1:18787', 'http://0.0.0.0:18787', 'http://192.168.4.99:18787', 'https://api.anify.ai', 'https://preview.anify.ai', 'https://api.preview.anify.ai/', 'https://evil.example',
  ]) for (const path of FILES) for (const url of [path, ENGINE + path, PREVIEW + path, `${origin}${path}`]) unchanged(url, PAGE, origin);
  for (const page of ['https://anify.ai', 'https://preview.anify.ai.evil.example', 'https://anify-web-preview.xsun.workers.dev:8080', 'http://192.168.4.99:5173', 'http://localhost.evil.example', 'http://127.0.0.1.evil.example:4173', 'null']) {
    for (const path of FILES) for (const url of [path, ENGINE + path, PREVIEW + path]) for (const origin of [ENGINE, PREVIEW]) unchanged(url, page, origin);
  }
});

test('a reload and a reopened album show the same file while the list and the bookmark keep what Engine sent', () => {
  for (const path of FILES) {
    const url = ENGINE + path;
    const kind = path.endsWith('.mp4') ? 'video' : 'image';
    const history = JSON.stringify({ tasks: [{ task_id: 'da4b59ab-47e0-453c-a594-65d1108589d6', kind, status: 'completed', summary: 'A door.', prompt: 'A door.', error: null, url,
      adventure_session_id: 'session', created_at: 1, updated_at: 2 }] });
    const album = JSON.stringify({ active: null, items: [{ taskId: 'da4b59ab-47e0-453c-a594-65d1108589d6', sourceSessionId: 'session', createdAt: '2026-12-18T00:00:00.000Z', kind, summary: 'A door.', url }] });
    const tasks = parseAdventureMediaList(JSON.parse(history), 'session');
    const reloaded = retainValidMediaUrls(tasks, parseAdventureMediaList(JSON.parse(history), 'session'), 1);
    const { items } = parseMediaBookmarks(JSON.parse(album));
    const reopened = retainBookmarkUrls(items, parseMediaBookmarks(JSON.parse(album)).items, 1);
    for (const shown of [...tasks, ...reloaded, ...items, ...reopened]) {
      assert.equal(localMediaUrl(shown.url!, PAGE, ENGINE), PAGE + path);
      assert.equal(shown.url, url);
    }
  }
});
