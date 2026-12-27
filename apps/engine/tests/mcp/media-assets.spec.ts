import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before, describe } from 'node:test';
import { mediaResult, verifyMediaAsset } from '../../worker/media-assets.ts';
import type { MediaJob } from '../../worker/media-model.ts';
import { companionWorld, publishedWorld } from '../helpers/companion-worlds.ts';
import { completeMedia } from '../helpers/engine-client.ts';
import { startLocalEngine } from '../helpers/local-engine.ts';

const WEB = 'http://127.0.0.1:5173';
const PNG = readFileSync(new URL('../helpers/sample.png', import.meta.url));
const MP4 = readFileSync(new URL('../helpers/sample.mp4', import.meta.url));
const SIZE = MP4.length;

// Real HTTP against the Worker, Durable Objects and R2 in workerd, on temporary storage with outbound requests refused.
describe('signed adventure media over HTTP', { concurrency: false }, () => {
  let engine: Awaited<ReturnType<typeof startLocalEngine>>;
  let image: Awaited<ReturnType<typeof completeMedia>>;
  let video: typeof image;

  before(async () => {
    engine = await startLocalEngine({ corsOrigin: WEB });
    await engine.seedReality('A');
    await engine.seedReality('B');
    image = await completeMedia(engine, 'A', 'image');
    video = await completeMedia(engine, 'A', 'video');
  });
  after(async () => {
    assert.deepEqual(engine.refused, [], 'no request may leave the fixture');
    await engine.dispose();
  });

  const read = async (url: string | URL, headers: Record<string, string> = {}, method = 'GET') => {
    const response = await fetch(url, { method, headers: { origin: 'http://elsewhere.invalid', ...headers } });
    return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) };
  };
  type Answer = Awaited<ReturnType<typeof read>>;
  const sign = async (uid: string, id: string) =>
    (await mediaResult({ task_id: id, status: 'completed', asset_key: 'x' } as MediaJob, uid, engine.url.origin, engine.mediaSigningKey)).url!;
  /** Sign as if the time were `at`. */
  const signAt = async (at: number, uid: string, id: string) => {
    const now = Date.now;
    Date.now = () => at;
    return sign(uid, id).finally(() => { Date.now = now; });
  };
  const embeddable = ({ headers }: Answer, type: string, url: string | URL) => {
    assert.equal(headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal(headers.get('content-type'), type);
    const [, maxAge] = /^private, max-age=(\d+), immutable$/.exec(headers.get('cache-control')!)!;
    const left = Number(new URL(url).searchParams.get('expires')) - Date.now() / 1000;
    assert.ok(Number(maxAge) > left - 5 && Number(maxAge) < left + 2, `kept for ${maxAge} s of ${left} s`);
    assert.equal(headers.has('etag'), type === 'video/mp4');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('referrer-policy'), 'no-referrer');
    assert.equal(headers.get('access-control-allow-origin'), WEB, 'an unlisted origin still gets no CORS access');
    assert.equal(headers.get('access-control-allow-credentials'), null);
    assert.equal(headers.get('access-control-expose-headers'), null);
  };
  const refused = (answer: Answer, label: string) => {
    assert.equal(answer.status, 404, label);
    assert.equal(answer.bytes.toString(), 'Not found', label);
    for (const name of ['cross-origin-resource-policy', 'access-control-allow-origin', 'content-range', 'accept-ranges']) {
      assert.equal(answer.headers.get(name), null, `${label}: ${name}`);
    }
  };

  test('only the owner can refresh a signed link and status responses cannot be cached', async () => {
    const path = `/api/v1/adventure-media/${video.taskId}`;
    assert.equal((await engine.request('B', 'GET', path)).status, 404);
    const renewed = await engine.request('A', 'GET', path);
    assert.equal(renewed.status, 200);
    assert.equal(renewed.headers.get('cache-control'), 'private, no-store');
    assert.equal((await read((await renewed.json() as { url: string }).url)).status, 200);
  });

  test('finished images and videos can be embedded by an isolated page, with GET and HEAD in agreement', async () => {
    for (const [media, type, file] of [[image, 'image/png', PNG], [video, 'video/mp4', MP4]] as const) {
      const [got, head] = [await read(media.url), await read(media.url, {}, 'HEAD')];
      for (const answer of [got, head]) {
        assert.equal(answer.status, 200);
        embeddable(answer, type, media.url);
        assert.equal(answer.headers.get('content-length'), String(file.length));
        assert.equal(answer.headers.get('accept-ranges'), media === video ? 'bytes' : null);
        assert.equal(answer.headers.get('content-range'), null);
      }
      assert.deepEqual(got.bytes, file);
      assert.equal(head.bytes.length, 0);
    }
  });

  test('one satisfiable video range is answered with exactly those bytes', async () => {
    for (const [range, start, end] of [
      ['bytes=0-', 0, SIZE - 1], ['bytes=0-0', 0, 0], ['bytes=100-199', 100, 199], [`bytes=${SIZE - 1}-`, SIZE - 1, SIZE - 1],
      [`bytes=${SIZE - 2}-${SIZE + 999}`, SIZE - 2, SIZE - 1], ['bytes=-1', SIZE - 1, SIZE - 1], [`bytes=-${SIZE + 1}`, 0, SIZE - 1],
    ] as const) {
      const part = await read(video.url, { range });
      assert.equal(part.status, 206, range);
      embeddable(part, 'video/mp4', video.url);
      assert.equal(part.headers.get('content-range'), `bytes ${start}-${end}/${SIZE}`, range);
      assert.equal(part.headers.get('content-length'), String(end - start + 1), range);
      assert.equal(part.headers.get('accept-ranges'), 'bytes');
      assert.deepEqual(part.bytes, MP4.subarray(start, end + 1), range);
    }
  });

  test('a player that names the file it already has parts of gets the next part', async () => {
    const etag = (await read(video.url, { range: 'bytes=0-9' })).headers.get('etag')!;
    assert.match(etag, /^"[^"]+"$/);
    const part = await read(video.url, { range: 'bytes=10-19', 'if-range': etag });
    assert.deepEqual([part.status, part.headers.get('etag'), part.bytes], [206, etag, MP4.subarray(10, 20)]);
  });

  test('a link stays the same within its 15-minute window, and lasts 15 to 30 minutes', async () => {
    const window = 15 * 60;
    const start = Math.floor(Date.now() / 1000 / window) * window;
    const at = (second: number) => signAt(second * 1000, engine.uids.A, image.taskId);
    const [first, last, next] = [await at(start), await at(start + window - 1), await at(start + window)];
    const expires = (url: string) => Number(new URL(url).searchParams.get('expires'));
    assert.equal(first, last);
    assert.deepEqual([expires(first), expires(next)], [start + 2 * window, start + 3 * window]);

    const list = async () => {
      const { tasks } = await (await engine.request('A', 'GET', `/api/v1/adventure-media?adventure_session_id=${image.sourceSessionId}`)).json() as { tasks: Array<{ url: string }> };
      return tasks.map(({ url }) => url);
    };
    const current = () => Math.floor(Date.now() / 1000 / window);
    let reads: string[][], before: number;
    do { before = current(); reads = [await list(), await list()]; } while (before !== current());
    assert.equal(reads[0]!.length, 2);
    assert.deepEqual(reads[0], reads[1]);
  });

  test('an unsatisfiable range is a closed 416, and a range that cannot apply is ignored', async () => {
    for (const range of [`bytes=${SIZE}-`, `bytes=${SIZE}-${SIZE + 5}`, 'bytes=99999999999999999999-', 'bytes=-0']) {
      const { status, headers, bytes } = await read(video.url, { range });
      assert.equal(status, 416, range);
      assert.equal(headers.get('content-range'), `bytes */${SIZE}`);
      assert.equal(headers.get('cache-control'), 'private, no-store');
      for (const name of ['cross-origin-resource-policy', 'access-control-allow-origin']) assert.equal(headers.get(name), null, name);
      assert.equal(bytes.toString(), 'Range not satisfiable');
    }
    for (const [url, file, headers, method] of [
      ...['bytes=5-2', 'bytes=-', 'bytes=a-b', 'bytes=1', 'items=0-1', 'bytes=0-1,4-5', 'bytes=0-,0-,0-'].map((range) => [video.url, MP4, { range }, 'GET'] as const),
      [video.url, MP4, { range: 'bytes=0-1', 'if-range': '"unknown"' }, 'GET'],
      [video.url, MP4, { range: 'bytes=0-1' }, 'HEAD'],
      [video.url, MP4, { range: `bytes=${SIZE}-` }, 'HEAD'],
      [image.url, PNG, { range: 'bytes=0-1' }, 'GET'],
    ] as const) {
      const whole = await read(url, headers, method);
      const label = `${method} ${JSON.stringify(headers)}`;
      assert.equal(whole.status, 200, label);
      embeddable(whole, file === MP4 ? 'video/mp4' : 'image/png', url);
      assert.equal(whole.headers.get('content-range'), null, label);
      assert.equal(whole.headers.get('content-length'), String(file.length), label);
      assert.deepEqual(whole.bytes, method === 'HEAD' ? Buffer.alloc(0) : file, label);
    }
  });

  test('a link that is expired, altered or signed for someone else opens nothing', async () => {
    const changed = (change: (url: URL) => void) => { const url = new URL(video.url); change(url); return url; };
    const expired = await signAt(Date.now() - 31 * 60 * 1000, engine.uids.A, video.taskId);
    const links: Array<[string, string | URL]> = [
      ['expired', expired],
      ['forged signature', changed((url) => url.searchParams.set('signature', '0'.repeat(64)))],
      ['no signature', changed((url) => url.searchParams.delete('signature'))],
      ['later expiry', changed((url) => url.searchParams.set('expires', String(Number(url.searchParams.get('expires')) + 60)))],
      ['another uid', changed((url) => url.searchParams.set('uid', engine.uids.B))],
      ['another task', changed((url) => { url.pathname = url.pathname.replace(video.taskId, image.taskId); })],
      ['valid for an account without this task', await sign(engine.uids.B, video.taskId)],
      ['valid for an unknown task', await sign(engine.uids.A, crypto.randomUUID())],
      ['bare path', changed((url) => { url.search = ''; })],
    ];
    // The signature itself names the account, not only the lookup of the task.
    const verify = (uid: string) => verifyMediaAsset(uid, video.taskId, new URL(video.url), engine.mediaSigningKey);
    assert.ok(await verify(engine.uids.A) > 0);
    assert.equal(await verify(engine.uids.B), 0);
    for (const [label, url] of links) {
      for (const [headers, method] of [[{}, 'GET'], [{}, 'HEAD'], [{ range: 'bytes=0-1' }, 'GET'], [{ range: `bytes=${SIZE}-` }, 'GET']] as const) {
        const answer = await read(url, { authorization: `Bearer ${engine.tokens.A}`, ...headers }, method);
        refused(method === 'HEAD' ? { ...answer, bytes: Buffer.from('Not found') } : answer, `${label} ${method}`);
        if (method === 'HEAD') assert.equal(answer.bytes.length, 0);
      }
    }
  });

  test('unfinished, cancelled, missing and mistyped files open nothing, and the public gateway stays as it was', async () => {
    const { game } = await engine.save('A');
    const { task_id } = await engine.tool('A', 'anify_generate_adventure_image', { adventure_session_id: image.sourceSessionId, summary: 'Soon.', prompt: crypto.randomUUID() },
      { thread: game.adventure.gmThreadId });
    const unfinished = await sign(engine.uids.A, task_id);
    refused(await read(unfinished), 'unfinished');
    const cancelled = await (await engine.request('A', 'POST', `/api/v1/adventure-media/${task_id}/cancel`)).json() as { status: string };
    assert.equal(cancelled.status, 'failed', 'the task had not finished when its link was tried');
    refused(await read(unfinished), 'cancelled');

    const key = `private-adventure-media/${video.taskId}.mp4`;
    refused(await read(`${engine.url.origin}/r2/${key}`), 'private file through the public gateway');
    const fixed = await read(`${engine.url.origin}/r2/intro/gen-1.mp4`);
    assert.equal(fixed.status, 200);
    assert.deepEqual(['cross-origin-resource-policy', 'access-control-allow-origin'].map((name) => fixed.headers.get(name)), [null, '*']);
    for (const init of [{}, { headers: { range: 'bytes=0-1' } }, { method: 'HEAD' }]) {
      const { headers } = await fetch(`${engine.url.origin}/r2/intro/gen-1.mp4`, init);
      assert.deepEqual(['content-type', 'x-content-type-options', 'content-security-policy'].map((name) => headers.get(name)), ['video/mp4', 'nosniff', 'sandbox']);
    }
    const status = await engine.request('A', 'GET', `/api/v1/adventure-media/${video.taskId}`);
    assert.deepEqual([status.status, status.headers.get('cross-origin-resource-policy')], [200, null]);

    // Stored metadata decides nothing but whether the file is what the task promised.
    await engine.storeMedia(key, MP4, { contentType: 'video/mp4', cacheControl: 'public, max-age=31536000', contentDisposition: 'attachment' });
    const relabelled = await read(video.url);
    assert.equal(relabelled.status, 200);
    embeddable(relabelled, 'video/mp4', video.url);
    for (const contentType of ['text/html', 'image/png', 'video/webm', undefined]) {
      await engine.storeMedia(key, MP4, contentType ? { contentType } : {});
      for (const range of ['', 'bytes=0-1', `bytes=${SIZE}-`]) refused(await read(video.url, range ? { range } : {}), `stored as ${contentType} ${range}`);
    }
    await engine.loseAssets('ANIFY_MEDIA_ASSETS', [key]);
    refused(await read(video.url), 'missing file');
  });

  test('a debug request shows prepared media in an ordinary adventure without a render', async () => {
    // The files come from the prologue of the world.
    await engine.publish(...publishedWorld(companionWorld('anthromyth', { prologue: true })));
    const run = { thread: 'gm:reality-B', debug: true };
    const { adventure, resumeCheckpoint } = (await engine.save('B')).game;
    const media = { adventure_session_id: adventure.sessionId, summary: 'A debug scene.', prompt: 'A debug prompt.' };
    const renders = engine.renders.length;
    const { operation_id } = await engine.tool('B', 'roll_check', { adventure_session_id: adventure.sessionId, revision: resumeCheckpoint.revision,
      action: 'Look around', action_kind: 'investigate', ability: 'WIS', dc: 10, stakes: 'None.' }, run);
    const illustration = await engine.tool('B', 'anify_generate_adventure_image', { ...media, operation_id }, run);
    assert.deepEqual([illustration.status, illustration.url], ['completed', '/r2/intro/immersive-1.png']);
    await Promise.all(['image', 'video'].map(async (kind) => {
      const { task_id } = await engine.tool('B', `anify_generate_adventure_${kind}`, media, run);
      let task: Record<string, any>;
      do {
        await new Promise((done) => setTimeout(done, 200));
        task = await engine.tool('B', 'anify_adventure_media_status', { task_id });
      } while (task.status === 'running');
      assert.equal(task.url, `/r2/intro/gen-1.${kind === 'image' ? 'png' : 'mp4'}`);
    }));
    assert.equal(engine.renders.length, renders);
  });
});
