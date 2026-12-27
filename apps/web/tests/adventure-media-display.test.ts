import assert from 'node:assert/strict';
import test from 'node:test';

import { localMediaUrl } from '../src/lib/adventure-media-display.ts';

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
