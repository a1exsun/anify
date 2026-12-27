import assert from 'node:assert/strict';
import test, { after, mock, type TestContext } from 'node:test';

import { pagePolicyPlugin } from '../scripts/game-host-vite.ts';
import { GameHostError, parseEntryUrl, parseGameOrigins, parseGamePoints, type GameHostErrorCode } from '../src/game-host/contract.ts';
import { ApiRequestError } from '../src/lib/api-error.ts';
import { connectGame } from '../src/game-host/handshake.ts';
import { parseShow, parseStage } from '../src/game-host/stage.ts';
import { model } from '../games/stage.ts';
import {
  acceptNotice,
  closeActivity,
  dispatchPoint,
  hostStore,
  installGameHostAdapter,
  isCurrentAdapter,
  listVisibleGames,
  markStarted,
  reverifyGame,
  type GameHostAdapter,
} from '../src/game-host/runtime.ts';

const ORIGIN = 'http://127.0.0.1:8790';
const UPLOAD = 'a'.repeat(32);
const LAUNCH = '3f2b8c1e-7d4a-4b6f-9a21-0c5d8e7f6a1b';
const DIGEST = 'c'.repeat(64);
const entry = ({ kind = 'player', upload = UPLOAD, launch = LAUNCH, epoch = '1', expiry = '1797600000', signature = 'B'.repeat(43), digest = DIGEST } = {}) =>
  `${ORIGIN}/${kind}/${upload}.${launch}.${epoch}.${expiry}.${signature}/${digest}/index.html`;
const ENTRY_URL = entry();
const RIICHI = { pointId: `game:${UPLOAD}`, kind: 'game' as const, title: '立直麻将' };
const hasCode = (code: GameHostErrorCode) => (error: unknown) => error instanceof GameHostError && error.code === code;
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

/** Port delivery has no completion signal, so wait for its effect instead of a fixed delay. */
async function until(predicate: () => boolean) {
  for (let attempt = 0; attempt < 400 && !predicate(); attempt += 1) await settle();
  assert.ok(predicate(), 'condition was not reached');
}

/** Lets the dispatch reach its next wait, accepting the third-party notice when it is shown. */
async function advance() {
  await settle();
  const { activity } = hostStore.getState();
  if (activity?.awaitingConsent) acceptNotice(activity.id);
  await settle();
}

function createAdapter(overrides: Partial<GameHostAdapter> = {}): GameHostAdapter {
  return {
    uid: 'player-b',
    isAuthorized: () => true,
    listGames: async () => ({ points: [RIICHI] }),
    launchGame: async () => ({ entryUrl: ENTRY_URL }),
    gameOrigins: [ORIGIN],
    suspendInput: () => () => undefined,
    ...overrides,
  };
}

function install(t: TestContext, adapter = createAdapter()) {
  const uninstall = installGameHostAdapter(adapter);
  t.after(uninstall);
  return uninstall;
}

test('game origins accept only canonical isolated origins and loopback HTTP', () => {
  const value = [
    ORIGIN, 'https://games.example', 'http://games.example', 'https://games.example/', 'https://*.example',
    'https://user@games.example', 'http://localhost:5173', 'javascript:alert(1)', "https://x.example'", '',
  ].join(',');
  assert.deepEqual(parseGameOrigins(value, 'http://localhost:5173'), [ORIGIN, 'https://games.example']);
  assert.deepEqual(parseGameOrigins(undefined, 'http://localhost:5173'), []);
});

test('entry URLs must be canonical player tickets issued for the requested upload', () => {
  const parse = (entryUrl: unknown, pointId = RIICHI.pointId, origins = [ORIGIN]) => parseEntryUrl({ entryUrl }, origins, pointId);
  for (const url of [ENTRY_URL, entry({ epoch: '42' }), entry({ epoch: '9'.repeat(15) }), entry({ expiry: '1000000000' })]) assert.equal(parse(url), url);
  const invalid = {
    'retired ticket': `${ORIGIN}/p/${UPLOAD}.1797600000.${'B'.repeat(43)}/${DIGEST}/index.html`,
    'author ticket': entry({ kind: 'author' }),
    'other upload': entry({ upload: 'b'.repeat(32) }),
    'upper-case upload': entry({ upload: 'A'.repeat(32) }),
    'launch that is not UUID v4': entry({ launch: LAUNCH.replace('-4', '-1') }),
    'upper-case launch': entry({ launch: LAUNCH.toUpperCase() }),
    'padded epoch': entry({ epoch: '01' }),
    'negative epoch': entry({ epoch: '-1' }),
    'zero epoch': entry({ epoch: '0' }),
    'oversized epoch': entry({ epoch: '1'.repeat(16) }),
    'short expiry': entry({ expiry: '179760000' }),
    'short signature': entry({ signature: 'B'.repeat(42) }),
    'short digest': entry({ digest: 'c'.repeat(63) }),
    'host origin': ENTRY_URL.replace(ORIGIN, 'http://localhost:5173'),
    'other port': ENTRY_URL.replace('8790', '8791'),
    credentials: ENTRY_URL.replace('://', '://user:pass@'),
    query: `${ENTRY_URL}?next=1`,
    hash: `${ENTRY_URL}#x`,
    suffix: `${ENTRY_URL}/`,
    whitespace: ` ${ENTRY_URL}`,
    traversal: ENTRY_URL.replace('/player/', '/x/../player/'),
    'other document': ENTRY_URL.replace('index.html', 'other.html'),
    script: 'javascript:alert(1)',
    relative: '/index.html',
    missing: undefined,
  };
  for (const [name, url] of Object.entries(invalid)) assert.throws(() => parse(url), hasCode('invalid-response'), name);
  assert.throws(() => parse(ENTRY_URL, `game:${'b'.repeat(32)}`), hasCode('invalid-response'));
  assert.throws(() => parse(ENTRY_URL, RIICHI.pointId, []), hasCode('invalid-response'));
});

test('the game directory rejects malformed, foreign and duplicate points', () => {
  assert.deepEqual(parseGamePoints({ points: [{ ...RIICHI, secret: 'x' }] }), [RIICHI]);
  for (const points of [
    null, [{ ...RIICHI, kind: 'adventure' }], [{ ...RIICHI, pointId: 'town-shop' }], [{ ...RIICHI, pointId: 'game:riichi' }], [{ ...RIICHI, pointId: `game:${'A'.repeat(32)}` }],
    [{ ...RIICHI, title: ' ' }], [RIICHI, RIICHI],
  ]) assert.throws(() => parseGamePoints({ points }), hasCode('invalid-response'));
});

test('nothing is visible or launchable without an authorized adapter', async (t) => {
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('unauthorized'));
  let requests = 0;
  const denied = createAdapter({ isAuthorized: () => false, listGames: async () => { requests += 1; return { points: [RIICHI] }; } });
  assert.deepEqual(await listVisibleGames(denied), []);
  install(t, denied);
  assert.deepEqual(await listVisibleGames(denied), []);
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('unauthorized'));
  assert.equal(requests, 0);
});

test('only an answer or lost access empties the list of games, and another failure is reported', async (t) => {
  t.mock.method(console, 'warn', () => undefined);
  let listGames: GameHostAdapter['listGames'] = async () => ({ points: [RIICHI] });
  const host = createAdapter({ listGames: () => listGames() });
  install(t, host);
  assert.deepEqual(await listVisibleGames(host), [RIICHI]);
  listGames = async () => { throw new ApiRequestError('offline', undefined as unknown as number, {}); };
  await assert.rejects(listVisibleGames(host), /offline/);
  listGames = async () => { throw new ApiRequestError('gone', 403, {}); };
  assert.deepEqual(await listVisibleGames(host), []);
});

test('the adventure opens only when injected and survives an unavailable game directory', async (t) => {
  install(t);
  await assert.rejects(dispatchPoint('adventure:worlds'), hasCode('unknown-point'));

  install(t, createAdapter({ AdventureEntry: () => null, listGames: async () => { throw new Error('offline'); } }));
  await dispatchPoint('adventure:worlds');
  assert.equal(hostStore.getState().activity?.point?.kind, 'adventure');
  closeActivity();
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('request-failed'));
});

test('dispatch checks access again, rejects unknown IDs and re-entry, and resolves once the game starts', async (t) => {
  let points: unknown[] = [RIICHI];
  install(t, createAdapter({ listGames: async () => ({ points }) }));
  await assert.rejects(dispatchPoint('town-shop'), hasCode('unknown-point'));

  const opening = dispatchPoint(RIICHI.pointId);
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('busy'));
  await advance();
  const { id, entryUrl } = hostStore.getState().activity!;
  assert.equal(entryUrl, ENTRY_URL);
  markStarted(id);
  await opening;
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('busy'));
  closeActivity(id);
  closeActivity(id);
  assert.deepEqual(hostStore.getState(), { activity: null, failure: null });

  points = [];
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('unknown-point'));
  assert.equal(hostStore.getState().failure, 'launch');
});

test('the notice precedes the launch once per player and upload, and cancelling it launches nothing', async (t) => {
  const launches: string[] = [];
  const launchGame = async (pointId: string) => {
    launches.push(pointId);
    return { entryUrl: entry({ upload: pointId.slice(5) }) };
  };
  const versions = ['1', '2'].map((digit) => ({ ...RIICHI, pointId: `game:${digit.repeat(32)}` }));
  const listGames = async () => ({ points: versions });
  install(t, createAdapter({ uid: 'notice-a', launchGame, listGames }));
  const state = () => hostStore.getState().activity;

  const cancelled = dispatchPoint(versions[0].pointId);
  await settle();
  assert.equal(state()?.awaitingConsent, true);
  closeActivity(state()!.id);
  await assert.rejects(cancelled, hasCode('cancelled'));
  assert.deepEqual([launches, hostStore.getState().failure], [[], null]);

  const run = async (pointId: string) => {
    const opening = dispatchPoint(pointId);
    await settle();
    const asked = state()?.awaitingConsent === true;
    acceptNotice(state()!.id);
    await settle();
    markStarted(state()!.id);
    await opening;
    closeActivity();
    return asked;
  };
  assert.deepEqual([await run(versions[0].pointId), await run(versions[0].pointId), await run(versions[1].pointId)], [true, false, true]);
  install(t, createAdapter({ uid: 'notice-b', launchGame, listGames }));
  assert.equal(await run(versions[0].pointId), true);
  assert.equal(launches.length, 4);
});

test('access lost while the notice is open launches nothing', async (t) => {
  let launches = 0;
  let authorized = true;
  install(t, createAdapter({ uid: 'notice-c', isAuthorized: () => authorized, launchGame: async () => { launches += 1; return { entryUrl: ENTRY_URL }; } }));
  const opening = dispatchPoint(RIICHI.pointId);
  await settle();
  authorized = false;
  acceptNotice(hostStore.getState().activity!.id);
  await assert.rejects(opening, hasCode('unauthorized'));
  assert.equal(launches, 0);
});

test('an identity or scene that expires during launch discards the authorization', async (t) => {
  let authorized = true;
  const launch = Promise.withResolvers<unknown>();
  install(t, createAdapter({ isAuthorized: () => authorized, launchGame: () => launch.promise }));
  const opening = dispatchPoint(RIICHI.pointId);
  await advance();
  authorized = false;
  launch.resolve({ entryUrl: ENTRY_URL });
  await assert.rejects(opening, hasCode('unauthorized'));
  assert.equal(hostStore.getState().activity, null);
});

test('late authorizations and exits from a cancelled session never reach the next one', async (t) => {
  const launches = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
  const signals: AbortSignal[] = [];
  install(t, createAdapter({ launchGame: (_pointId, signal) => launches[signals.push(signal) - 1].promise }));

  const first = dispatchPoint(RIICHI.pointId);
  await advance();
  const firstId = hostStore.getState().activity!.id;
  closeActivity(firstId);
  await assert.rejects(first, hasCode('cancelled'));
  assert.equal(signals[0].aborted, true);

  const second = dispatchPoint(RIICHI.pointId);
  await advance();
  const secondId = hostStore.getState().activity!.id;
  launches[0].resolve({ entryUrl: ENTRY_URL });
  await settle();
  markStarted(firstId);
  closeActivity(firstId, new GameHostError('timeout'));
  const { activity } = hostStore.getState();
  assert.deepEqual([activity?.id, activity?.entryUrl, activity?.started], [secondId, undefined, false]);

  launches[1].resolve({ entryUrl: ENTRY_URL });
  await settle();
  markStarted(secondId);
  await second;
});

test('replacing or removing the adapter closes the running session', async (t) => {
  const uninstall = install(t);
  const opening = dispatchPoint(RIICHI.pointId);
  await advance();
  const successor = createAdapter();
  install(t, successor);
  await assert.rejects(opening, hasCode('cancelled'));
  uninstall();
  assert.deepEqual(await listVisibleGames(successor), [RIICHI], 'a replaced adapter cannot uninstall its successor');
});

test('ending an exploration at any stage closes it, and its late results never touch the next one', async (t) => {
  for (const stage of ['directory', 'notice', 'launch', 'running', 'resume check']) {
    const directory = Promise.withResolvers<unknown>();
    const launch = Promise.withResolvers<unknown>();
    const check = Promise.withResolvers<unknown>();
    let listed = 0;
    const end = install(t, createAdapter({
      uid: `stage ${stage}`,
      listGames: () => {
        listed += 1;
        if (listed > 1) return check.promise;
        return stage === 'directory' ? directory.promise : Promise.resolve({ points: [RIICHI] });
      },
      launchGame: () => (stage === 'launch' ? launch.promise : Promise.resolve({ entryUrl: ENTRY_URL })),
    }));
    const opening = dispatchPoint(RIICHI.pointId);
    const outcome = opening.then(() => 'started', (error: GameHostError) => error.code);
    await settle();
    const oldId = hostStore.getState().activity!.id;
    if (!['directory', 'notice'].includes(stage)) await advance();
    if (['running', 'resume check'].includes(stage)) markStarted(oldId);
    const checking = stage === 'resume check' ? reverifyGame(oldId) : undefined;

    end();
    assert.deepEqual(hostStore.getState(), { activity: null, failure: null }, stage);
    await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('unauthorized'), 'a delayed scene message has no exploration');
    assert.equal(await outcome, ['running', 'resume check'].includes(stage) ? 'started' : 'cancelled', stage);

    // The same player returns to the same scene: still a new exploration that asks and opens for itself.
    const endNext = install(t, createAdapter({ uid: `stage ${stage} next` }));
    assert.equal(hostStore.getState().activity, null, 'the old window is not revived');
    const next = dispatchPoint(RIICHI.pointId);
    await advance();
    const nextId = hostStore.getState().activity!.id;
    markStarted(nextId);
    await next;

    directory.resolve({ points: [RIICHI] });
    launch.resolve({ entryUrl: ENTRY_URL });
    check.resolve({ points: [] });
    acceptNotice(oldId);
    markStarted(oldId);
    closeActivity(oldId, new GameHostError('disconnected'));
    end();
    await checking;
    await settle();
    assert.deepEqual([hostStore.getState().activity?.id, hostStore.getState().failure], [nextId, null], stage);
    endNext();
  }
});

test('closing the adventure entry only folds its own instance and keeps the exploration', async (t) => {
  const adapter = createAdapter({ AdventureEntry: () => null });
  install(t, adapter);
  await dispatchPoint('adventure:worlds');
  const firstId = hostStore.getState().activity!.id;
  closeActivity(firstId);
  assert.deepEqual(hostStore.getState(), { activity: null, failure: null });
  assert.equal(isCurrentAdapter(adapter), true);

  await dispatchPoint('adventure:worlds');
  const secondId = hostStore.getState().activity!.id;
  closeActivity(firstId);
  assert.equal(hostStore.getState().activity?.id, secondId, 'a late onClose of the first instance is ignored');
});

test('a withdrawn upload stays closed and its republished successor needs its own ticket', async (t) => {
  const successor = { ...RIICHI, pointId: `game:${'d'.repeat(32)}` };
  let entryUrl = ENTRY_URL;
  install(t, createAdapter({ listGames: async () => ({ points: [successor] }), launchGame: async () => ({ entryUrl }) }));
  await assert.rejects(dispatchPoint(RIICHI.pointId), hasCode('unknown-point'));
  const mismatched = assert.rejects(dispatchPoint(successor.pointId), hasCode('invalid-response'));
  await advance();
  await mismatched;
  entryUrl = entry({ upload: 'd'.repeat(32) });
  const opening = dispatchPoint(successor.pointId);
  await advance();
  markStarted(hostStore.getState().activity!.id);
  await opening;
});

test('resuming closes a withdrawn or forbidden game but tolerates an unreachable directory', async (t) => {
  let listGames: GameHostAdapter['listGames'] = async () => ({ points: [RIICHI] });
  let authorized = true;
  install(t, createAdapter({ isAuthorized: () => authorized, listGames: () => listGames() }));
  const start = async () => {
    listGames = async () => ({ points: [RIICHI] });
    const opening = dispatchPoint(RIICHI.pointId);
    await advance();
    const { id } = hostStore.getState().activity!;
    markStarted(id);
    await opening;
    return id;
  };
  const fail = (status?: number, error?: string) => async () => {
    throw new ApiRequestError('request failed', status as number, { error });
  };

  const first = await start();
  for (const next of [listGames, fail(), fail(503), fail(409, 'state_changed'), async () => 'proxy error page']) {
    listGames = next;
    await reverifyGame(first);
    assert.equal(hostStore.getState().activity?.id, first);
  }
  listGames = async () => ({ points: [] });
  await reverifyGame(first);
  assert.deepEqual(hostStore.getState(), { activity: null, failure: 'interrupted' });

  for (const [status, reason] of [[401], [403], [404], [409, 'not_exploring']] as [number, string?][]) {
    const id = await start();
    listGames = fail(status, reason);
    await reverifyGame(id);
    assert.equal(hostStore.getState().activity, null);
  }

  const stale = await start();
  const late = Promise.withResolvers<unknown>();
  listGames = () => late.promise;
  const check = reverifyGame(stale);
  closeActivity(stale);
  const current = await start();
  late.resolve({ points: [] });
  await check;
  assert.equal(hostStore.getState().activity?.id, current);

  authorized = false;
  await reverifyGame(current);
  assert.equal(hostStore.getState().activity, null);
});

class FakeTarget extends EventTarget {
  listeners = 0;
  contentWindow: object | null = {};
  override addEventListener(...args: Parameters<EventTarget['addEventListener']>) {
    this.listeners += 1;
    super.addEventListener(...args);
  }
  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) {
    this.listeners -= 1;
    super.removeEventListener(...args);
  }
}

const openPorts: MessagePort[] = [];
after(() => openPorts.forEach((port) => port.close()));

function connect() {
  const frame = new FakeTarget();
  const hostWindow = new FakeTarget();
  const events: string[] = [];
  const connection = connectGame({
    frame: frame as never,
    hostWindow: hostWindow as never,
    language: 'zh',
    onStart: () => events.push('start'),
    onExitRequest: () => events.push('exit'),
    onStage: ({ seats }) => events.push(`stage ${seats.length}`),
    onShow: ({ status }) => events.push(`show ${status}`),
    onFail: ({ code }) => events.push(code),
  });
  const send = (overrides: Record<string, unknown> = {}) => {
    const { port1, port2 } = new MessageChannel();
    openPorts.push(port1);
    const received: unknown[] = [];
    port1.onmessage = ({ data }) => received.push(data);
    const event = Object.assign(new Event('message'), {
      data: { type: 'anify.game.ready', v: 1 }, origin: 'null', ports: [port2], source: frame.contentWindow, ...overrides,
    });
    hostWindow.dispatchEvent(event);
    return { port: port1, received };
  };
  return { connection, events, frame, hostWindow, send };
}

test('the handshake ignores forged messages, then starts once and keeps the port through exit requests', async () => {
  const { connection, events, frame, hostWindow, send } = connect();
  const forged = [
    { source: {} }, { origin: ORIGIN }, { ports: [] }, { data: 'anify.game.ready' }, { data: { type: 'anify.game.ready', v: 2 } },
    { data: { type: 'anify.game.ready', v: 1, extra: true } },
  ].map(send);
  const spare = new MessageChannel();
  forged.push(send({ ports: [spare.port1, spare.port2] }));
  const contentWindow = frame.contentWindow;
  frame.contentWindow = null;
  forged.push(send({ source: null }));
  frame.contentWindow = contentWindow;
  assert.deepEqual(events, []);

  const game = send();
  connection.setPaused(false);
  connection.setPaused(true);
  connection.setPaused(true);
  connection.setPaused(false);
  connection.setPaused(false);
  for (const data of [{ type: 'anify.game.exit', v: 2 }, 'exit', { type: 'anify.game.exit', v: 1 }, { type: 'anify.game.exit', v: 1 }]) {
    game.port.postMessage(data);
  }
  await until(() => events.length === 3 && game.received.length === 3);
  assert.deepEqual(events, ['start', 'exit', 'exit']);
  assert.deepEqual(game.received, [{ type: 'anify.game.start', v: 1, language: 'zh' }, { type: 'anify.game.pause', v: 1 }, { type: 'anify.game.resume', v: 1 }]);

  connection.dispose();
  connection.dispose();
  connection.setPaused(true);
  game.port.postMessage({ type: 'anify.game.exit', v: 1 });
  await settle();
  assert.equal(events.length, 3);
  assert.deepEqual([frame.listeners, hostWindow.listeners], [0, 0]);
  spare.port1.close();
});

const MODEL = model({ place: [{ size: [1, 1, 1], color: '#000000' }], tile: [{ size: [1, 1, 1], color: '#ffffff' }] });
const STAGE = { type: 'anify.game.stage', v: 1, model: MODEL, seats: [{ name: 'East' }] };
const SHOW = {
  type: 'anify.game.show', v: 1, ms: 200, status: 'Your turn',
  objects: [{ id: 'a', piece: 'tile', at: [0, 0.1, 0], turn: [-90, 0, 0], scale: 1.5, touch: true }, { id: 'b', piece: 'tile', hand: 13, raised: true }],
  seats: [{ note: 'East 25000', say: 'Pon' }], choices: [{ id: 'pass', label: 'Pass', strong: true, pieces: ['tile'] }],
  panel: { title: 'Result', text: 'A win', table: [['East', '25000']] },
};

test('the look of a table is copied part by part, and one wrong part refuses it with its place', () => {
  const stage = parseStage(STAGE)!;
  assert.deepEqual([...stage.pieces], ['tile']);
  const { type: _type, v: _v, ...show } = SHOW;
  assert.deepEqual(parseShow({ ...SHOW, extra: 1, objects: [{ ...SHOW.objects[0], url: 'x' }, SHOW.objects[1]] }, stage), show);
  assert.equal(parseShow({ ...SHOW, v: 2 }, stage), null);

  const [object, held] = SHOW.objects;
  const [choice] = SHOW.choices;
  const wrong: [Record<string, unknown>, RegExp][] = [
    [{ ms: Number.NaN }, /^ms/], [{ ms: -1 }, /^ms/], [{ objects: {} }, /^objects/], [{ objects: Array(301).fill(object) }, /^objects/], [{ objects: [null] }, /objects\[0\]/],
    [{ objects: [{ ...object, piece: 'place' }] }, /piece/], [{ objects: [{ ...object, at: [0, Infinity, 0] }] }, /at/], [{ objects: [{ ...object, at: [0, 0] }] }, /at/],
    [{ objects: [{ ...object, turn: ['0', 0, 0] }] }, /turn/], [{ objects: [{ ...object, scale: 5 }] }, /scale/], [{ objects: [object, object] }, /twice/], [{ objects: [object, { ...held, id: 'A' }] }, /twice/], [{ objects: [{ ...object, id: 'a\nb' }] }, /id must be/], [{ objects: [{ ...object, id: 'a'.repeat(65) }] }, /id must be/], [{ objects: [held, { ...held, id: 'c' }] }, /twice/],
    [{ objects: [{ ...held, hand: 14 }] }, /hand/], [{ objects: [{ ...held, hand: 0.5 }] }, /hand/], [{ seats: [{}, {}] }, /^seats/], [{ seats: [{ note: 'n'.repeat(41) }] }, /note/],
    [{ seats: [{ say: 1 }] }, /say/], [{ status: 's'.repeat(161) }, /^status/], [{ choices: Array.from({ length: 9 }, (_, id) => ({ id: String(id), label: 'x' })) }, /^choices/],
    [{ choices: [choice, choice] }, /twice/], [{ choices: [{ ...choice, id: '' }] }, /id must be/], [{ choices: [{ ...choice, label: ' ' }] }, /label/], [{ choices: [{ ...choice, pieces: 'tile' }] }, /pieces/], [{ choices: [{ ...choice, pieces: ['none'] }] }, /pieces/],
    [{ panel: null }, /panel/], [{ panel: { title: '' } }, /title/], [{ panel: { title: 'x', text: 't'.repeat(4001) } }, /text/], [{ panel: { title: 'x', table: ['row'] } }, /table/],
  ];
  for (const [patch, place] of wrong) assert.throws(() => parseShow({ ...SHOW, ...patch }, stage), { message: place }, JSON.stringify(patch).slice(0, 80));
  for (const patch of [{ model: null }, { model: new ArrayBuffer(8) }, { model: new ArrayBuffer(3 * 1024 * 1024 + 1) }, { seats: Array(4).fill({ name: 'x' }) }, { seats: [{ name: 'n'.repeat(25) }] }]) {
    assert.throws(() => parseStage({ ...STAGE, ...patch }));
  }
});

/** MODEL with changed JSON. `more` is a further part at the end of the file. */
function remodel(change: Record<string, unknown>, more = new Uint8Array()): ArrayBuffer {
  const file = Buffer.from(MODEL), end = 20 + file.readUInt32LE(12);
  const json = Buffer.from(JSON.stringify({ ...JSON.parse(file.toString('utf8', 20, end)), ...change }));
  const made = Buffer.concat([file.subarray(0, 20), json, Buffer.alloc(-json.length & 3, ' '), file.subarray(end), more]);
  made.writeUInt32LE(made.length, 8);
  made.writeUInt32LE(json.length + (-json.length & 3), 12);
  return new Uint8Array(made).buffer;
}

test('a model brings all its data along, and only what a table shows', () => {
  const picture = { bufferView: 0, mimeType: 'image/png' };
  parseStage({ ...STAGE, model: remodel({ images: [picture], materials: [{ emissiveTexture: { index: 0 }, pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }] }) });
  const wrong: [Record<string, unknown>, RegExp][] = [
    [{ images: [picture, { uri: 'a.png' }] }, /outside/], [{ images: [{ uri: 'data:image/png;base64,' }] }, /outside/], [{ images: { 0: { uri: 'a.png' } } }, /images/], [{ buffers: [{ byteLength: 4, uri: 'a.bin' }] }, /outside/],
    [{ buffers: [{ byteLength: 4 }, { byteLength: 4 }] }, /one buffer/], [{ buffers: { 0: {} } }, /buffers/], [{ animations: [] }, /animations/], [{ scenes: [] }, /scene/],
    ...[['tile', 'Tile'], ['place', 'Place']].map((names): [Record<string, unknown>, RegExp] => [{ nodes: names.map((name, mesh) => ({ name, mesh })) }, /twice/]),
    ...['t'.repeat(65), 'a\tb'].map((name): [Record<string, unknown>, RegExp] => [{ nodes: [{ name: 'place', mesh: 0 }, { name, mesh: 1 }] }, /name of a piece/]),
    ...['normalTexture', 'occlusionTexture'].map((key): [Record<string, unknown>, RegExp] => [{ materials: [{ [key]: { index: 0 } }] }, new RegExp(key)]),
    [{ materials: [{ pbrMetallicRoughness: { metallicRoughnessTexture: { index: 0 } } }] }, /metallicRoughnessTexture/],
    [{ materials: [{ extensions: { KHR_materials_clearcoat: { clearcoatTexture: { index: 0 } } } }] }, /clearcoatTexture/],
  ];
  for (const [change, reason] of wrong) assert.throws(() => parseStage({ ...STAGE, model: remodel(change) }), { message: reason }, JSON.stringify(change));
  const second = Buffer.from('\x04\0\0\0JSON{}  ', 'latin1');
  assert.throws(() => parseStage({ ...STAGE, model: remodel({}, second) }), /not a glb/);
});

test('a game may set up one table, then show it, and hears what the player did there', async (t) => {
  t.mock.method(console, 'warn', () => undefined);
  const { connection, events, send } = connect();
  const game = send();
  game.port.postMessage(SHOW);
  game.port.postMessage(STAGE);
  game.port.postMessage(SHOW);
  await until(() => events.length === 3);
  connection.pick('a');
  connection.choose('pass');
  await until(() => game.received.length === 3);
  assert.deepEqual(game.received.slice(1), [{ type: 'anify.game.pick', v: 1, id: 'a' }, { type: 'anify.game.choose', v: 1, id: 'pass' }]);
  game.port.postMessage(STAGE);
  await until(() => events.length === 4);
  assert.deepEqual(events, ['start', 'stage 1', 'show Your turn', 'protocol']);
});

test('a message flood from the frame or its port ends the session', async () => {
  const announcing = connect();
  for (let index = 0; index < 40; index += 1) announcing.send({ data: { type: 'noise' } });
  assert.deepEqual(announcing.events, ['protocol']);

  const started = connect();
  const game = started.send();
  for (let index = 0; index < 40; index += 1) game.port.postMessage({ type: 'noise' });
  await until(() => started.events.length === 2);
  assert.deepEqual(started.events, ['start', 'protocol']);
});

test('a second ready, a second load, a closed port and a timeout each end the session once', async () => {
  const duplicate = connect();
  duplicate.send();
  duplicate.send();
  duplicate.send();
  assert.deepEqual(duplicate.events, ['start', 'protocol']);

  const navigated = connect();
  navigated.frame.dispatchEvent(new Event('load'));
  navigated.send();
  navigated.frame.dispatchEvent(new Event('load'));
  navigated.frame.dispatchEvent(new Event('load'));
  assert.deepEqual(navigated.events, ['start', 'navigation']);

  const disconnected = connect();
  disconnected.send().port.close();
  await until(() => disconnected.events.length === 2);
  assert.deepEqual(disconnected.events, ['start', 'disconnected']);

  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const silent = connect();
    const started = connect();
    started.send();
    mock.timers.tick(60_000);
    silent.send();
    assert.deepEqual(silent.events, ['timeout']);
    assert.deepEqual(started.events, ['start']);
    started.connection.dispose();
  } finally {
    mock.timers.reset();
  }
  for (const { frame, hostWindow } of [duplicate, navigated, disconnected]) {
    assert.deepEqual([frame.listeners, hostWindow.listeners], [0, 0]);
  }
});

test('the page may frame only configured game origins and Firebase sign-in', () => {
  const policy = (frameOrigins?: string, context?: object) => (pagePolicyPlugin({ frameOrigins, authDomain: 'auth.test', mediaOrigin: 'https://engine.test', avatarBucket: 'bucket' })
    .transformIndexHtml as unknown as (html: string, context?: object) => { attrs: { content: string } }[])('', context)[0].attrs.content;
  const sources = `img-src 'self' data: blob: https://engine.test https://firebasestorage.googleapis.com/v0/b/bucket/ https://lh3.googleusercontent.com; media-src 'self' data: blob: https://engine.test`;
  assert.equal(policy(), sources);
  assert.equal(policy(`${ORIGIN},https://evil.example; script-src *`),
    `frame-src https://auth.test ${ORIGIN}; ${sources}`);
  // The debug panel of the development server frames the page itself.
  assert.equal(policy(ORIGIN, { server: {} }), `frame-src 'self' https://auth.test ${ORIGIN}; ${sources}`);
});
