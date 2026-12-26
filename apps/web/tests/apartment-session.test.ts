import assert from 'node:assert/strict';
import test from 'node:test';
import { startApartmentSession } from '../src/explore-ue/session.ts';

const page = 'https://preview.anify.ai';
const apartment = 'https://ue-preview.anify.ai/?sw=0';
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test('only the exact Preview pair can request a token, while a local fixture mounts directly', () => {
  let reads = 0;
  const user = () => { reads++; return null; };
  for (const [parent, url, allowed] of [
    [page, 'https://ue-preview.anify.ai/', false],
    [page, apartment + '&x=1', false],
    ['https://anify.ai', apartment, false],
    [page + '.example', apartment, false],
    ['http://localhost:5173', 'http://127.0.0.1:8080/index.html', true],
    [page, 'https://ue-preview.anify.ai.example/?sw=0', false],
  ] as const) {
    let mounted = false;
    startApartmentSession(parent, url, 'a', user, () => { mounted = true; }, () => {})();
    assert.equal(mounted, allowed);
  }
  assert.equal(reads, 0);
});

test('204 opens the apartment, renewal uses a fresh token and rejection ends the session', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reads = 0;
  const events: string[] = [];
  const requests: Request[] = [];
  const stop = startApartmentSession(page, apartment, 'a', () => ({ uid: 'a', getIdToken: async () => String(++reads) }),
    () => events.push('ready'), reason => events.push(reason), async (url, init) => {
      requests.push(new Request(url, init));
      return new Response(null, { status: reads === 1 ? 204 : 200 });
    });
  assert.deepEqual(events, []);
  await flush();
  assert.deepEqual(events, ['ready']);
  t.mock.timers.tick(599999);
  assert.equal(reads, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.deepEqual(events, ['ready', 'http-200']);
  assert.equal(requests.length, 2);
  for (const [i, req] of requests.entries()) {
    assert.equal(req.url, 'https://ue-preview.anify.ai/session');
    assert.equal(req.headers.get('Authorization'), `Bearer ${i + 1}`);
    assert.deepEqual([req.method, req.credentials, req.cache, req.redirect], ['POST', 'include', 'no-store', 'error']);
  }
  t.mock.timers.tick(600000);
  assert.equal(reads, 2);
  stop();
});

test('a missing answer ends only the first session, and a running apartment asks again after a minute', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reject = async () => { throw new TypeError(); };
  const hang = () => new Promise<never>(() => {});
  const answer = async () => new Response(null, { status: 204 });
  const token = async () => 'fixture';
  for (const [reason, getIdToken, request] of [['network', token, reject], ['token', reject, answer], ['timeout', token, hang], ['timeout', hang, answer]] as const) {
    for (const running of [false, true]) {
      let uid = 'a';
      let broken = !running;
      let sent: AbortSignal | null | undefined;
      const events: string[] = [];
      const stop = startApartmentSession(page, apartment, 'a', () => ({ uid, getIdToken: () => (broken ? getIdToken : token)() }),
        () => events.push('ready'), (code) => events.push(code), (_, init) => { sent = init?.signal; return (broken ? request : answer)(); });
      await flush();
      if (running) {
        broken = true;
        t.mock.timers.tick(600000);
        await flush();
      }
      if (reason === 'timeout') t.mock.timers.tick(30000);
      assert.deepEqual(events, [running ? 'ready' : reason]);
      if (!running) continue;
      if (request === hang) assert.ok(sent?.aborted);
      broken = false;
      t.mock.timers.tick(59999);
      await flush();
      assert.deepEqual(events, ['ready']);
      t.mock.timers.tick(1);
      await flush();
      assert.deepEqual(events, ['ready', 'ready']);
      // The next renewal is the usual one again. Another player ends it, also when no answer comes.
      broken = true;
      t.mock.timers.tick(599999);
      await flush();
      uid = 'b';
      t.mock.timers.tick(1);
      await flush();
      assert.deepEqual(events, ['ready', 'ready', 'identity']);
      stop();
    }
  }
});

test('a player who leaves during a renewal ends the apartment at once, with and without an answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [answered, reason] of [[true, 'identity'], [false, 'network']] as const) {
    let uid = 'a';
    const events: string[] = [];
    startApartmentSession(page, apartment, 'a', () => ({ uid, getIdToken: async () => 'fixture' }),
      () => events.push('ready'), (code) => events.push(code), async () => {
        if (events.length > 0) uid = 'b';
        if (uid === 'b' && !answered) throw new TypeError();
        return new Response(null, { status: 204 });
      });
    await flush();
    t.mock.timers.tick(600000);
    await flush();
    assert.deepEqual(events, ['ready', reason]);
  }
});

test('leaving or switching accounts while Firebase resolves prevents the POST', async () => {
  for (const leave of [true, false]) {
    let uid = 'a';
    const events: string[] = [];
    const stop = startApartmentSession(page, apartment, uid, () => ({ uid, getIdToken: async () => 'fixture' }),
      () => events.push('ready'), () => events.push('failed'), async () => { events.push('sent'); return new Response(); });
    if (leave) stop();
    else uid = 'b';
    await flush();
    assert.deepEqual(events, leave ? [] : ['failed']);
    stop();
  }
});

test('unmount aborts an in-flight request and ignores a late 204', async () => {
  let signal: AbortSignal | null | undefined;
  let finish!: (response: Response) => void;
  const events: string[] = [];
  const stop = startApartmentSession(page, apartment, 'a', () => ({ uid: 'a', getIdToken: async () => 'fixture' }),
    () => events.push('ready'), () => events.push('failed'), async (_, init) => {
      signal = init?.signal;
      return new Promise<Response>((resolve) => { finish = resolve; });
    });
  await flush();
  stop();
  assert.ok(signal?.aborted);
  finish(new Response(null, { status: 204 }));
  await flush();
  assert.deepEqual(events, []);
});
