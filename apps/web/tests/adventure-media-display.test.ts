import assert from 'node:assert/strict';
import test from 'node:test';

import { localMediaUrl } from '../src/lib/adventure-media-display.ts';
import { parseAdventureMediaList, retainValidMediaUrls } from '../src/lib/adventure-media-list.ts';
import { parseMediaBookmarks, retainBookmarkUrls } from '../src/lib/media-bookmarks.ts';

const PAGE = 'https://web.test';
const ENGINE = 'https://engine.test';
const FILES = ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4'].map((name) => `/r2/intro/${name}`);

test('a page loads the five fixed files from itself, and any other file, spelling or origin keeps its own URL', () => {
  for (const path of FILES) for (const url of [path, ENGINE + path]) assert.equal(localMediaUrl(url, PAGE, ENGINE), PAGE + path);
  const [path] = FILES;
  for (const variant of [
    '/r2/intro/immersive-4.png', '/r2/intro/immersive-1.png.bak', '/r2/gs/gen-1.png', '/r2/private-adventure-media/task.png', '/api/v1/adventure-media/task/asset?uid=a&expires=1&signature=0',
    `${path}?v=1`, `${path}#t=1`, `${path}/`, ` ${path}`, `/${path}`, '/r2/intro/../intro/immersive-1.png', '/r2/intro/immersive%2D1.png',
  ]) for (const url of [variant, ENGINE + variant]) assert.equal(localMediaUrl(url, PAGE, ENGINE), url);
  for (const other of ['http://engine.test', `${ENGINE}:8443`, `${ENGINE}.evil.example`, `${ENGINE}@evil.example`, 'https://evil.example', '//engine.test']) {
    assert.equal(localMediaUrl(other + path, PAGE, ENGINE), other + path);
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
