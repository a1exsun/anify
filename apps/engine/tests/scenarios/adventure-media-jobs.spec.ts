import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MediaJobs } from '../../worker/media-jobs.ts';
import { mediaResult, verifyMediaAsset } from '../../worker/media-assets.ts';
import { mediaEndpoint, type MediaJob } from '../../worker/media-model.ts';

const signingKey = 'test-only-signing-key-with-32-characters';
const input = {
  adventure_session_id: 'session',
  summary: 'Quiet forest.',
  prompt: 'Silver mist above a forest.',
};
const endpoint =
  'https://oiy.test/endpoints/customer/00000000-0000-4000-8000-000000000001/';
const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);

test('media history reads persisted jobs by session and newest creation without waking compute', async (t) => {
  const f = fixture();
  let now = 1000;
  t.mock.method(Date, 'now', () => now++);
  const first = await f.jobs.enqueue('image', input);
  const second = await f.jobs.enqueue('video', input);
  await f.jobs.enqueue('image', { ...input, adventure_session_id: 'other' });
  const alarmCount = f.alarms.length;
  const restored = new MediaJobs(f.storage, f.env);
  assert.deepEqual(restored.recent('session', 1).map((job) => job.task_id), [second.task_id]);
  assert.deepEqual(restored.recent('session', 10).map((job) => job.task_id), [second.task_id, first.task_id]);
  assert.equal(restored.recent("' OR 1=1 --", 10).length, 0);
  assert.equal(fixture().jobs.recent('session', 10).length, 0);
  assert.equal(f.alarms.length, alarmCount);
  assert.throws(() => restored.recent('session', 0));
  assert.throws(() => restored.recent('session', 101));
});

function fixture(
  fetchImpl: typeof fetch = async () => {
    throw new Error('offline');
  },
) {
  const db = new DatabaseSync(':memory:');
  const alarms: number[] = [];
  const assets = new Map<string, Uint8Array>();
  const storage = {
    sql: {
      exec(query: string, ...bindings: any[]) {
        const statement = db.prepare(query);
        const rows = statement.columns().length
          ? statement.all(...bindings)
          : (statement.run(...bindings), []);
        return { toArray: () => rows };
      },
    },
    async setAlarm(time: number) {
      alarms.push(time);
    },
    async deleteAlarm() {
      alarms.push(0);
    },
  } as unknown as Pick<
    DurableObjectStorage,
    'sql' | 'setAlarm' | 'deleteAlarm'
  >;
  const env = {
    OIY_API_KEY: 'synthetic-test-key',
    OIY_IMAGE_MODEL: 'image-model.gguf',
    OIY_IMAGE_ENDPOINT: endpoint,
    OIY_VIDEO_ENDPOINT: endpoint,
    ANIFY_MEDIA_ASSETS: {
      async put(key: string, value: any) {
        assets.set(key, value);
        return {} as R2Object;
      },
    } as Pick<R2Bucket, 'put'>,
  };
  return {
    db,
    alarms,
    assets,
    storage,
    env,
    jobs: new MediaJobs(storage, env, fetchImpl),
  };
}

test('media submission is deduplicated across concurrency and runner recreation', async () => {
  const f = fixture();
  const jobs = await Promise.all(
    Array.from({ length: 8 }, () => f.jobs.enqueue('image', input)),
  );
  assert.equal(new Set(jobs.map((job) => job.task_id)).size, 1);
  const restored = new MediaJobs(f.storage, f.env);
  assert.equal(
    (await restored.enqueue('image', input)).task_id,
    jobs[0].task_id,
  );
  assert.equal(
    f.db.prepare('SELECT count(*) AS count FROM adventure_media_jobs').get()!
      .count,
    1,
  );
  assert.notEqual(
    (await f.jobs.enqueue('video', input)).task_id,
    jobs[0].task_id,
  );
  f.db.close();
});

test('the image request is the workflow file with only its placeholders filled in', async () => {
  let sent: { prompt_id: string; prompt: object } | undefined;
  const f = fixture(async (url, init) => {
    const { pathname } = new URL(String(url));
    if (pathname.endsWith('/anify/runtime'))
      return Response.json({ protocol: 1, durablePrompts: true, queueProtection: true });
    if (!pathname.endsWith('/prompt')) return Response.json({});
    sent = JSON.parse(String(init?.body));
    return Response.json({ prompt_id: sent!.prompt_id });
  });
  const { task_id } = await f.jobs.enqueue('image', input);
  await f.jobs.alarm();

  const expected = JSON.parse(readFileSync('deploy/comfyui/workflows/image.json', 'utf8'));
  expected['1'].inputs.unet_name = f.env.OIY_IMAGE_MODEL;
  expected['4'].inputs.prompt = input.prompt;
  expected['7'].inputs.seed = parseInt(task_id.slice(0, 8), 16);
  expected['9'].inputs.filename_prefix = `anify/${task_id}`;
  assert.deepEqual(sent, { prompt_id: task_id, prompt: expected });
  f.db.close();
});

test('a missing image model refuses images only', async () => {
  const f = fixture();
  f.env.OIY_IMAGE_MODEL = '';
  await assert.rejects(f.jobs.enqueue('image', input), /image model is not configured/);
  assert.equal((await f.jobs.enqueue('video', input)).status, 'queued');
  f.db.close();
});

test('cold-start responses preserve queued work; empty runners stop polling', async () => {
  const f = fixture(async () => new Response('starting', { status: 503 }));
  const job = await f.jobs.enqueue('image', input);
  await f.jobs.alarm();
  assert.equal(f.jobs.get(job.task_id)?.status, 'queued');
  assert.ok(f.alarms.at(-1)! > Date.now());
  f.db.prepare('DELETE FROM adventure_media_jobs').run();
  await f.jobs.alarm();
  assert.equal(f.alarms.at(-1), 0);
  f.db.close();
});

test('an ambiguous prompt POST reconciles completed history without another generation', async () => {
  let promptId = '',
    postCount = 0,
    viewQuery = '';
  const f = fixture(async (url, init) => {
    assert.equal(
      new Headers(init?.headers).get('Authorization'),
      'Bearer synthetic-test-key',
    );
    assert.equal(init?.redirect, 'manual');
    const path = new URL(String(url));
    if (path.pathname.endsWith('/anify/runtime'))
      return Response.json({
        protocol: 1,
        durablePrompts: true,
        queueProtection: true,
      });
    if (path.pathname.endsWith('/prompt')) {
      promptId = JSON.parse(String(init?.body)).prompt_id;
      postCount++;
      throw new Error('response lost after enqueue');
    }
    if (path.pathname.includes('/history/'))
      return Response.json(
        promptId
          ? {
              [promptId]: {
                status: { status_str: 'success' },
                outputs: {
                  '9': {
                    images: [
                      {
                        filename: 'scene.png',
                        subfolder: 'anify/test',
                        type: 'output',
                      },
                    ],
                  },
                },
              },
            }
          : {},
      );
    viewQuery = path.search;
    return new Response(png);
  });
  const job = await f.jobs.enqueue('image', input);
  await f.jobs.alarm();
  assert.equal(f.jobs.get(job.task_id)?.status, 'queued');
  await f.jobs.alarm();
  const completed = f.jobs.get(job.task_id)!;
  assert.equal(completed.status, 'completed');
  assert.equal(postCount, 1);
  assert.equal(new URLSearchParams(viewQuery).get('subfolder'), 'anify/test');
  assert.ok(completed.asset_key!.startsWith('private-adventure-media/'));
  assert.deepEqual(f.assets.get(completed.asset_key!), png);
  const result = await mediaResult(
    completed,
    'user-a',
    'https://engine.test',
    signingKey,
  );
  assert.equal(Object.hasOwn(result, 'asset_token'), false);
  const signed = new URL(result.url!);
  assert.equal(
    await verifyMediaAsset('user-a', completed.task_id, signed, signingKey),
    true,
  );
  assert.equal(
    await verifyMediaAsset('user-b', completed.task_id, signed, signingKey),
    false,
  );
  signed.searchParams.set('expires', '1');
  assert.equal(
    await verifyMediaAsset('user-a', completed.task_id, signed, signingKey),
    false,
  );
  f.db.close();
});

test('bare ComfyUI cannot receive retryable paid submissions and error bodies stay private', async () => {
  let submitted = false;
  const f = fixture(async (url) => {
    const path = String(url);
    if (path.includes('/history/')) return Response.json({});
    if (path.endsWith('/prompt')) submitted = true;
    return new Response('upstream vendor diagnostic with secret', {
      status: 404,
    });
  });
  const job = await f.jobs.enqueue('video', input);
  await f.jobs.alarm();
  assert.equal(submitted, false);
  assert.equal(f.jobs.get(job.task_id)?.status, 'failed');
  assert.doesNotMatch(
    JSON.stringify(f.jobs.get(job.task_id)),
    /vendor diagnostic/,
  );
  f.db.close();
});

test('deadline cancellation targets only the requested task and retries failed control calls', async () => {
  let fail = true;
  const calls: any[] = [];
  const f = fixture(async (url, init) => {
    calls.push([String(url), JSON.parse(String(init?.body))]);
    return new Response('{}', { status: fail ? 503 : 200 });
  });
  const job = await f.jobs.enqueue('image', input);
  job.created_at -= 31 * 60 * 1000;
  f.db
    .prepare('UPDATE adventure_media_jobs SET data=? WHERE id=?')
    .run(JSON.stringify(job), job.task_id);
  await f.jobs.alarm();
  assert.equal(f.jobs.get(job.task_id)?.status, 'queued');
  fail = false;
  await f.jobs.alarm();
  assert.equal(f.jobs.get(job.task_id)?.status, 'failed');
  assert.deepEqual(calls[0][1], { prompt_id: job.task_id });
  assert.deepEqual(calls[1][1], { delete: [job.task_id] });
  f.db.close();
});

test('invalid configuration fails before persisting a billable task', async () => {
  const f = fixture();
  for (const url of [
    'http://oiy.test/endpoints/u/id',
    'https://user:secret@oiy.test/endpoints/u/id',
    'https://vendor.test/pods',
  ]) {
    assert.throws(() =>
      mediaEndpoint({ ...f.env, OIY_IMAGE_ENDPOINT: url }, 'image'),
    );
  }
  f.env.OIY_API_KEY = '';
  await assert.rejects(f.jobs.enqueue('image', input), /not configured/);
  assert.equal(
    f.db.prepare('SELECT count(*) AS count FROM adventure_media_jobs').get()!
      .count,
    0,
  );
  f.db.close();
});

test('signature validation rejects unfinished and expired jobs', async () => {
  const f = fixture();
  const job: MediaJob = await f.jobs.enqueue('image', input);
  assert.equal(
    (await mediaResult(job, 'user', 'https://engine.test', signingKey)).url,
    null,
  );
  assert.equal(
    await verifyMediaAsset(
      'user',
      job.task_id,
      new URL('https://engine.test'),
      signingKey,
    ),
    false,
  );
  f.db.close();
});


test('revoked service access and unconfirmed cancellation cannot strand tasks forever', async () => {
  const f = fixture(async () => new Response('unauthorized', { status: 401 }));
  const job = await f.jobs.enqueue('image', input);
  await f.jobs.alarm();
  assert.equal(f.jobs.get(job.task_id)?.status, 'failed');
  const overdue = await f.jobs.enqueue('video', input);
  overdue.created_at -= 36 * 60 * 1000;
  f.db.prepare('UPDATE adventure_media_jobs SET data=? WHERE id=?').run(JSON.stringify(overdue), overdue.task_id);
  await f.jobs.alarm();
  assert.equal(f.jobs.get(overdue.task_id)?.status, 'failed');
  assert.match(f.jobs.get(overdue.task_id)?.error ?? '', /cancellation could not be confirmed/);
  f.db.close();
});


test('the native fetch adapter preserves its required global receiver', async (t) => {
  const receivers: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async function(this: unknown) {
    receivers.push(this);
    return new Response('starting', { status: 503 });
  });
  const f = fixture();
  const jobs = new MediaJobs(f.storage, f.env);
  await jobs.enqueue('image', input);
  await jobs.alarm();
  assert.equal(receivers.length, 1);
  assert.equal(receivers[0], globalThis);
  f.db.close();
});


test('illustrations deduplicate by checked operation and remain distinct from memories and later turns', async () => {
  const f = fixture();
  const scene = { ...input, illustration: { operation_id: 'turn-1', turn_number: 1 } };
  const first = await f.jobs.enqueue('image', scene);
  const replay = await new MediaJobs(f.storage, f.env).enqueue('image', { ...scene, prompt: 'A rephrased next scene.' });
  assert.equal(first.task_id, replay.task_id);
  assert.equal(replay.prompt, scene.prompt);
  const second = await f.jobs.enqueue('image', { ...scene, illustration: { operation_id: 'turn-2', turn_number: 2 } });
  const memory = await f.jobs.enqueue('image', input);
  const lookalikeMemory = await f.jobs.enqueue('image', { ...input, summary: 'illustration', prompt: 'turn-1' });
  assert.equal(new Set([first.task_id, second.task_id, memory.task_id, lookalikeMemory.task_id]).size, 4);
  assert.equal(f.jobs.recent('session', 100).find(job => job.task_id === second.task_id)?.illustration?.turn_number, 2);
  await f.jobs.alarm();
  assert.ok(f.alarms.at(-1)! <= Date.now() + 1000);
  assert.equal(f.jobs.get(first.task_id)?.status, 'queued');
  f.db.close();
});

test('fixed media never calls the render service: illustrations complete at once and memories after a short render', async (t) => {
  const f = fixture(async () => { throw new Error('Fixed media must not reach the render service.'); });
  let now = 10_000;
  t.mock.method(Date, 'now', () => now);
  const jobs = new MediaJobs(f.storage, {});
  const door = await jobs.enqueue('image', { ...input, illustration: { operation_id: 'door-1', turn_number: 2 }, fixed_asset: 'intro/immersive-1.png' });
  assert.equal(door.status, 'completed');
  assert.equal((await jobs.illustration('session', 'door-1'))?.task_id, door.task_id);
  assert.equal(await jobs.illustration('session', 'door-2'), null);
  assert.equal(await jobs.illustration('other', 'door-1'), null);
  const video = await jobs.enqueue('video', { ...input, fixed_asset: 'intro/gen-1.mp4' });
  assert.equal(video.status, 'running');
  now += 2_999;
  await jobs.alarm();
  assert.equal(jobs.get(video.task_id)?.status, 'running');
  assert.equal(f.alarms.at(-1), now + 1000);
  now += 1;
  await jobs.alarm();
  const completed = jobs.get(video.task_id)!;
  assert.equal(completed.status, 'completed');
  assert.equal(completed.asset_key, null);
  assert.equal((await mediaResult(completed, 'uid', 'https://api.anify.test', signingKey)).url, 'https://api.anify.test/r2/intro/gen-1.mp4');
  assert.equal((await mediaResult(door, 'uid', 'https://api.anify.test', signingKey)).url, 'https://api.anify.test/r2/intro/immersive-1.png');
  f.db.close();
});
