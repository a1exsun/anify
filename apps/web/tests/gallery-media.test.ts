import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GALLERY_VIDEO_PATH, serveGalleryVideo } from '../server/gallery-media.ts';

test('reads one fixed gallery object and forwards nothing but the byte range', async () => {
  const calls: [unknown, RequestInit | undefined][] = [];
  const source = (status: number, headers: Record<string, string> = {}) => (async (url: unknown, init?: RequestInit) => {
    calls.push([url, init]);
    return new Response(status === 302 ? null : 'x', { status, headers });
  }) as typeof fetch;
  const request = (init: RequestInit) => new Request(`https://anify.example${GALLERY_VIDEO_PATH}?url=https://evil.example/`, init);

  const partial = await serveGalleryVideo(
    request({ headers: { range: 'bytes=0-0', cookie: 'a=b', authorization: 'Bearer x' } }),
    source(206, { 'content-range': 'bytes 0-0/9', 'set-cookie': 'a=b' }),
  );
  assert.deepEqual([partial.status, partial.headers.get('content-range'), partial.headers.get('content-type'), partial.headers.get('set-cookie')], [206, 'bytes 0-0/9', 'video/mp4', null]);
  assert.match(String(calls[0][0]), /^https:\/\/pub-[0-9a-f]+\.r2\.dev\/Wan22_I2V_1776567741_00001\.mp4$/);
  assert.deepEqual(calls[0][1], { method: 'GET', headers: { range: 'bytes=0-0' }, redirect: 'manual' });
  assert.equal((await serveGalleryVideo(request({}), source(302, { location: 'https://evil.example/' }))).status, 502);
  assert.equal((await serveGalleryVideo(request({ method: 'POST' }), source(200))).status, 405);
  assert.equal(calls.length, 2);
});
